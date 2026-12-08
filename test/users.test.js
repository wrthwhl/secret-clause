import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import request from 'supertest';
import { db, initDb, linkUsers } from '../src/db.js';
import { seedAdmin } from './admin.js';

vi.mock('../src/sms.js', async (importOriginal) => ({ ...(await importOriginal()), sendSms: vi.fn().mockResolvedValue({}) }));
vi.mock('../src/email.js', async (importOriginal) => ({ ...(await importOriginal()), sendEmail: vi.fn().mockResolvedValue({}) }));
const { default: app } = await import('../src/app.js');
const { deleteUnusedAccounts } = await import('../src/cleanup.js');

beforeAll(initDb);
beforeEach(async () => {
  for (const t of ['sms_slots', 'sms_blocks', 'join_links', 'join_issues', 'sms_log', 'owner_otps', 'owner_sessions', 'assignments', 'participants', 'draws', 'users']) {
    await db.execute(`DELETE FROM ${t}`);
  }
  vi.clearAllMocks();
});

const post = (path, body, cookie) => {
  const r = request(app).post(path);
  return (cookie ? r.set('Cookie', cookie) : r).send(body);
};
const get = (path, cookie) => request(app).get(path).set('Cookie', cookie);
const latestCode = async (address) => (await db.execute({
  sql: 'SELECT code FROM owner_otps WHERE phone = ? ORDER BY id DESC LIMIT 1', args: [address],
})).rows[0]?.code;
const cookieOf = (r) => r.headers['set-cookie'].find(c => c.startsWith('sc_owner=')).split(';')[0];
async function login(address, extra = {}) {
  expect((await post('/api/owner/otp/request', { email: address, ...extra })).status).toBe(200);
  return cookieOf(await post('/api/owner/otp/verify', { email: address, code: await latestCode(address), ...extra }));
}
const users = async () => (await db.execute('SELECT * FROM users ORDER BY id')).rows;
const newRound = async (cookie, name = 'Familie') =>
  (await post('/api/draws', { name, ownerName: 'Marco', inviteMode: 'relaxed' }, cookie)).body.adminToken;

describe('users', () => {
  it('a login makes a user once, with the language used, and logging in again finds the same user', async () => {
    await login('anna@example.ch', { lang: 'en' });
    await login('anna@example.ch');
    const all = await users();
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ email: 'anna@example.ch', phone: null, lang: 'en', delete_after_days: 28 });
    expect(all[0].last_login_at).toBeTruthy();
    const sessions = (await db.execute('SELECT user_id FROM owner_sessions')).rows;
    expect(sessions.map(s => Number(s.user_id))).toEqual([Number(all[0].id), Number(all[0].id)]);
  });

  it('a round belongs to the user who made it', async () => {
    const cookie = await login('anna@example.ch');
    const token = await newRound(cookie);
    const [user] = await users();
    const { rows: [draw] } = await db.execute({ sql: 'SELECT * FROM draws WHERE admin_token = ?', args: [token] });
    expect(Number(draw.owner_user_id)).toBe(Number(user.id));
    expect(draw.owner_phone).toBe('anna@example.ch');
    const mine = (await get('/api/my-draws', cookie)).body;
    expect(mine.draws.map(d => d.name)).toEqual(['Familie']);
    expect(mine).toMatchObject({ phone: 'anna@example.ch', email: 'anna@example.ch', userPhone: null });
    expect((await get(`/api/r/${draw.slug}/admin`, cookie)).body.adminToken).toBe(token);
  });

  it('logging in with either address of a user reaches the same rounds', async () => {
    const cookie = await login('anna@example.ch');
    await newRound(cookie);
    // Both addresses on one user, as adding an address will do. A phone in an SMS round may get a code by SMS.
    await db.execute("UPDATE users SET phone = '+41791234567'");
    const { rows: [draw] } = await db.execute('SELECT * FROM draws');
    await db.execute({ sql: 'UPDATE draws SET sms_allowed = 1 WHERE id = ?', args: [draw.id] });
    await db.execute({
      sql: "INSERT INTO participants (draw_id, name, phone, token, status, token_expires_at) VALUES (?, 'Anna', '+41791234567', 'tok-anna', 'confirmed', '2099-01-01')",
      args: [draw.id],
    });
    expect((await post('/api/owner/otp/request', { phone: '079 123 45 67' })).status).toBe(200);
    const byPhone = cookieOf(await post('/api/owner/otp/verify', { phone: '+41791234567', code: await latestCode('+41791234567') }));
    expect(await users()).toHaveLength(1);
    const mine = (await get('/api/my-draws', byPhone)).body;
    expect(mine).toMatchObject({ phone: '+41791234567', email: 'anna@example.ch', userPhone: '+41791234567' });
    expect(mine.draws).toHaveLength(1);
    expect(mine.draws[0].owner).toBeTruthy();
    expect(mine.draws[0].participant.status).toBe('confirmed');
    // The email login sees the round as organiser and, through the phone, as participant too.
    const byEmail = (await get('/api/my-draws', cookie)).body.draws[0];
    expect(byEmail.owner && byEmail.participant).toBeTruthy();
    expect((await get(`/api/r/${draw.slug}/admin`, byPhone)).status).toBe(200);
  });

  it('a user with no round may still log in', async () => {
    await login('anna@example.ch');
    vi.clearAllMocks();
    process.env.CREATION_SECRET = 'geheim';
    try {
      await login('anna@example.ch');
      expect((await post('/api/owner/otp/request', { email: 'bert@example.ch' })).status).toBe(200);
      expect(await latestCode('bert@example.ch')).toBeUndefined();
    } finally {
      delete process.env.CREATION_SECRET;
    }
  });

  it('a login whose user is gone is no login', async () => {
    const cookie = await login('anna@example.ch');
    await db.execute('DELETE FROM users');
    expect((await get('/api/my-draws', cookie)).status).toBe(401);
  });
});

