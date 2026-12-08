import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import request from 'supertest';
import { seedAdmin, ADMIN, ADMIN_EMAIL } from './admin.js';
import { db, initDb, linkHash, linkUsers } from '../src/db.js';

vi.mock('../src/sms.js', async (importOriginal) => {
  const mod = await importOriginal();
  return { ...mod, sendSms: vi.fn().mockResolvedValue({}) };
});
const { sendSms } = await import('../src/sms.js');
const { default: app } = await import('../src/app.js');

const PHONE = '+41791000001';
// Someone who isn't in a round that may send SMS logs in by email.
const EMAIL = 'me@example.ch';

beforeAll(initDb);
beforeEach(async () => {
  for (const t of ['sms_slots', 'sms_blocks', 'join_links', 'join_issues', 'sms_log', 'owner_otps', 'owner_sessions', 'assignments', 'participants', 'draws', 'users']) {
    await db.execute(`DELETE FROM ${t}`);
  }
  await seedAdmin();
  vi.clearAllMocks();
});

// A round with a join link ending in /slug
const round = async ({ mode = 'relaxed', test = 0, auto = 0 } = {}) => {
  await db.execute({
    sql: `INSERT INTO draws (sms_allowed, id, name, slug, admin_token, owner_name, invite_mode, is_test, auto_draw, has_join_links)
          VALUES (1, 1, 'R', 'slug', 'admin', 'O', ?, ?, ?, 1)`,
    args: [mode, test, auto],
  });
  if (mode !== 'strict') {
    await db.execute({ sql: "INSERT INTO join_links (draw_id, number, hash, expires_at) VALUES (1, 1, ?, '2099-01-01T00:00:00Z')", args: [linkHash('slug')] });
  }
};
const post = (path, body, cookie) => {
  const r = request(app).post(path);
  return (cookie ? r.set('Cookie', cookie) : r).send(body);
};
const people = async () => (await db.execute('SELECT * FROM participants ORDER BY id')).rows;
const latestCode = async () => (await db.execute('SELECT code FROM owner_otps ORDER BY id DESC LIMIT 1')).rows[0].code;
const cookieOf = (r) => r.headers['set-cookie'].find(c => c.startsWith('sc_owner=')).split(';')[0];
const add = (name = 'Anna', phone = PHONE) => post('/api/admin/admin/participants', { name, phone });
const askCode = (phone = PHONE) => post('/api/draws/slug/join/code', { name: 'Me', phone });
const join = (code, phone = PHONE, cookie) => post('/api/draws/slug/join', { name: 'Me', phone, code }, cookie);
async function login(phone) {
  await post('/api/owner/otp/request', { phone });
  return cookieOf(await post('/api/owner/otp/verify', { phone, code: await latestCode() }));
}
// Opens the link in the latest SMS, as its receiver would.
async function openLink() {
  const token = sendSms.mock.calls.at(-1)[1].match(/#k=([\w-]+)/)[1];
  return cookieOf(await post('/api/r/slug/session', { token }));
}

describe('joining by link', () => {
  it('needs the code from the SMS, and logs in', async () => {
    await round();
    expect((await askCode('079 100 00 01')).body).toMatchObject({ needsCode: true });
    expect(await people()).toHaveLength(0);
    const r = await join(await latestCode());
    expect(r.status).toBe(200);
    expect(await people()).toMatchObject([{ name: 'Me', phone: PHONE, status: 'confirmed' }]);
    expect((await request(app).get('/api/r/slug').set('Cookie', cookieOf(r))).body.participant.status).toBe('confirmed');
  });

  it('refuses no code, a wrong code and a code for another phone', async () => {
    await round();
    await askCode();
    const code = await latestCode();
    expect((await join(undefined)).status).toBe(401);
    expect((await join(123456)).status).toBe(401);
    expect((await join(code === '000000' ? '111111' : '000000')).status).toBe(401);
    expect((await join(code, '+41791000002')).status).toBe(401);
    expect(await people()).toHaveLength(0);
  });

  it('a link login for one round is not proof enough to skip the code elsewhere', async () => {
    await round();
    await add();
    const cookie = await openLink();
    expect((await join(undefined, PHONE, cookie)).status).toBe(401);
  });

  it('adds a person once, even when sent twice at once', async () => {
    await round();
    const cookie = await login(EMAIL);
    const r = await Promise.all([join(undefined, EMAIL, cookie), join(undefined, EMAIL, cookie), join(undefined, EMAIL, cookie)]);
    expect(r.filter(x => x.status === 200)).toHaveLength(1);
    expect(await people()).toHaveLength(1);
  });

  it('confirms someone the organiser already added, keeping the name', async () => {
    await round();
    await add('Anna');
    await askCode();
    expect((await join(await latestCode())).status).toBe(200);
    expect(await people()).toMatchObject([{ name: 'Anna', status: 'confirmed' }]);
  });

  it('is refused before any SMS if the number or round is wrong', async () => {
    await round();
    expect((await askCode('079123547')).body.code).toBe('invalid_phone');
    await db.execute("UPDATE draws SET drawn_at = datetime('now')");
    expect((await askCode()).status).toBe(409);
    expect(sendSms).not.toHaveBeenCalled();
  });

  it('needs no code in test rounds', async () => {
    await round({ test: 1 });
    expect((await askCode()).body.needsCode).toBe(false);
    expect((await join()).status).toBe(200);
    expect(sendSms).not.toHaveBeenCalled();
  });
});

describe('added by the organiser', () => {
  it('must accept in an open round too, and can be sent the invitation again', async () => {
    await round();
    expect((await add()).body.status).toBe('pending');
    await db.execute('DELETE FROM sms_slots');
    const [p] = await people();
    expect((await post(`/api/admin/admin/participants/${p.id}/resend`)).status).toBe(200);
    expect((await post('/api/r/slug/accept', {}, await openLink())).status).toBe(200);
    expect((await people())[0].status).toBe('confirmed');
  });

  it('is refused with an impossible number', async () => {
    await round();
    expect((await add('Anna', '079123547')).body.code).toBe('invalid_phone');
  });
});

describe("This isn't me", () => {
  it('removes access, tells the organiser and stops SMS, even when added again', async () => {
    await round();
    await add();
    const cookie = await openLink();
    const oldToken = (await people())[0].token;
    expect((await post('/api/r/slug/decline', {}, cookie)).status).toBe(200);

    expect((await request(app).get('/api/r/slug').set('Cookie', cookie)).status).toBe(401);
    expect((await post('/api/r/slug/session', { token: oldToken })).status).toBe(404);
    expect((await request(app).get('/api/admin/admin')).body.participants[0].status).toBe('declined');

    const [p] = await people();
    await request(app).delete(`/api/admin/admin/participants/${p.id}`);
    sendSms.mockClear();
    expect((await add()).body).toMatchObject({ status: 'declined', smsFailed: true });
    expect((await askCode()).status).toBe(429);
    expect(sendSms).not.toHaveBeenCalled();
  });

  it('a wrong number is not drawn and does not let auto-draw start', async () => {
    await round({ mode: 'strict', auto: 1 });
    await add();
    await post('/api/r/slug/decline', {}, await openLink());
    let cookie;
    for (const n of [2, 3, 4]) {
      await add(`P${n}`, `+4179100000${n}`);
      cookie = await openLink();
      await post('/api/r/slug/accept', {}, cookie);
    }
    const drawn = async () => (await db.execute('SELECT drawn_at FROM draws')).rows[0].drawn_at;
    expect(await drawn()).toBe(null);
    expect((await post('/api/admin/admin/draw')).status).toBe(200);
    expect((await db.execute('SELECT * FROM assignments')).rows).toHaveLength(3);
  });

  it('is only for open invitations', async () => {
    await round();
    await add();
    const cookie = await openLink();
    await post('/api/r/slug/accept', {}, cookie);
    expect((await post('/api/r/slug/decline', {}, cookie)).status).toBe(409);
    await db.execute("UPDATE draws SET drawn_at = datetime('now')");
    expect((await post('/api/r/slug/decline', {}, cookie)).status).toBe(410);
    expect((await post('/api/r/slug/decline')).status).toBe(401);
  });

  it('someone logged in with that number can still join, under their own name', async () => {
    await round();
    await add('Anna');
    await post('/api/r/slug/decline', {}, await openLink());
    await db.execute('DELETE FROM sms_slots');
    // Their number is also in another round that may send SMS, so they can log in with it.
    await db.execute("INSERT INTO draws (sms_allowed, id, name, slug, admin_token, owner_name) VALUES (1, 2, 'B', 'b', 'adminB', 'B')");
    await db.execute({ sql: "INSERT INTO participants (draw_id, name, phone, token, token_expires_at) VALUES (2, 'Me', ?, 'tb', '2099-01-01')", args: [PHONE] });
    expect((await join(undefined, PHONE, await login(PHONE))).status).toBe(200);
    expect((await people()).filter(p => p.draw_id === 1)).toMatchObject([{ name: 'Me', status: 'confirmed' }]);
  });
});

describe('join links', () => {
  const key = (url) => url.split('/').pop();
  const open = (k) => request(app).get(`/api/draws/${k}`);
  const admin = async (tok = 'admin') => (await request(app).get(`/api/admin/${tok}`)).body;
  const create = async (name, tok = 'admin') => (await post(`/api/admin/${tok}/join-links`, { name })).body;
  const joinWith = async (k, phone) => {
    await db.execute('DELETE FROM sms_slots');
    await post(`/api/draws/${k}/join/code`, { name: 'Me', phone });
    return post(`/api/draws/${k}/join`, { name: 'Me', phone, code: await latestCode() });
  };
  const expire = (min, id) => db.execute({
    sql: 'UPDATE join_links SET expires_at = ? WHERE id = ? OR ? IS NULL', args: [new Date(Date.now() - min * 60000).toISOString(), id ?? null, id ?? null],
  });

  it('exist only on request, work for a day and are never shown again', async () => {
    const { adminToken } = (await post('/api/draws', { name: 'L', ownerName: 'O' }, await login(ADMIN))).body;
    expect((await admin(adminToken)).joinLinks).toEqual([]);
    const { url, expiresAt } = await create('Family', adminToken);
    const hours = (new Date(expiresAt) - Date.now()) / 3600000;
    expect(hours).toBeGreaterThan(23.9);
    expect(hours).toBeLessThanOrEqual(24);
    expect((await open(key(url))).status).toBe(200);
    expect(JSON.stringify(await admin(adminToken))).not.toContain(key(url));
    expect(JSON.stringify((await db.execute('SELECT * FROM join_links')).rows.map(r => ({ ...r })))).not.toContain(key(url));
  });

  it('several work at once, and stopping one leaves the others', async () => {
    await round();
    const a = await create('A'); const b = await create('B');
    expect((await joinWith(key(a.url), PHONE)).status).toBe(200);
    await request(app).delete(`/api/admin/admin/join-links/${a.id}`);
    expect((await open(key(a.url))).body.code).toBe('link_expired');
    expect((await post(`/api/draws/${key(a.url)}/join/code`, { name: 'Me', phone: '+41791000002' })).status).toBe(404);
    expect((await open(key(b.url))).status).toBe(200);
    expect(await people()).toHaveLength(1);
    await request(app).delete('/api/admin/admin/join-links');
    expect((await open(key(b.url))).status).toBe(404);
    expect((await admin()).joinLinks).toEqual([]);
  });

  const counts = async () => (await admin()).joinLinks.map(l => [l.number, l.codes, l.refused, l.joins]);
  const withDailyLimit = async (n, act) => {
    vi.stubEnv('SMS_DAILY_LIMIT', n);
    try { return await act(); } finally { vi.unstubAllEnvs(); }
  };

  it('are listed by how many people received codes, under their name or number', async () => {
    await db.execute("INSERT INTO draws (sms_allowed, id, name, slug, admin_token, owner_name, has_join_links) VALUES (1, 1, 'R', 'slug', 'admin', 'O', 1)");
    const a = await create('  Family chat '); const b = await create(); await create('x'.repeat(60));
    const ask = (l, n) => post(`/api/draws/${key(l.url)}/join/code`, { name: 'Me', phone: `+4179100000${n}` });
    await ask(a, 4); await ask(a, 5); await ask(a, 5); await ask(a, 6); // one of them twice
    for (const n of [2, 3]) {
      await ask(b, n);
      await post(`/api/draws/${key(b.url)}/join`, { name: 'Me', phone: `+4179100000${n}`, code: await latestCode() });
    }
    expect((await admin()).joinLinks.map(l => [l.name, l.number, l.codes, l.joins]))
      .toEqual([['Family chat', 1, 3, 0], ['', 2, 2, 2], ['x'.repeat(40), 3, 0, 0]]);
  });

  it('count a number once when a limit refuses it, and not when the app is out of SMS', async () => {
    await round();
    for (let i = 0; i < 6; i++) await askCode(); // 3 sent, 3 refused
    expect(await counts()).toEqual([[1, 1, 1, 0]]);
    expect((await withDailyLimit('3', () => askCode('+41791000002'))).status).toBe(429);
    expect(await counts()).toEqual([[1, 1, 1, 0]]);
  });

  it('a refused code uses up no limit', async () => {
    await round();
    for (let i = 0; i < 6; i++) await askCode();
    expect((await withDailyLimit('4', () => askCode('+41791000002'))).status).toBe(200);
  });

  it('note at most 100 refused numbers', async () => {
    await round();
    for (let i = 0; i < 130; i++) await askCode(`+41791${String(i).padStart(6, '0')}`); // 20 an hour per address
    expect(await counts()).toEqual([[1, 20, 100, 0]]);
  });

  it('do not count a code that failed to send', async () => {
    await round();
    sendSms.mockRejectedValueOnce(new Error('boom'));
    await askCode('+41791000002');
    expect(await counts()).toEqual([[1, 0, 0, 0]]);
  });

  it('count visits, but not chat previews', async () => {
    await round();
    const visit = (ua) => open('slug').set('User-Agent', ua);
    await visit('Mozilla/5.0 (iPhone)');
    await visit('Mozilla/5.0 (Linux; Android 13; CUBOT P80)');
    for (const ua of ['WhatsApp/2.23.20.0', 'TelegramBot (like TwitterBot)', 'facebookexternalhit/1.1', 'Slackbot-LinkExpanding 1.0']) await visit(ua);
    expect((await admin()).joinLinks[0].visits).toBe(2);
  });

  const remove = async (name) => {
    const id = (await people()).find(p => p.name === name).id;
    return (await request(app).delete(`/api/admin/admin/participants/${id}`)).body.link;
  };
  const enter = async (k, name, phone) => post(`/api/draws/${k}/join`, { name, phone }, await login(phone));

  it('removing someone names the link they joined with, if it still works, and counts them', async () => {
    await round();
    const { url, id } = await create('Chat');
    await enter(key(url), 'Anna', 'anna@example.ch');
    await enter(key(url), 'Bea', 'bea@example.ch');
    expect(await remove('Anna')).toEqual({ id, number: 2, name: 'Chat' });
    let link = (await admin()).joinLinks.find(l => l.id === id);
    expect([link.joins, link.removed]).toEqual([2, 1]);
    await request(app).delete(`/api/admin/admin/join-links/${id}`);
    expect(await remove('Bea')).toBeNull();
    link = (await db.execute({ sql: 'SELECT * FROM join_links WHERE id = ?', args: [id] })).rows[0];
    expect(link.removed).toBe(2);
  });

  it('removing someone names no link when it expired or they never used one', async () => {
    await round();
    await enter('slug', 'Anna', 'anna@example.ch');
    await expire(1);
    expect(await remove('Anna')).toBeNull();
    await post('/api/admin/admin/participants', { name: 'Bea', phone: '+41791000003' });
    expect(await remove('Bea')).toBeNull();
    expect((await db.execute('SELECT removed FROM join_links')).rows[0].removed).toBe(1);
  });

  it('someone the organiser added counts for the link once they join with it', async () => {
    await round();
    await post('/api/admin/admin/participants', { name: 'Anna', phone: '+41791000002' });
    await enter('slug', 'Anna', '+41791000002');
    expect((await remove('Anna')).number).toBe(1);
  });

  it('a removal sent twice, or by another organiser, counts nothing extra', async () => {
    await round();
    await db.execute("INSERT INTO draws (sms_allowed, id, name, slug, admin_token, owner_name) VALUES (1, 2, 'B', 'b', 'adminB', 'B')");
    await enter('slug', 'Anna', 'anna@example.ch');
    const { id } = (await people())[0];
    expect((await request(app).delete(`/api/admin/adminB/participants/${id}`)).body.link).toBeNull();
    expect((await admin()).joinLinks[0].removed).toBe(0);
    await Promise.all([1, 2].map(() => request(app).delete(`/api/admin/admin/participants/${id}`)));
    expect((await admin()).joinLinks[0].removed).toBe(1);
  });

  it("the round's permanent address does not let anyone join or see who is in", async () => {
    const { adminToken } = (await post('/api/draws', { name: 'L', ownerName: 'O' }, await login(ADMIN))).body;
    const { slug } = await admin(adminToken);
    expect((await open(slug)).body.code).toBe('link_expired');
    expect((await open(`${slug}/participants`)).status).toBe(404);
    expect((await post(`/api/draws/${slug}/join/code`, { name: 'Me', phone: PHONE })).status).toBe(404);
    expect((await post(`/api/draws/${slug}/join`, { name: 'Me', email: EMAIL }, await login(EMAIL))).status).toBe(404);
  });

  it('an expired one stops everything, but a code just received still works for 15 minutes', async () => {
    await round();
    await askCode();
    await expire(1);
    expect((await open('slug')).body.code).toBe('link_expired');
    expect((await request(app).get('/join/slug')).text).not.toContain('Wichtelrunde „R“');
    expect((await askCode('+41791000002')).status).toBe(404);
    expect((await admin()).joinLinks).toEqual([]);
    await expire(16);
    expect((await join(await latestCode())).status).toBe(404);
    await expire(5);
    expect((await join(await latestCode())).status).toBe(200);
  });

  it('a stopped one gets no extra minutes', async () => {
    await round();
    await askCode();
    await request(app).delete('/api/admin/admin/join-links');
    expect((await join(await latestCode())).status).toBe(404);
  });

  it('at most 20 are active, even when asked for at once; expired and stopped ones do not count', async () => {
    await round();
    const r = await Promise.all(Array.from({ length: 25 }, () => post('/api/admin/admin/join-links', {})));
    expect(r.filter(x => x.status === 200)).toHaveLength(19);
    expect(r.find(x => x.status === 409).body.code).toBe('too_many_links');
    await expire(1);
    expect((await post('/api/admin/admin/join-links', {})).status).toBe(200);
  });

  it('belong to their organiser', async () => {
    await round();
    await db.execute("INSERT INTO draws (sms_allowed, id, name, slug, admin_token, owner_name) VALUES (1, 2, 'B', 'b', 'adminB', 'B')");
    const { id } = (await admin()).joinLinks[0];
    await request(app).delete(`/api/admin/adminB/join-links/${id}`);
    await request(app).delete('/api/admin/adminB/join-links');
    expect((await open('slug')).status).toBe(200);
    expect((await post('/api/admin/wrong/join-links', {})).status).toBe(404);
    expect((await request(app).delete('/api/admin/wrong/join-links')).status).toBe(404);
  });

  it('cannot be made for invite-only or drawn rounds', async () => {
    await round({ mode: 'strict' });
    expect((await post('/api/admin/admin/join-links', {})).status).toBe(404);
    await db.execute("UPDATE draws SET invite_mode = 'relaxed', drawn_at = datetime('now')");
    expect((await post('/api/admin/admin/join-links', {})).status).toBe(404);
  });

  it('old links: drawn and invite-only rounds keep their address, open ones get one more day', async () => {
    await db.execute(`INSERT INTO draws (name, slug, admin_token, owner_name, invite_mode, drawn_at) VALUES
      ('A', 'openold', 'a', 'O', 'relaxed', NULL), ('B', 'drawnold', 'b', 'O', 'relaxed', '2026-12-01'), ('C', 'strictold', 'c', 'O', 'strict', NULL)`);
    for (let i = 0; i < 2; i++) await initDb();
    for (const k of ['openold', 'drawnold', 'strictold']) expect((await open(k)).status).toBe(200);
    await request(app).delete('/api/admin/a/join-links');
    await initDb(); // a restart must not bring a stopped link back
    expect((await open('openold')).status).toBe(404);
  });
});

describe('stuck while joining', () => {
  const issues = async () => (await request(app).get('/api/admin/admin')).body.joinIssues;
  const stuck = async (phone = PHONE) => {
    sendSms.mockRejectedValueOnce(new Error('boom'));
    expect((await askCode(phone)).status).toBe(500);
  };

  it('lists a failed SMS once, outside the participants', async () => {
    await round();
    await stuck(); await stuck();
    expect(await issues()).toMatchObject([{ name: 'Me', phone: PHONE, reason: 'sms' }]);
    expect(await people()).toHaveLength(0);
  });

  it('lists used-up codes and the limit of the whole app, but not the short limit or an unentered code', async () => {
    await round();
    for (let i = 0; i < 4; i++) await askCode();
    expect(await issues()).toHaveLength(0);
    for (let i = 0; i < 10; i++) await db.execute("INSERT INTO sms_slots (event, phone) VALUES ('otp', '41791000001')");
    await askCode();
    expect(await issues()).toMatchObject([{ reason: 'codes' }]);
    process.env.SMS_DAILY_LIMIT = '0';
    try { await askCode('+41791000002'); } finally { delete process.env.SMS_DAILY_LIMIT; }
    expect((await issues()).map(i => i.reason).sort()).toEqual(['codes', 'sms']);
  });

  it('leaves the list by joining, being invited or being removed', async () => {
    await round();
    await stuck();
    await askCode();
    expect((await join(await latestCode())).status).toBe(200);
    expect(await issues()).toHaveLength(0);

    await stuck('+41791000002');
    expect((await add('Me', '+41791000002')).body.status).toBe('pending');
    expect(await issues()).toHaveLength(0);

    await stuck('+41791000003');
    const [i] = await issues();
    await request(app).delete(`/api/admin/wrong/join-issues/${i.id}`);
    expect(await issues()).toHaveLength(1);
    await request(app).delete(`/api/admin/admin/join-issues/${i.id}`);
    expect(await issues()).toHaveLength(0);
  });

  it('belongs to one round: another organiser cannot remove it', async () => {
    await round();
    await stuck();
    await db.execute("INSERT INTO draws (sms_allowed, id, name, slug, admin_token, owner_name) VALUES (1, 2, 'B', 'b', 'adminB', 'B')");
    await request(app).delete(`/api/admin/adminB/join-issues/${(await issues())[0].id}`);
    expect(await issues()).toHaveLength(1);
  });

  it('does not list people already in the round, and is deleted by the draw', async () => {
    await round();
    await add();
    await stuck();
    expect(await issues()).toHaveLength(0);
    await stuck('+41791000009');
    for (const n of [2, 3, 4]) {
      await add(`P${n}`, `+4179100000${n}`);
      await post('/api/r/slug/accept', {}, await openLink());
    }
    expect((await post('/api/admin/admin/draw')).status).toBe(200);
    expect((await db.execute('SELECT * FROM join_issues')).rows).toHaveLength(0);
  });

  it('stops at 200 people', async () => {
    await round();
    for (let i = 0; i < 200; i++) await db.execute({ sql: "INSERT INTO join_issues (draw_id, phone, name, reason) VALUES (1, ?, 'X', 'sms')", args: [`p${i}`] });
    await stuck();
    expect(await issues()).toHaveLength(200);
  });
});

describe('too many login codes', () => {
  it('shows once a day in the history of people in a round, and keeps a failed SMS visible', async () => {
    await round();
    sendSms.mockRejectedValueOnce(new Error('boom'));
    await add();
    await db.execute("UPDATE draws SET owner_phone = '+41700000000', owner_user_id = NULL");
    await linkUsers();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    for (let i = 0; i < 10; i++) await db.execute("INSERT INTO sms_slots (event, phone) VALUES ('otp', '41791000001')");
    for (let i = 0; i < 2; i++) expect((await post('/api/owner/otp/request', { phone: PHONE })).body.code).toBe('codes_daily');
    const history = (await request(app).get('/api/admin/admin')).body.participants[0].smsLog.map(e => e.event);
    expect(history).toEqual(['invite', 'otp_blocked']);
    expect(warn.mock.calls.join()).toContain('+41 *** 01');
    expect(warn.mock.calls.join()).not.toContain('791000');
    warn.mockRestore();
    const mine = await request(app).get('/api/my-draws').set('Cookie', await login('+41700000000'));
    expect(mine.body.draws[0].owner.failedCount).toBe(1);
  });

  it('is not noted for the short limit or the limit of the whole app', async () => {
    await round();
    await add();
    for (let i = 0; i < 4; i++) await post('/api/owner/otp/request', { phone: PHONE });
    process.env.SMS_DAILY_LIMIT = '1';
    try { await post('/api/owner/otp/request', { phone: PHONE }); } finally { delete process.env.SMS_DAILY_LIMIT; }
    expect((await db.execute("SELECT * FROM sms_log WHERE event = 'otp_blocked'")).rows).toHaveLength(0);
  });
});

describe('app admins', () => {
  const create = async (phone) => post('/api/draws', { name: 'T', ownerName: 'O', isTest: true }, await login(phone));
  it('alone can create test rounds, whatever the page shows', async () => {
    expect((await create(ADMIN)).status).toBe(200);
    expect((await create(EMAIL)).status).toBe(403);
    const me = async (phone) => (await request(app).get('/api/my-draws').set('Cookie', await login(phone))).body.isAppAdmin;
    expect(await me(ADMIN)).toBe(true);
    expect(await me(EMAIL)).toBe(false);
  });

  it('are nobody when the list is empty', async () => {
    const prev = process.env.ADMINS;
    // The former admin's number is in a round that may send SMS, so it can still log in.
    await db.execute("INSERT INTO draws (sms_allowed, id, name, slug, admin_token, owner_name) VALUES (1, 9, 'S', 's9', 'admin9', 'S')");
    await db.execute({ sql: "INSERT INTO participants (draw_id, name, phone, token, token_expires_at) VALUES (9, 'A', ?, 't9', '2099-01-01')", args: [ADMIN] });
    try {
      for (const v of [undefined, '', ' , ']) {
        await db.execute('DELETE FROM sms_slots');
        if (v === undefined) delete process.env.ADMINS; else process.env.ADMINS = v;
        expect((await create(ADMIN)).status).toBe(403);
      }
    } finally { process.env.ADMINS = prev; }
  });

  it('need their phone on their account: until then, the page asks for it', async () => {
    await db.execute('DELETE FROM users');
    const cookie = await login(ADMIN_EMAIL);
    const me = async () => (await request(app).get('/api/my-draws').set('Cookie', cookie)).body;
    expect(await me()).toMatchObject({ isAppAdmin: false, adminNeedsPhone: true });
    expect((await post('/api/draws', { name: 'T', ownerName: 'O', isTest: true }, cookie)).status).toBe(403);
    // Unknown to every round, the phone still gets its code by SMS: the account is an admin's.
    expect((await post('/api/account/address/code', { phone: ADMIN }, cookie)).status).toBe(200);
    expect(sendSms).toHaveBeenCalledOnce();
    const code = (await db.execute({ sql: 'SELECT code FROM owner_otps WHERE phone = ? ORDER BY id DESC', args: [ADMIN] })).rows[0].code;
    expect((await post('/api/account/address/verify', { phone: ADMIN, code }, cookie)).status).toBe(200);
    expect(await me()).toMatchObject({ isAppAdmin: true, adminNeedsPhone: false });
    // Now the phone logs in by SMS, and as admin.
    expect((await request(app).get('/api/my-draws').set('Cookie', await login(ADMIN))).body.isAppAdmin).toBe(true);
  });

  it('a phone that is not on an admin account gets no admin rights, nor an SMS code', async () => {
    await db.execute('DELETE FROM users');
    await db.execute("INSERT INTO users (phone) VALUES ('+41700000000')");
    expect((await post('/api/owner/otp/request', { phone: ADMIN })).status).toBe(200);
    expect(sendSms).not.toHaveBeenCalled();
  });

  it('test messages stay out of the live log, except as a masked line', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    // Runs one test round's messages as the live site would and returns what was logged.
    const logged = async (env, value, mode, act) => {
      for (const t of ['join_links', 'assignments', 'participants', 'draws']) await db.execute(`DELETE FROM ${t}`);
      await round({ mode, test: 1 });
      await db.execute("UPDATE draws SET name = 'Bürowichteln', owner_name = 'Olivia'");
      log.mockClear();
      const prev = process.env[env];
      process.env[env] = value;
      try { await act(); } finally {
        if (prev === undefined) delete process.env[env]; else process.env[env] = prev;
      }
      return log.mock.calls.map(c => c.join(' '));
    };
    const ok = async (request) => expect((await request).status).toBe(200);
    const resend = async (what) => ok(post(`/api/admin/admin/participants/${(await people())[0].id}/${what}`));

    for (const [env, value] of [['AWS_LAMBDA_FUNCTION_NAME', 'server'], ['NODE_ENV', 'production']]) {
      const invites = await logged(env, value, 'strict', async () => {
        await ok(add());
        await resend('resend');
        await ok(post('/api/draws/slug/check-invite', { phone: PHONE }));
      });
      const [{ id }] = await people();
      const rest = `round 1, participant ${id}, to A*** (+41 *** 01), from O***, title [hidden], [link hidden]`;
      expect(invites).toEqual(['invite', 'resend invite', 'resend invite (check-invite)'].map(e => `[TEST] ${e}: ${rest}`));

      const draws = await logged(env, value, 'relaxed', async () => {
        await ok(add());
        await ok(add('Bruno', '+41791000002'));
        await ok(post('/api/admin/admin/draw'));
        await resend('notify');
      });
      const [a, b] = (await people()).map(p => p.id);
      const anna = `round 1, participant ${a}, to A*** (+41 *** 01)`;
      const bruno = `round 1, participant ${b}, to B*** (+41 *** 02)`;
      expect(draws.sort()).toEqual([
        `[TEST] added: ${anna}, from O***, title [hidden]`,
        `[TEST] added: ${bruno}, from O***, title [hidden]`,
        `[TEST] assignment: ${anna}, receiver B***, [link hidden]`,
        `[TEST] assignment: ${bruno}, receiver A***, [link hidden]`,
        `[TEST] resend assignment: ${anna}, receiver B***, [link hidden]`,
      ].sort());

      const all = [...invites, ...draws].join('\n');
      const secrets = ['Anna', 'Bruno', 'Olivia', 'Bürowichteln', '791000', '#k=', 'http', ...(await people()).map(p => p.token)];
      for (const secret of secrets) expect(all).not.toContain(secret);
    }
    log.mockRestore();
  });

  it('local development logs test messages in full', async () => {
    await round({ test: 1 });
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    await add();
    const [p] = await people();
    expect(log).toHaveBeenCalledWith(expect.stringContaining(`Added SMS to Anna (${PHONE})`));
    await db.execute("UPDATE draws SET invite_mode = 'strict'");
    await add('Bruno', '+41791000002');
    expect(log.mock.calls.at(-1)[0]).toContain(`#k=${(await people()).find(x => x.id !== p.id).token}`);
    log.mockRestore();
  });
});
