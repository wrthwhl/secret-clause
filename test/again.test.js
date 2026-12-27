// Starting a drawn round again with the same people.
import { describe, it, expect, beforeAll, afterEach, vi } from 'vitest';
import request from 'supertest';
import { db, initDb } from '../src/db.js';
import app from '../src/app.js';
import { seedAdmin } from './admin.js';

vi.mock('../src/sms.js', async (importOriginal) => ({ ...(await importOriginal()), sendSms: vi.fn().mockResolvedValue({}) }));
vi.mock('../src/email.js', async (importOriginal) => ({ ...(await importOriginal()), sendEmail: vi.fn().mockResolvedValue({}) }));
const { sendSms } = await import('../src/sms.js');
const { sendEmail } = await import('../src/email.js');

const TABLES = ['sms_log', 'sms_slots', 'sms_blocks', 'owner_otps', 'owner_sessions', 'assignments', 'participants', 'join_links', 'draws', 'users'];
const clear = () => db.batch(TABLES.map(t => `DELETE FROM ${t}`), 'write');
beforeAll(async () => { await initDb(); await clear(); });
afterEach(async () => { await clear(); vi.clearAllMocks(); });

async function login(address) {
  const prev = process.env.DEV_LOG_OTP;
  process.env.DEV_LOG_OTP = '1';
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});
  const body = address.includes('@') ? { email: address } : { phone: address };
  try {
    await request(app).post('/api/owner/otp/request').send({ ...body, creationSecret: process.env.CREATION_SECRET });
    const { rows } = await db.execute({ sql: 'SELECT code FROM owner_otps WHERE phone = ? ORDER BY id DESC LIMIT 1', args: [address] });
    const r = await request(app).post('/api/owner/otp/verify').send({ ...body, code: rows[0].code });
    return r.headers['set-cookie'].find(c => c.startsWith('sc_owner=')).split(';')[0];
  } finally {
    log.mockRestore();
    if (prev === undefined) delete process.env.DEV_LOG_OTP; else process.env.DEV_LOG_OTP = prev;
  }
}

const PEOPLE = [['Me', '+41700000000'], ['Anna', 'anna@example.ch'], ['Bert', '+41791111111'], ['Cara', 'cara@example.ch']];

// A drawn round of the organiser's, with SMS allowed.
async function drawnRound(cookie) {
  const r = await request(app).post('/api/draws').set('Cookie', cookie).send({ name: 'Family', ownerName: 'Marco' });
  const token = r.body.adminToken;
  await db.execute('UPDATE draws SET sms_allowed = 1');
  for (const [name, phone] of PEOPLE) {
    expect((await request(app).post(`/api/admin/${token}/participants`).send({ name, phone, lang: 'en' })).status).toBe(200);
  }
  await db.execute("UPDATE participants SET status = 'confirmed', invite_token = NULL");
  expect((await request(app).post(`/api/admin/${token}/draw`)).status).toBe(200);
  vi.clearAllMocks();
  await db.execute('DELETE FROM sms_slots');
  const { rows } = await db.execute('SELECT id, name FROM participants');
  return { token, ids: Object.fromEntries(rows.map(p => [p.name, Number(p.id)])) };
}

const again = (token, cookie, body) => request(app).post(`/api/admin/${token}/again`).set('Cookie', cookie).send(body);
const peopleOf = async (adminToken) => (await db.execute({
  sql: 'SELECT p.name, p.status FROM participants p JOIN draws d ON d.id = p.draw_id WHERE d.admin_token = ? ORDER BY p.id',
  args: [adminToken],
})).rows.map(p => `${p.name}:${p.status}`);

describe('starting a round again', () => {
  it('invites the chosen people again and has the organiser in at once', async () => {
    await seedAdmin();
    const cookie = await login('+41700000000');
    const { token, ids } = await drawnRound(cookie);
    const r = await again(token, cookie, { name: 'Family again', participants: [ids.Me, ids.Anna, ids.Bert] });
    expect(r.status).toBe(200);
    expect(await peopleOf(r.body.adminToken)).toEqual(['Me:confirmed', 'Anna:pending', 'Bert:pending']);
    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(sendEmail.mock.calls[0][1].text).toContain('Marco invites you to "Family again" again.');
    expect(sendEmail.mock.calls[0][1].text).toContain("This isn't me");
    expect(sendSms).toHaveBeenCalledTimes(1);
    expect(sendSms.mock.calls[0][1]).toContain('Marco lädt dich wieder zur Wichtelrunde „Family again" ein.');
    // The old round stays as it was.
    expect(await peopleOf(token)).toHaveLength(4);
  });

  it('leaves out who declined, and phone numbers where the new round sends no SMS', async () => {
    const cookie = await login('marco@example.ch'); // not an app admin
    const { token, ids } = await drawnRound(cookie);
    await db.execute({ sql: "UPDATE participants SET status = 'declined' WHERE id = ?", args: [ids.Cara] });
    const r = await again(token, cookie, { name: 'Again', participants: Object.values(ids) });
    expect(r.status).toBe(200);
    expect(await peopleOf(r.body.adminToken)).toEqual(['Anna:pending']);
    expect(sendSms).not.toHaveBeenCalled();
  });

  it('is only for the organiser of a drawn round', async () => {
    const cookie = await login('marco@example.ch');
    const { token, ids } = await drawnRound(cookie);
    const body = { name: 'Again', participants: Object.values(ids) };
    expect((await request(app).post(`/api/admin/${token}/again`).send(body)).status).toBe(403);
    expect((await again(token, await login('other@example.ch'), body)).status).toBe(403);
    expect((await again(token, cookie, { ...body, participants: [] })).status).toBe(400);
    await db.execute('UPDATE draws SET drawn_at = NULL');
    expect((await again(token, cookie, body)).status).toBe(409);
  });
});

describe('end date and reminders', () => {
  it('lets the organiser set and remove the date, and each participant choose their reminders', async () => {
    const cookie = await login('marco@example.ch');
    const { token } = await drawnRound(cookie);
    const set = (endDate) => request(app).post(`/api/admin/${token}/end-date`).send({ endDate });
    const next = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    expect((await set('2000-01-01')).status).toBe(400);
    expect((await set(next)).status).toBe(200);
    expect((await request(app).get(`/api/admin/${token}`)).body.endDate).toBe(next);

    const anna = await login('anna@example.ch');
    const { rows: [{ slug }] } = await db.execute('SELECT slug FROM draws');
    const mine = async () => (await request(app).get(`/api/r/${slug}`).set('Cookie', anna)).body;
    expect(await mine()).toMatchObject({ endDate: next, reminderDays: [90, 21, 3] });
    const choose = (days) => request(app).post(`/api/r/${slug}/reminders`).set('Cookie', anna).send({ days });
    expect((await choose([0])).status).toBe(400);
    expect((await choose([])).status).toBe(200);
    expect((await mine()).reminderDays).toEqual([]);

    expect((await set(null)).status).toBe(200);
    expect((await mine()).endDate).toBe(null);
  });
});
