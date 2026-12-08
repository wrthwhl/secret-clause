import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';
import { db, initDb, linkHash } from '../src/db.js';

vi.mock('../src/sms.js', async (importOriginal) => ({ ...(await importOriginal()), sendSms: vi.fn().mockResolvedValue({}) }));
vi.mock('../src/email.js', async (importOriginal) => ({ ...(await importOriginal()), sendEmail: vi.fn().mockResolvedValue({}) }));
const { sendSms } = await import('../src/sms.js');
const { sendEmail } = await import('../src/email.js');
const { default: app } = await import('../src/app.js');

const ADMIN = '+41700000000';

beforeAll(initDb);
beforeEach(async () => {
  for (const t of ['sms_slots', 'sms_blocks', 'join_links', 'join_issues', 'sms_log', 'owner_otps', 'owner_sessions', 'assignments', 'participants', 'draws']) {
    await db.execute(`DELETE FROM ${t}`);
  }
  vi.clearAllMocks();
});
afterEach(() => { process.env.SMS_ENABLED = '1'; delete process.env.EMAIL_DAILY_LIMIT; });

const post = (path, body, cookie) => {
  const r = request(app).post(path);
  return (cookie ? r.set('Cookie', cookie) : r).send(body);
};
const latestCode = async (address) => (await db.execute({
  sql: 'SELECT code FROM owner_otps WHERE phone = ? ORDER BY id DESC LIMIT 1', args: [address],
})).rows[0]?.code;
const cookieOf = (r) => r.headers['set-cookie'].find(c => c.startsWith('sc_owner=')).split(';')[0];
async function login(address, extra = {}) {
  expect((await post('/api/owner/otp/request', { email: address, ...extra })).status).toBe(200);
  return cookieOf(await post('/api/owner/otp/verify', { email: address, code: await latestCode(address) }));
}
// A round made the way an organiser makes one, with a join link.
async function newRound(cookie, inviteMode = 'relaxed') {
  const { adminToken } = (await post('/api/draws', { name: 'Familie', ownerName: 'Marco', inviteMode }, cookie)).body;
  const { url } = (await post(`/api/admin/${adminToken}/join-links`, {})).body ?? {};
  vi.clearAllMocks(); // the organiser's own login email doesn't count
  return { adminToken, key: url?.split('/').pop() };
}

describe('email login', () => {
  it('sends the code by email in the language asked for, and logs in', async () => {
    expect((await post('/api/owner/otp/request', { email: 'Anna@Example.CH', lang: 'en' })).status).toBe(200);
    expect(sendSms).not.toHaveBeenCalled();
    const [to, { subject, text }] = sendEmail.mock.calls[0];
    expect(to).toBe('anna@example.ch');
    const code = await latestCode('anna@example.ch');
    expect(subject).toBe(`Your Secret Clause code: ${code}`);
    expect(text).toContain('valid for 10 minutes');
    const verified = await post('/api/owner/otp/verify', { email: 'anna@example.ch', code });
    expect(verified.status).toBe(200);
    expect((await request(app).get('/api/my-draws').set('Cookie', cookieOf(verified))).body.phone).toBe('anna@example.ch');
  });

  it('refuses an address that cannot be an email address', async () => {
    const r = await post('/api/owner/otp/request', { email: 'anna@example' });
    expect([r.status, r.body.code]).toEqual([400, 'invalid_email']);
  });
});

describe('SMS is off by default', () => {
  it('a new round sends no SMS: phone numbers are refused, email addresses invited', async () => {
    const { adminToken } = await newRound(await login('marco@example.ch'));
    const admin = (await request(app).get(`/api/admin/${adminToken}`)).body;
    expect([admin.sms, admin.smsAllowed]).toEqual([false, false]);

    const phone = await post(`/api/admin/${adminToken}/participants`, { name: 'Bea', phone: '+41791000002' });
    expect([phone.status, phone.body.code]).toEqual([409, 'sms_off']);
    const email = await post(`/api/admin/${adminToken}/participants`, { name: 'Anna', email: 'anna@example.ch', lang: 'en' });
    expect(email.body).toMatchObject({ success: true, smsFailed: false });
    expect(sendSms).not.toHaveBeenCalled();
    const [to, { subject, text }] = sendEmail.mock.calls[0];
    expect(to).toBe('anna@example.ch');
    expect(subject).toBe('Marco invites you to a Secret Santa');
    expect(text).toContain('#k=');
  });

  it('joining by link with a phone number is refused; with an email address it works, in German by default', async () => {
    const { key } = await newRound(await login('marco@example.ch'));
    const phone = await post(`/api/draws/${key}/join/code`, { name: 'Bea', phone: '+41791000002' });
    expect([phone.status, phone.body.code]).toEqual([409, 'sms_off']);
    expect((await request(app).get(`/api/draws/${key}`)).body.sms).toBe(false);

    expect((await post(`/api/draws/${key}/join/code`, { name: 'Anna', email: 'anna@example.ch' })).body.needsCode).toBe(true);
    expect(sendEmail.mock.calls[0][1].subject).toMatch(/^Dein Secret-Clause-Code: \d{6}$/);
    const joined = await post(`/api/draws/${key}/join`, { name: 'Anna', email: 'anna@example.ch', code: await latestCode('anna@example.ch'), lang: 'en' });
    expect(joined.status).toBe(200);
    expect((await db.execute('SELECT phone, lang, status FROM participants')).rows[0]).toMatchObject({ phone: 'anna@example.ch', lang: 'en', status: 'confirmed' });
  });

  it('the draw emails everyone in their language, never naming who they give to', async () => {
    const { adminToken } = await newRound(await login('marco@example.ch'));
    for (const [name, lang] of [['Anna', 'de'], ['Ben', 'en'], ['Clara', null]]) {
      await post(`/api/admin/${adminToken}/participants`, { name, email: `${name.toLowerCase()}@example.ch`, lang });
    }
    await db.execute("UPDATE participants SET status = 'confirmed'");
    sendEmail.mockClear();
    const r = await post(`/api/admin/${adminToken}/draw`, {});
    expect(r.body).toMatchObject({ success: true, smsFailed: [] });
    const byTo = Object.fromEntries(sendEmail.mock.calls.map(([to, m]) => [to, m]));
    expect(byTo['ben@example.ch'].subject).toBe('The draw is done');
    expect(byTo['anna@example.ch'].subject).toBe('Die Auslosung ist gemacht');
    expect(byTo['clara@example.ch'].subject).toBe('Die Auslosung ist gemacht');
    for (const { subject, text } of Object.values(byTo)) {
      for (const name of ['Anna', 'Ben', 'Clara']) expect(`${subject} ${text}`).not.toContain(name);
    }
    expect(sendSms).not.toHaveBeenCalled();
  });

  it('a phone number logs in by SMS only when it is in a round with SMS, or an app admin', async () => {
    const quiet = await post('/api/owner/otp/request', { phone: '+41791000002' });
    expect(quiet.status).toBe(200); // the login form doesn't say why
    const create = await post('/api/owner/otp/request', { phone: '+41791000002', forCreate: true });
    expect([create.status, create.body.code]).toEqual([409, 'sms_off']);
    expect(sendSms).not.toHaveBeenCalled();

    expect((await post('/api/owner/otp/request', { phone: ADMIN })).status).toBe(200);
    expect(sendSms).toHaveBeenCalledOnce();
  });
});