describe('rounds and logins from before users', () => {
  it('get a user at the start, and nobody is logged out', async () => {
    await db.batch([
      `INSERT INTO draws (name, slug, admin_token, owner_name, owner_phone) VALUES ('Alt', 'alt', 'alt-admin', 'Marco', '+41791234567')`,
      `INSERT INTO draws (name, slug, admin_token, owner_name, owner_phone) VALUES ('Alt 2', 'alt2', 'alt2-admin', 'Marco', '+41791234567')`,
      `INSERT INTO owner_sessions (phone, token) VALUES ('+41791234567', 'old-login')`,
      `INSERT INTO owner_sessions (phone, token) VALUES ('+41797654321', 'other-login')`,
      `INSERT INTO participants (draw_id, name, phone, token, status, token_expires_at) VALUES ((SELECT id FROM draws WHERE slug = 'alt'), 'Eva', '+41797654321', 'tok-eva', 'confirmed', '2099-01-01')`,
      `INSERT INTO owner_sessions (phone, token, participant_id) VALUES ('+41797654321', 'link-login', (SELECT id FROM participants))`,
    ], 'write');
    await linkUsers();
    await linkUsers(); // a second start changes nothing
    const all = await users();
    expect(all.map(u => u.phone)).toEqual(['+41791234567', '+41797654321']);
    const { rows: draws } = await db.execute('SELECT owner_user_id FROM draws');
    expect(draws.map(d => Number(d.owner_user_id))).toEqual([Number(all[0].id), Number(all[0].id)]);
    const { rows: link } = await db.execute("SELECT user_id FROM owner_sessions WHERE token = 'link-login'");
    expect(link[0].user_id).toBeNull();

    const mine = (await get('/api/my-draws', 'sc_owner=old-login')).body;
    expect(mine.draws.map(d => d.name).sort()).toEqual(['Alt', 'Alt 2']);
    expect((await get('/api/r/alt/admin', 'sc_owner=old-login')).body.adminToken).toBe('alt-admin');
    expect((await get('/api/r/alt/admin', 'sc_owner=other-login')).status).toBe(403);
    expect((await get('/api/my-draws', 'sc_owner=other-login')).body.draws[0].participant.status).toBe('confirmed');
  });
});

