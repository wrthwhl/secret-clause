import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';
import { db, initDb } from '../src/db.js';
import { takeSmsSlot, SmsLimitError, phoneKey, clientIp, dailyLimit } from '../src/sms-limits.js';

vi.mock('../src/sms.js', async (importOriginal) => {
  const mod = await importOriginal();
  return { ...mod, sendSms: vi.fn().mockResolvedValue({}) };
});
const { sendSms } = await import('../src/sms.js');
const { default: app } = await import('../src/app.js');

const PHONE = '+41791000001';

beforeAll(initDb);
beforeEach(async () => {
  for (const t of ['sms_slots', 'sms_log', 'owner_otps', 'owner_sessions', 'assignments', 'participants', 'draws', 'users']) {
    await db.execute(`DELETE FROM ${t}`);
  }
  vi.clearAllMocks();
});
afterEach(() => { delete process.env.SMS_DAILY_LIMIT; });

const take = (event, opts) => takeSmsSlot(event, { phone: PHONE, ...opts });
const blocked = (promise) => expect(promise).rejects.toBeInstanceOf(SmsLimitError);
const passTime = (minutes) => db.execute({
  sql: "UPDATE sms_slots SET created_at = datetime(created_at, ?)", args: [`-${minutes} minutes`],
});

describe('limits', () => {
  it('login codes: 3 in 10 minutes and 10 a day per phone', async () => {
    for (let round = 0; round < 3; round++) {
      for (let i = 0; i < 3; i++) await take('otp');
      await blocked(take('otp'));
      await passTime(11);
    }
    await take('otp');
    await passTime(11);
    await blocked(take('otp'));
    await take('otp', { phone: '+41791000002' });
    await passTime(24 * 60);
    await take('otp');
  });

  it('counts different spellings of a phone as one', async () => {
    for (const phone of ['+41791000001', '0791000001', '0041 79-100-00-01']) await take('otp', { phone });
    await blocked(take('otp', { phone: '+41 (0)79 100 00 01' }));
  });

  it('resends: 1 in 10 minutes and 3 a day per person, whoever asks', async () => {
    await take('invite', { drawId: 1 });
    await take('invite_resent', { drawId: 1 });
    await blocked(take('check_invite', { drawId: 1 }));
    await take('check_invite', { drawId: 2 });
    for (let i = 0; i < 2; i++) { await passTime(11); await take('check_invite', { drawId: 1 }); }
    await passTime(11);
    await blocked(take('invite_resent', { drawId: 1 }));
  });

  it('organiser messages: 100 a day per round, but the draw itself still goes out', async () => {
    for (let i = 0; i < 100; i++) await take('invite', { drawId: 1 });
    await blocked(take('added', { drawId: 1 }));
    await take('assignment', { drawId: 1 });
    await take('invite', { drawId: 2 });
  });

  it('20 an hour per IP address, for requests anyone can make', async () => {
    const ip = '203.0.113.7';
    for (let i = 0; i < 20; i++) await take('otp', { phone: `+4179100${1000 + i}`, ip });
    await blocked(take('check_invite', { drawId: 1, ip }));
    await take('otp', { phone: '+41791009999', ip: '203.0.113.8' });
    await passTime(61);
    await take('check_invite', { drawId: 1, ip });
  });

  it('the whole app stops at its daily limit', async () => {
    process.env.SMS_DAILY_LIMIT = '2';
    await take('assignment', { drawId: 1 });
    await take('otp');
    await blocked(take('invite', { drawId: 2 }));
  });

  it('holds when many requests arrive at once', async () => {
    const results = await Promise.allSettled(Array.from({ length: 12 }, () => take('otp')));
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(3);
    expect(results.filter(r => r.reason instanceof SmsLimitError)).toHaveLength(9);
  });

  it('reads the daily limit safely', () => {
    expect(dailyLimit({})).toBe(300);
    expect(dailyLimit({ SMS_DAILY_LIMIT: '0' })).toBe(0);
    expect(dailyLimit({ SMS_DAILY_LIMIT: 'lots' })).toBe(300);
  });
});

