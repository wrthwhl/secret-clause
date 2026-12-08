import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import request from 'supertest';
import { db, initDb, unifyPhones, linkHash } from '../src/db.js';
import { normalisePhone, isValidPhone } from '../public/phone.js';

vi.mock('../src/sms.js', async (importOriginal) => {
  const mod = await importOriginal();
  return { ...mod, sendSms: vi.fn().mockResolvedValue({}) };
});
const { sendSms } = await import('../src/sms.js');
const { default: app } = await import('../src/app.js');

const PHONE = '+41791000001';

beforeAll(initDb);
beforeEach(async () => {
  for (const t of ['join_links', 'sms_slots', 'sms_log', 'owner_otps', 'owner_sessions', 'assignments', 'participants', 'draws', 'users']) {
    await db.execute(`DELETE FROM ${t}`);
  }
  vi.clearAllMocks();
});

const round = async (id = 1, { mode = 'relaxed', test = 0, owner = null } = {}) => {
  await db.execute({
    sql: "INSERT INTO draws (sms_allowed, id, name, slug, admin_token, owner_name, invite_mode, is_test, owner_phone, has_join_links) VALUES (1, ?, 'R', ?, ?, 'O', ?, ?, ?, 1)",
    args: [id, `slug${id}`, `admin${id}`, mode, test, owner],
  });
  await db.execute({ sql: "INSERT INTO join_links (draw_id, number, hash, expires_at) VALUES (?, 1, ?, '2099-01-01T00:00:00Z')", args: [id, linkHash(`slug${id}`)] });
};
const person = (id, drawId, phone) => db.execute({
  sql: "INSERT INTO participants (id, draw_id, name, phone, token, token_expires_at) VALUES (?, ?, ?, ?, ?, '2099-01-01')",
  args: [id, drawId, `P${id}`, phone, `token${id}`],
});
const phones = async () => (await db.execute('SELECT phone FROM participants ORDER BY id')).rows.map(r => r.phone);

describe('normalisePhone', () => {
  it.each(['+41791000001', '+41 79 100 00 01', '079 100 00 01', '079/100.00.01', '0041 79-100-00-01', '+41 (0)79 100 00 01',
    '0041 (0)79 100 00 01', '+41 079 100 00 01', ' 0791000001 ', '‪+41 79 100 00 01‬'])('%s', (typed) => {
    expect(normalisePhone(typed)).toBe(PHONE);
  });
  it('keeps foreign numbers', () => expect(normalisePhone('+49 171 2345678')).toBe('+491712345678'));
  it('does not guess a country', () => expect(normalisePhone('0171 23456789')).toBe('017123456789'));
  it('leaves nonsense alone', () => expect(normalisePhone('abc')).toBe('abc'));
});

describe('isValidPhone', () => {
  it.each(['079 100 00 01', '+41791000001', '+49 171 2345678'])('accepts %s', (p) => expect(isValidPhone(p)).toBe(true));
  it.each(['079123547', '079 100 00 012', '+4179100000', '+410000', 'abc', '', '+0123456789', '0171 23456789'])('rejects %s', (p) => {
    expect(isValidPhone(p)).toBe(false);
  });
});

describe('in the app', () => {
  it('finds a person however the number is typed', async () => {
    await round();
    await person(1, 1, PHONE);
    const again = await request(app).post('/api/draws/slug1/join').send({ name: 'Alice', phone: '079 100 00 01' });
    expect(again.status).toBe(409);
    expect((await request(app).post('/api/admin/admin1/participants').send({ name: 'A', phone: '0041791000001' })).status).toBe(409);

    process.env.CREATION_SECRET = 's';
    try { await request(app).post('/api/owner/otp/request').send({ phone: '079 100 00 01' }); } finally { delete process.env.CREATION_SECRET; }
    expect(sendSms).toHaveBeenCalledWith(PHONE, expect.any(String));
    const { rows: [otp] } = await db.execute('SELECT code FROM owner_otps');
    const login = await request(app).post('/api/owner/otp/verify').send({ phone: '+41 79 100 00 01', code: otp.code });
    const my = await request(app).get('/api/my-draws').set('Cookie', login.headers['set-cookie'][0].split(';')[0]);
    expect(my.body.draws).toHaveLength(1);
  });
});

describe('saved numbers', () => {
  it('are unified, and a second run changes nothing', async () => {
    await round(1, { owner: '0791000001' });
    await person(1, 1, '0791000002');
    await person(2, 1, '+41791000003');
    await db.execute("INSERT INTO owner_sessions (phone, token) VALUES ('0791000001', 't')");
    for (let i = 0; i < 2; i++) {
      await unifyPhones();
      expect(await phones()).toEqual(['+41791000002', '+41791000003']);
      expect((await db.execute('SELECT owner_phone FROM draws')).rows[0].owner_phone).toBe(PHONE);
      expect((await db.execute('SELECT phone FROM owner_sessions')).rows[0].phone).toBe(PHONE);
    }
  });

  it('leave duplicates in a round alone, but not the same phone in other rounds', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await round(1); await round(2);
    await person(1, 1, '0791000001'); await person(2, 1, PHONE); await person(3, 2, '0791000001');
    await unifyPhones();
    expect(await phones()).toEqual(['0791000001', PHONE, PHONE]);
    expect(warn).toHaveBeenCalledOnce();
    expect(warn.mock.calls[0][0]).not.toMatch(/\d{6}/);
    warn.mockRestore();
  });

  it('two odd spellings of one phone both stay', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await round(1);
    await person(1, 1, '0791000001'); await person(2, 1, '0041791000001');
    await unifyPhones();
    expect(await phones()).toEqual(['0791000001', '0041791000001']);
    warn.mockRestore();
  });

  it('a drawn round keeps its draw and its links', async () => {
    await round(1);
    for (const n of [1, 2, 3]) await person(n, 1, `079100000${n}`);
    await request(app).post('/api/admin/admin1/draw').send();
    const all = async () => (await db.execute('SELECT giver_id, receiver_id FROM assignments ORDER BY giver_id')).rows.map(r => [r.giver_id, r.receiver_id]);
    const before = await all();
    await unifyPhones();
    expect(await all()).toEqual(before);
    expect((await request(app).get('/api/view/token1')).status).toBe(200);
    const s = await request(app).post('/api/r/slug1/session').send({ token: 'token1' });
    const r = await request(app).get('/api/r/slug1').set('Cookie', s.headers['set-cookie'][0].split(';')[0]);
    expect(r.body.assignment.receiverName).toBeTruthy();
  });
});
