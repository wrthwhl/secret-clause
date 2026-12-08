import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';
import { db, initDb } from '../src/db.js';
import { seedAdmin, ADMIN } from './admin.js';

vi.mock('../src/sms.js', async (importOriginal) => ({ ...await importOriginal(), sendSms: vi.fn(), deliveryStatus: vi.fn() }));
const { sendSms, deliveryStatus } = await import('../src/sms.js');
const { default: app } = await import('../src/app.js');

const SECRET = 's'.repeat(32);
const ID = `SM${'0'.repeat(32)}`;

beforeAll(initDb);
beforeEach(async () => {
  await db.execute('DELETE FROM sms_slots');
  await db.execute('DELETE FROM users');
  await seedAdmin();
  vi.stubEnv('RELEASE_CHECK_SECRET', SECRET);
  vi.clearAllMocks();
  sendSms.mockResolvedValue({ sid: ID });
  deliveryStatus.mockResolvedValue({ status: 'delivered', errorCode: null, to: ADMIN });
});
afterEach(() => vi.unstubAllEnvs());

const send = (secret = SECRET, body = {}) => request(app).post('/api/release-check/sms').set('Authorization', `Bearer ${secret}`).send(body);
const status = (id = ID, secret = SECRET) => request(app).get(`/api/release-check/sms/${id}`).set('Authorization', `Bearer ${secret}`);

describe('release check', () => {
  it('always texts the first app admin, whatever is sent', async () => {
    // A second admin, listed after the first: the check still texts the first one.
    await db.execute("INSERT INTO users (email, phone) VALUES ('second@example.ch', '+41700000001')");
    vi.stubEnv('ADMINS', ' Admin@Example.ch , second@example.ch');
    expect((await send(SECRET, { phone: '+41791234567', to: '+41791234567' })).body).toEqual({ id: ID });
    expect(sendSms).toHaveBeenCalledOnce();
    expect(sendSms.mock.calls[0][0]).toBe(ADMIN);
  });

  it('is refused with a wrong, missing or empty secret', async () => {
    for (const s of ['x'.repeat(32), SECRET.slice(1), '']) {
      expect((await send(s)).status).toBe(404);
      expect((await status(ID, s)).status).toBe(404);
    }
    expect((await request(app).post('/api/release-check/sms')).status).toBe(404);
    expect(sendSms).not.toHaveBeenCalled();
    expect(deliveryStatus).not.toHaveBeenCalled();
  });

  it('is off when the secret is not set or too short', async () => {
    for (const s of ['', 'short']) {
      vi.stubEnv('RELEASE_CHECK_SECRET', s);
      expect((await send(s)).status).toBe(404);
    }
    expect(sendSms).not.toHaveBeenCalled();
  });

  it('sends at most 3 a day, even at once', async () => {
    const r = await Promise.all(Array.from({ length: 6 }, () => send()));
    expect(r.filter(x => x.status === 200)).toHaveLength(3);
    expect(r.filter(x => x.status === 429)).toHaveLength(3);
    expect(sendSms).toHaveBeenCalledTimes(3);
  });

  it('counts towards the limit of the whole app', async () => {
    vi.stubEnv('SMS_DAILY_LIMIT', '0');
    expect((await send()).status).toBe(429);
  });

  it('says so when there is no app admin or Twilio refuses, without passing on its text', async () => {
    vi.stubEnv('ADMINS', ' , ');
    expect((await send()).status).toBe(409);
    // An admin without a phone on their account isn't enough either.
    vi.stubEnv('ADMINS', 'nophone@example.ch');
    await db.execute("INSERT INTO users (email) VALUES ('nophone@example.ch')");
    expect((await send()).status).toBe(409);
    vi.unstubAllEnvs();
    vi.stubEnv('RELEASE_CHECK_SECRET', SECRET);
    sendSms.mockRejectedValue(Object.assign(new Error(`number ${ADMIN}`), { code: 21211 }));
    const r = await send();
    expect(r.status).toBe(502);
    expect(r.text).toContain('21211');
    expect(r.text).not.toContain(ADMIN);
  });

  it('reports the status, only of messages to the app admin', async () => {
    expect((await status()).body).toEqual({ status: 'delivered', errorCode: null });
    deliveryStatus.mockResolvedValue({ status: 'delivered', errorCode: null, to: '+41791234567' });
    expect((await status()).status).toBe(404);
    deliveryStatus.mockClear();
    expect((await status('SMnonsense')).status).toBe(404);
    expect(deliveryStatus).not.toHaveBeenCalled();
  });

  it('says so when Twilio does not give the status', async () => {
    deliveryStatus.mockRejectedValue(Object.assign(new Error('no'), { code: 20003 }));
    expect((await status()).body.error).toContain('20003');
  });
});