describe('clientIp', () => {
  const ip = (headers) => clientIp({ headers, socket: {} });
  it('trusts the Cloudflare header only from Cloudflare', () => {
    expect(ip({ 'x-nf-client-connection-ip': '188.114.97.12', 'cf-connecting-ip': '203.0.113.7' })).toBe('203.0.113.7');
    expect(ip({ 'x-nf-client-connection-ip': '2606:4700::1', 'cf-connecting-ip': '2001:db8::1' })).toBe('2001:db8::1');
    expect(ip({ 'x-nf-client-connection-ip': '198.51.100.1', 'cf-connecting-ip': '203.0.113.7' })).toBe('198.51.100.1');
    expect(ip({})).toBe(null);
  });
  it('keys phones alike', () => expect(phoneKey('079 100 00 01')).toBe(phoneKey(PHONE)));
});

describe('through the app', () => {
  async function strictRound() {
    await db.execute("INSERT INTO draws (sms_allowed, id, name, slug, admin_token, owner_name, invite_mode) VALUES (1, 1, 'R', 'slug', 'admin', 'O', 'strict')");
    const r = await request(app).post('/api/admin/admin/participants').send({ name: 'Alice', phone: PHONE });
    return r.body;
  }

  it('answers 429 to repeated resends and does not mark the person as failed', async () => {
    await strictRound();
    const check = () => request(app).post('/api/draws/slug/check-invite').send({ phone: PHONE });
    expect((await check()).status).toBe(200);
    expect((await check()).status).toBe(429);
    const { rows: [p] } = await db.execute('SELECT id FROM participants');
    expect((await request(app).post(`/api/admin/admin/participants/${p.id}/resend`).send()).status).toBe(429);
    expect(sendSms).toHaveBeenCalledTimes(2);
    expect((await db.execute("SELECT * FROM sms_log WHERE status = 'failed'")).rows).toHaveLength(0);
  });

  it('a first invitation over the limit is added but shown as failed', async () => {
    process.env.SMS_DAILY_LIMIT = '0';
    expect(await strictRound()).toMatchObject({ success: true, smsFailed: true });
    expect(sendSms).not.toHaveBeenCalled();
    expect((await db.execute('SELECT event, status FROM sms_log')).rows).toMatchObject([{ event: 'invite', status: 'failed' }]);
  });

  it('a draw over the limit is saved, and lists who got no SMS', async () => {
    await db.execute("INSERT INTO draws (sms_allowed, id, name, slug, admin_token, owner_name) VALUES (1, 1, 'R', 'slug', 'admin', 'O')");
    for (const n of [1, 2, 3]) {
      await db.execute({
        sql: "INSERT INTO participants (draw_id, name, phone, token, token_expires_at) VALUES (1, 'P', ?, ?, '2099-01-01')",
        args: [`+4179100000${n}`, `token${n}`],
      });
    }
    process.env.SMS_DAILY_LIMIT = '2';
    const r = await request(app).post('/api/admin/admin/draw').send();
    expect(r.status).toBe(200);
    expect(r.body.smsFailed).toHaveLength(1);
    expect(sendSms).toHaveBeenCalledTimes(2);
    expect((await db.execute('SELECT * FROM assignments')).rows).toHaveLength(3);
  });

  // A number gets login codes by SMS only if it is in a round that may send SMS.
  const inSmsRound = async () => {
    await db.execute("INSERT INTO draws (sms_allowed, id, name, slug, admin_token, owner_name) VALUES (1, 1, 'R', 'slug', 'admin', 'O')");
    await db.execute({ sql: "INSERT INTO participants (draw_id, name, phone, token, token_expires_at) VALUES (1, 'P', ?, 't', '2099-01-01')", args: [PHONE] });
  };

  it('says when to try again', async () => {
    await inSmsRound();
    for (let i = 0; i < 10; i++) {
      await take('otp');
      if (i < 9) await passTime(11);
    }
    const r = await request(app).post('/api/owner/otp/request').send({ phone: PHONE });
    expect(r.body.code).toBe('codes_daily');
    await db.execute('DELETE FROM sms_slots');
    for (let i = 0; i < 3; i++) await take('otp');
    expect((await request(app).post('/api/owner/otp/request').send({ phone: PHONE })).body.code).toBeUndefined();
  });

  it('login codes stop at 3', async () => {
    await inSmsRound();
    const ask = () => request(app).post('/api/owner/otp/request').send({ phone: PHONE });
    for (let i = 0; i < 3; i++) expect((await ask()).status).toBe(200);
    expect((await ask()).status).toBe(429);
    expect(sendSms).toHaveBeenCalledTimes(3);
  });
});
