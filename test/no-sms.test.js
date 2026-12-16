import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';
import { seedAdmin, ADMIN } from './admin.js';
import { db, initDb, linkHash } from '../src/db.js';

vi.mock('../src/sms.js', async (importOriginal) => ({ ...(await importOriginal()), sendSms: vi.fn().mockResolvedValue({}) }));
vi.mock('../src/email.js', async (importOriginal) => ({ ...(await importOriginal()), sendEmail: vi.fn().mockResolvedValue({}) }));
const { sendSms } = await import('../src/sms.js');
const { sendEmail, EmailError } = await import('../src/email.js');
const { default: app } = await import('../src/app.js');
const { takeSmsSlot } = await import('../src/sms-limits.js');


beforeAll(initDb);
beforeEach(async () => {
  for (const t of ['email_alerts', 'sms_slots', 'sms_blocks', 'join_links', 'join_issues', 'sms_log', 'owner_otps', 'owner_sessions', 'assignments', 'participants', 'draws', 'users']) {
    await db.execute(`DELETE FROM ${t}`);
  }
  await seedAdmin();
  vi.clearAllMocks();
});
afterEach(() => {
  process.env.SMS_ENABLED = '1';
  for (const k of ['EMAIL_DAILY_LIMIT', 'EMAIL_MONTHLY_LIMIT', 'EMAIL_DRAW_RESERVE_PERCENT', 'EMAIL_WARN_PERCENT', 'ALERT_EMAIL']) delete process.env[k];
});
// Emails already sent: n slots for other addresses, at the given time.
const sent = (n, when = "datetime('now')") => db.batch(Array.from({ length: n }, (_, i) => ({
  sql: `INSERT INTO sms_slots (event, phone, created_at) VALUES ('invite', ?, ${when})`, args: [`p${i}@example.ch`],
})), 'write');
const adminCookie = async () => {
  await post('/api/owner/otp/request', { phone: ADMIN });
  return cookieOf(await post('/api/owner/otp/verify', { phone: ADMIN, code: await latestCode(ADMIN) }));
};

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