describe('the app admin switch', () => {
  it('only app admins turn SMS on for a round; then it texts', async () => {
    const organiser = await login('marco@example.ch');
    const { adminToken } = await newRound(organiser);
    expect((await post(`/api/admin/${adminToken}/sms`, { allowed: true }, organiser)).status).toBe(403);
    expect((await post(`/api/admin/${adminToken}/sms`, { allowed: true })).status).toBe(403);

    const admin = cookieOf(await post('/api/owner/otp/verify', {
      phone: ADMIN, code: (await post('/api/owner/otp/request', { phone: ADMIN }), await latestCode(ADMIN)),
    }));
    expect((await post(`/api/admin/${adminToken}/sms`, { allowed: 'yes' }, admin)).status).toBe(400);
    expect((await post(`/api/admin/${adminToken}/sms`, { allowed: true }, admin)).body).toEqual({ success: true, smsAllowed: true });
    expect((await request(app).get(`/api/admin/${adminToken}`)).body.sms).toBe(true);

    sendSms.mockClear();
    expect((await post(`/api/admin/${adminToken}/participants`, { name: 'Bea', phone: '079 100 00 02' })).body.success).toBe(true);
    expect(sendSms.mock.calls[0][0]).toBe('+41791000002');
    expect(sendSms.mock.calls[0][1]).toContain('zur Wichtelrunde „Familie"');
  });

  it('SMS_ENABLED off overrules a round that allows SMS', async () => {
    const { adminToken } = await newRound(await login('marco@example.ch'));
    await db.execute('UPDATE draws SET sms_allowed = 1');
    delete process.env.SMS_ENABLED;
    expect((await request(app).get(`/api/admin/${adminToken}`)).body).toMatchObject({ sms: false, smsAllowed: true, smsEnabled: false });
    expect((await post(`/api/admin/${adminToken}/participants`, { name: 'Bea', phone: '+41791000002' })).body.code).toBe('sms_off');
    expect((await post('/api/owner/otp/request', { phone: ADMIN })).status).toBe(200);
    expect(sendSms).not.toHaveBeenCalled();
  });

  it('a round switched off later records failed SMS for people already in it', async () => {
    const { adminToken } = await newRound(await login('marco@example.ch'), 'strict');
    await db.execute('UPDATE draws SET sms_allowed = 1');
    await post(`/api/admin/${adminToken}/participants`, { name: 'Bea', phone: '+41791000002' });
    await db.execute('UPDATE draws SET sms_allowed = 0');
    sendSms.mockClear();
    const { id } = (await db.execute('SELECT id FROM participants')).rows[0];
    const r = await post(`/api/admin/${adminToken}/participants/${id}/resend`, {});
    expect(r.status).toBe(409);
    expect(sendSms).not.toHaveBeenCalled();
    expect((await db.execute("SELECT error FROM sms_log WHERE status = 'failed'")).rows[0].error).toBe('SMS is off for this round.');
  });
});

describe('limits', () => {
  it('emails have their own daily limit, apart from SMS', async () => {
    process.env.EMAIL_DAILY_LIMIT = '0';
    const r = await post('/api/owner/otp/request', { email: 'anna@example.ch' });
    expect(r.status).toBe(429);
    expect(sendEmail).not.toHaveBeenCalled();
    expect((await post('/api/owner/otp/request', { phone: ADMIN })).status).toBe(200);
    expect(sendSms).toHaveBeenCalledOnce();
  });
});