describe('adding an address', () => {
  const addCode = (cookie, body) => post('/api/account/address/code', body, cookie);
  async function add(cookie, body) {
    expect((await addCode(cookie, body)).status).toBe(200);
    const address = body.email?.toLowerCase() ?? body.phone;
    return post('/api/account/address/verify', { ...body, code: await latestCode(address) }, cookie);
  }
  // A phone gets a code by SMS only if it is in a round that may send SMS.
  async function phoneInSmsRound(phone) {
    await db.execute({
      sql: `INSERT INTO draws (name, slug, admin_token, owner_name, owner_phone, sms_allowed) VALUES ('SMS', ?, ?, 'X', '+41790000009', 1)`,
      args: [`sms-${phone.slice(-4)}`, `sms-admin-${phone.slice(-4)}`],
    });
    await db.execute({
      sql: `INSERT INTO participants (draw_id, name, phone, token, status, token_expires_at)
            VALUES ((SELECT MAX(id) FROM draws), 'P', ?, ?, 'confirmed', '2099-01-01')`,
      args: [phone, `tok-${phone}`],
    });
  }

  it('needs a login', async () => {
    expect((await addCode(null, { email: 'anna@example.ch' })).status).toBe(401);
    expect((await post('/api/account/address/verify', { email: 'anna@example.ch', code: '123456' })).status).toBe(401);
  });

  it('adds an address no one has, after a code to it', async () => {
    const cookie = await login('anna@example.ch');
    await phoneInSmsRound('+41791234567');
    expect((await addCode(cookie, { phone: '079 123 45 67' })).status).toBe(200);
    expect((await post('/api/account/address/verify', { phone: '+41791234567', code: '000000' }, cookie)).status).toBe(401);
    const r = await post('/api/account/address/verify', { phone: '+41791234567', code: await latestCode('+41791234567') }, cookie);
    expect(r.body).toEqual({ success: true, merged: false, email: 'anna@example.ch', phone: '+41791234567' });
    expect(await users()).toHaveLength(1);
    expect((await get('/api/my-draws', cookie)).body.draws.map(d => d.name)).toEqual(['SMS']);
  });

  it('refuses a second address of the same kind, and a phone where SMS is not allowed', async () => {
    const cookie = await login('anna@example.ch');
    expect((await addCode(cookie, { email: 'anna@example.ch' })).body.already).toBe(true);
    const twice = await addCode(cookie, { email: 'anna2@example.ch' });
    expect([twice.status, twice.body.code]).toEqual([409, 'has_email']);
    const off = await addCode(cookie, { phone: '+41791234567' });
    expect([off.status, off.body.code]).toEqual([409, 'sms_off']);
    expect(await latestCode('+41791234567')).toBeUndefined();
  });

  it('merges the user who had the address: rounds and logins move over', async () => {
    await phoneInSmsRound('+41791234567');
    expect((await post('/api/owner/otp/request', { phone: '+41791234567' })).status).toBe(200);
    const byPhone = cookieOf(await post('/api/owner/otp/verify', { phone: '+41791234567', code: await latestCode('+41791234567') }));
    await newRound(byPhone, 'Vom Handy');
    await db.execute("UPDATE users SET delete_after_days = NULL WHERE phone = '+41791234567'"); // keep this account

    const byEmail = await login('anna@example.ch', { lang: 'en' });
    await newRound(byEmail, 'Vom Mail');
    const r = await add(byEmail, { phone: '+41791234567' });
    expect(r.body).toMatchObject({ success: true, merged: true, email: 'anna@example.ch', phone: '+41791234567' });

    const all = await users();
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ lang: 'en', delete_after_days: null });
    for (const cookie of [byEmail, byPhone]) {
      expect((await get('/api/my-draws', cookie)).body.draws.map(d => d.name).sort()).toEqual(['SMS', 'Vom Handy', 'Vom Mail']);
    }
  });

  it('merges the other way round too: adding an email that has its own account', async () => {
    const byEmail = await login('anna@example.ch');
    await newRound(byEmail, 'Vom Mail');
    await phoneInSmsRound('+41791234567');
    expect((await post('/api/owner/otp/request', { phone: '+41791234567' })).status).toBe(200);
    const byPhone = cookieOf(await post('/api/owner/otp/verify', { phone: '+41791234567', code: await latestCode('+41791234567') }));
    expect((await add(byPhone, { email: 'Anna@Example.ch' })).body.merged).toBe(true);
    expect(await users()).toHaveLength(1);
    expect((await get('/api/my-draws', byEmail)).body.draws.map(d => d.name).sort()).toEqual(['SMS', 'Vom Mail']);
  });

  it('refuses a merge that would leave two phones, and changes nothing', async () => {
    await db.batch([
      "INSERT INTO users (email, phone) VALUES ('bert@example.ch', '+41797654321')",
    ], 'write');
    const cookie = await login('anna@example.ch');
    await db.execute("UPDATE users SET phone = '+41791111111' WHERE email = 'anna@example.ch'");
    expect((await addCode(cookie, { email: 'bert@example.ch' })).body.code).toBe('has_email');

    // The same with the email free: Anna has a phone, Bert's account has another one.
    await db.execute("UPDATE users SET email = NULL WHERE email = 'anna@example.ch'");
    const anna = cookieOf(await (async () => {
      await phoneInSmsRound('+41791111111');
      await post('/api/owner/otp/request', { phone: '+41791111111' });
      return post('/api/owner/otp/verify', { phone: '+41791111111', code: await latestCode('+41791111111') });
    })());
    const r = await add(anna, { email: 'bert@example.ch' });
    expect([r.status, r.body.code]).toEqual([409, 'merge_conflict']);
    expect((await users()).map(u => [u.email, u.phone])).toEqual([['bert@example.ch', '+41797654321'], [null, '+41791111111']]);
  });
});