describe('when an email cannot be sent', () => {
  const down = new EmailError('Resend answered 429', 429);
  let log;
  beforeEach(() => { log = vi.spyOn(console, 'error').mockImplementation(() => {}); });
  afterEach(() => { log.mockRestore(); sendEmail.mockResolvedValue({}); });
  const failures = async () => (await db.execute("SELECT event, error FROM sms_log WHERE status = 'failed'")).rows.map(r => [r.event, r.error]);

  it('a login code: the form says so', async () => {
    sendEmail.mockRejectedValueOnce(down);
    const r = await post('/api/owner/otp/request', { email: 'anna@example.ch' });
    expect([r.status, r.body.code]).toEqual([500, 'send_failed']);
  });

  it('an invitation: the person is added, and the failure is recorded', async () => {
    const { adminToken } = await newRound(await login('marco@example.ch'), 'strict');
    sendEmail.mockRejectedValueOnce(down);
    const r = await post(`/api/admin/${adminToken}/participants`, { name: 'Anna', email: 'anna@example.ch' });
    expect(r.body).toMatchObject({ success: true, smsFailed: true });
    expect(await failures()).toEqual([['invite', '429: Resend answered 429']]);
  });

  it('a result: the draw is saved, the others are told, and it can be sent again', async () => {
    const { adminToken } = await newRound(await login('marco@example.ch'));
    for (const name of ['anna', 'ben', 'clara']) await post(`/api/admin/${adminToken}/participants`, { name, email: `${name}@example.ch` });
    await db.execute("UPDATE participants SET status = 'confirmed'");
    sendEmail.mockClear();
    sendEmail.mockImplementation(async (to) => { if (to === 'ben@example.ch') throw down; return {}; });
    const r = await post(`/api/admin/${adminToken}/draw`, {});
    expect(r.body.smsFailed.map(f => f.name)).toEqual(['ben']);
    expect(sendEmail).toHaveBeenCalledTimes(3);
    expect((await db.execute('SELECT COUNT(*) AS n FROM assignments')).rows[0].n).toBe(3);
    sendEmail.mockResolvedValue({});
    const { id } = (await db.execute("SELECT id FROM participants WHERE name = 'ben'")).rows[0];
    expect((await post(`/api/admin/${adminToken}/participants/${id}/notify`, {})).status).toBe(200);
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

describe('running low on emails', () => {
  it('keeps the last 20% of the day for draw results', async () => {
    process.env.EMAIL_DAILY_LIMIT = '10';
    await sent(8);
    const code = await post('/api/owner/otp/request', { email: 'anna@example.ch' });
    expect([code.status, code.body.code]).toEqual([429, 'codes_daily']);
    expect(sendEmail).not.toHaveBeenCalled();
    await takeSmsSlot('assignment', { phone: 'ben@example.ch' });
    await takeSmsSlot('assignment', { phone: 'clara@example.ch' });
    await expect(takeSmsSlot('assignment', { phone: 'dora@example.ch' })).rejects.toMatchObject({ daily: true });
  });

  it('stops at the monthly limit too, counting emails sent days ago', async () => {
    process.env.EMAIL_MONTHLY_LIMIT = '5';
    await sent(4, "datetime('now', 'start of month')");
    const code = await post('/api/owner/otp/request', { email: 'anna@example.ch' });
    expect([code.status, code.body.code]).toEqual([429, 'codes_daily']);
    await takeSmsSlot('assignment', { phone: 'ben@example.ch' }); // the reserve
  });

  it('forgets an email address after a day, but keeps counting it for the month', async () => {
    await sent(1, "datetime('now', '-25 hours')");
    await takeSmsSlot('otp', { phone: 'anna@example.ch' });
    const { rows } = await db.execute('SELECT phone, ip FROM sms_slots ORDER BY id');
    expect(rows.map(r => r.phone)).toEqual([expect.stringMatching(/^(@|p0@example\.ch)$/), 'anna@example.ch']);
    // Kept only if it is from this month; then without its address.
    if (rows.length === 2 && rows[0].phone === '@') expect(rows[0].ip).toBeNull();
  });

  it('warns once a day when 60% are used, to ALERT_EMAIL', async () => {
    process.env.EMAIL_DAILY_LIMIT = '10';
    process.env.ALERT_EMAIL = 'Alerts@Example.CH';
    await sent(5);
    await post('/api/owner/otp/request', { email: 'anna@example.ch' }); // the 6th
    const warnings = () => sendEmail.mock.calls.filter(([to]) => to === 'alerts@example.ch');
    expect(warnings()).toHaveLength(1);
    expect(warnings()[0][1].subject).toBe('Secret Clause: 6 of 10 emails used in the last 24 hours');
    expect(warnings()[0][1].text).toContain('raise EMAIL_DAILY_LIMIT');
    await post('/api/owner/otp/request', { email: 'ben@example.ch' });
    expect(warnings()).toHaveLength(1);
  });

  it('without ALERT_EMAIL, warns the emails in ADMINS, or only logs', async () => {
    process.env.EMAIL_DAILY_LIMIT = '10';
    await sent(5);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await post('/api/owner/otp/request', { email: 'anna@example.ch' });
    expect(warn.mock.calls.join()).toContain('Emails running low: 6 of 10 used (day)');
    expect(sendEmail.mock.calls.map(c => c[0])).toEqual(['anna@example.ch', 'admin@example.ch']);

    await db.execute('DELETE FROM email_alerts');
    vi.clearAllMocks();
    const admins = process.env.ADMINS;
    process.env.ADMINS = '';
    try {
      await post('/api/owner/otp/request', { email: 'bert@example.ch' });
      expect(sendEmail.mock.calls.map(c => c[0])).toEqual(['bert@example.ch']); // only the code
      expect(warn.mock.calls.join()).toContain('Emails running low');
    } finally {
      process.env.ADMINS = admins;
      warn.mockRestore();
    }
  });

  it('shows app admins, and only them, how much is used', async () => {
    await sent(3);
    expect((await request(app).get('/api/app-admin/usage').set('Cookie', await login('marco@example.ch'))).status).toBe(403);
    const r = await request(app).get('/api/app-admin/usage').set('Cookie', await adminCookie());
    expect(r.body).toMatchObject({
      email: { day: 4, dailyLimit: 100, month: 4, monthlyLimit: 3000, reservePercent: 20, warnPercent: 60 },
      sms: { day: 1, dailyLimit: 300 },
      smsEnabled: true,
    });
  });
});