describe('removing an address', () => {
  const remove = (cookie, body) => post('/api/account/address/remove', body, cookie);
  async function annaWithPhone() {
    const byEmail = await login('anna@example.ch');
    await newRound(byEmail, 'Vom Mail');
    await db.execute("UPDATE users SET phone = '+41791234567'");
    const { rows: [draw] } = await db.execute('SELECT id FROM draws');
    await db.execute({ sql: 'UPDATE draws SET sms_allowed = 1 WHERE id = ?', args: [draw.id] });
    await post('/api/owner/otp/request', { phone: '+41791234567' });
    const byPhone = cookieOf(await post('/api/owner/otp/verify', { phone: '+41791234567', code: await latestCode('+41791234567') }));
    return { byEmail, byPhone };
  }

  it('removes the phone and ends the logins made with it; the rounds stay with the account', async () => {
    const { byEmail, byPhone } = await annaWithPhone();
    const r = await remove(byEmail, { phone: '079 123 45 67' });
    expect(r.body).toEqual({ success: true, loggedOut: false });
    expect((await users()).map(u => [u.email, u.phone])).toEqual([['anna@example.ch', null]]);
    expect((await get('/api/my-draws', byPhone)).status).toBe(401);
    const mine = (await get('/api/my-draws', byEmail)).body;
    expect([mine.userPhone, mine.draws.map(d => d.name)]).toEqual([null, ['Vom Mail']]);
  });

  it('logs out the login made with the removed address itself', async () => {
    const { byEmail, byPhone } = await annaWithPhone();
    const r = await remove(byPhone, { phone: '+41791234567' });
    expect(r.body.loggedOut).toBe(true);
    expect(r.headers['set-cookie'].join()).toMatch(/sc_owner=;/);
    expect((await get('/api/my-draws', byEmail)).status).toBe(200);
  });

  it('refuses the only address, and addresses of someone else', async () => {
    const cookie = await login('anna@example.ch');
    await db.execute("INSERT INTO users (email, phone) VALUES ('bert@example.ch', '+41797654321')");
    const last = await remove(cookie, { email: 'anna@example.ch' });
    expect([last.status, last.body.code]).toEqual([409, 'last_address']);
    const other = await remove(cookie, { phone: '+41797654321' });
    expect([other.status, other.body.code]).toEqual([404, 'not_yours']);
    expect((await remove(null, { email: 'anna@example.ch' })).status).toBe(401);
    expect(await users()).toHaveLength(2);
  });
});

describe('cleanup setting and deleting an account', () => {
  const settings = (cookie, body) => post('/api/account/settings', body, cookie);
  // Pretends the last login was this many days ago.
  const lastLogin = (days, where = '1 = 1') => db.execute(`UPDATE users SET last_login_at = datetime('now', '-${days} days') WHERE ${where}`);

  it('the setting is 28 days by default, may be 7 to 730 days or off, and needs a login', async () => {
    const cookie = await login('anna@example.ch');
    expect((await get('/api/my-draws', cookie)).body.deleteAfterDays).toBe(28);
    for (const bad of [6, 731, 30.5, '30', undefined]) {
      expect((await settings(cookie, { deleteAfterDays: bad })).body.code).toBe('invalid_days');
    }
    expect((await settings(cookie, { deleteAfterDays: 90 })).body).toEqual({ success: true, deleteAfterDays: 90 });
    expect((await settings(cookie, { deleteAfterDays: null })).status).toBe(200);
    expect((await get('/api/my-draws', cookie)).body.deleteAfterDays).toBeNull();
    expect((await settings(null, { deleteAfterDays: 30 })).status).toBe(401);
  });

  it('deletes accounts past their time and in no round; keeps the rest', async () => {
    await login('old@example.ch');            // past its time, in no round: goes
    await login('recent@example.ch');         // logged in lately: stays
    await login('keep@example.ch');           // chose to keep it: stays
    const organiser = await login('org@example.ch'); // organises a round: stays
    await newRound(organiser);
    await login('player@example.ch');         // takes part in a round: stays
    await db.execute(`INSERT INTO participants (draw_id, name, phone, token, status, token_expires_at)
      VALUES ((SELECT id FROM draws), 'P', 'player@example.ch', 'tok-p', 'declined', '2099-01-01')`);
    await seedAdmin();                        // an admin: stays
    await lastLogin(40);
    await lastLogin(3, "email = 'recent@example.ch'");
    await db.execute("UPDATE users SET delete_after_days = NULL WHERE email = 'keep@example.ch'");

    expect(await deleteUnusedAccounts()).toBe(1);
    expect((await users()).map(u => u.email).sort())
      .toEqual(['admin@example.ch', 'keep@example.ch', 'org@example.ch', 'player@example.ch', 'recent@example.ch']);
    expect((await db.execute("SELECT COUNT(*) AS n FROM owner_sessions WHERE phone = 'old@example.ch'")).rows[0].n).toBe(0);
    expect(await deleteUnusedAccounts()).toBe(0);
  });

  it('counts from when the account was made if it never logged in, and follows each own setting', async () => {
    await db.execute("INSERT INTO users (email, delete_after_days, created_at) VALUES ('a@example.ch', 7, datetime('now', '-8 days'))");
    await db.execute("INSERT INTO users (email, delete_after_days, created_at) VALUES ('b@example.ch', 30, datetime('now', '-8 days'))");
    expect(await deleteUnusedAccounts()).toBe(1);
    expect((await users()).map(u => u.email)).toEqual(['b@example.ch']);
  });

  it('"Delete my account" needs a confirmation, deletes the account and its logins, and logs out', async () => {
    const cookie = await login('anna@example.ch');
    const other = await login('anna@example.ch');
    expect((await post('/api/account/delete', {}, cookie)).body.code).toBe('confirm');
    const r = await post('/api/account/delete', { confirm: true }, cookie);
    expect(r.body).toEqual({ success: true });
    expect(r.headers['set-cookie'].join()).toMatch(/sc_owner=;/);
    expect(await users()).toHaveLength(0);
    expect((await get('/api/my-draws', other)).status).toBe(401);
    expect((await post('/api/account/delete', { confirm: true })).status).toBe(401);
  });

  it('is refused while the person organises a round, naming the rounds', async () => {
    const cookie = await login('anna@example.ch');
    await newRound(cookie, 'Familie');
    const r = await post('/api/account/delete', { confirm: true }, cookie);
    expect([r.status, r.body.code, r.body.rounds.map(d => d.name)]).toEqual([409, 'owns_rounds', ['Familie']]);
    expect(await users()).toHaveLength(1);
  });
});
