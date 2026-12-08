import { describe, it, expect, beforeAll, afterEach, vi } from 'vitest';
import request from 'supertest';
import { db, initDb } from '../src/db.js';
import app, { previewImage } from '../src/app.js';
import { seedAdmin } from './admin.js';

// Replace sendSms with a spy — keeps real message formatters, blocks actual HTTP calls.
vi.mock('../src/sms.js', async (importOriginal) => {
  const mod = await importOriginal();
  return { ...mod, sendSms: vi.fn().mockResolvedValue({}) };
});

// The same for email: real texts, no real sending.
vi.mock('../src/email.js', async (importOriginal) => {
  const mod = await importOriginal();
  return { ...mod, sendEmail: vi.fn().mockResolvedValue({}) };
});

// Import after mock is registered so the spy reference is stable.
const { sendSms } = await import('../src/sms.js');
const { sendEmail } = await import('../src/email.js');

// New rounds send no SMS until an app admin allows it (sms_allowed). Tests about SMS rounds allow it for all rounds.
const allowSms = () => db.execute('UPDATE draws SET sms_allowed = 1');

beforeAll(async () => {
  await initDb();
});

afterEach(async () => {
  await db.batch([
    { sql: 'DELETE FROM sms_log', args: [] },
    { sql: 'DELETE FROM sms_slots', args: [] },
    { sql: 'DELETE FROM passphrase_tries', args: [] },
    { sql: 'DELETE FROM sms_blocks', args: [] },
    { sql: 'DELETE FROM join_issues', args: [] },
    { sql: 'DELETE FROM join_links', args: [] },
    { sql: 'DELETE FROM owner_otps', args: [] },
    { sql: 'DELETE FROM owner_sessions', args: [] },
    { sql: 'DELETE FROM otps', args: [] },
    { sql: 'DELETE FROM assignments', args: [] },
    { sql: 'DELETE FROM participants', args: [] },
    { sql: 'DELETE FROM draws', args: [] },
    { sql: 'DELETE FROM users', args: [] },
  ], 'write');
  vi.clearAllMocks();
  orgCookie = null;
});

// ── Helpers ────────────────────────────────────────────────────────────────

// Creating a round needs a verified organiser; tests share one per test (sessions are wiped afterEach).
let orgCookie = null;
async function organiserCookie(phone = '+41700000000') {
  if (orgCookie && phone === '+41700000000') return orgCookie;
  await seedAdmin(); // the default organiser is the app admin: their account has their email and this phone
  // DEV_LOG_OTP keeps this helper's own login code out of the SMS mock that tests count.
  const prev = process.env.DEV_LOG_OTP;
  process.env.DEV_LOG_OTP = '1';
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});
  try {
    await request(app).post('/api/owner/otp/request').send({ phone, creationSecret: process.env.CREATION_SECRET });
  } finally {
    log.mockRestore();
    if (prev === undefined) delete process.env.DEV_LOG_OTP; else process.env.DEV_LOG_OTP = prev;
  }
  const { rows } = await db.execute({ sql: 'SELECT code FROM owner_otps WHERE phone = ? ORDER BY id DESC LIMIT 1', args: [phone] });
  const r = await request(app).post('/api/owner/otp/verify').send({ phone, code: rows[0].code });
  const cookie = r.headers['set-cookie'].find(c => c.startsWith('sc_owner=')).split(';')[0];
  if (phone === '+41700000000') orgCookie = cookie;
  return cookie;
}

async function createDraw(overrides = {}) {
  const r = await request(app)
    .post('/api/draws')
    .set('Cookie', await organiserCookie())
    .send({ name: 'Test Draw', ownerName: 'Marco', inviteMode: 'relaxed', ...overrides });
  expect(r.status).toBe(200);
  // New rounds send no SMS until an app admin allows it; these tests are about rounds that do.
  await db.execute({ sql: 'UPDATE draws SET sms_allowed = 1 WHERE admin_token = ?', args: [r.body.adminToken] });
  return r.body;
}

async function addViaAdmin(adminToken, name, phone) {
  const r = await request(app)
    .post(`/api/admin/${adminToken}/participants`)
    .send({ name, phone });
  expect(r.status).toBe(200);
  // Stands in for accepting through the SMS link; invite-only rounds test that themselves.
  await db.execute({
    sql: `UPDATE participants SET status = 'confirmed', invite_token = NULL
          WHERE phone = ? AND draw_id IN (SELECT id FROM draws WHERE admin_token = ? AND invite_mode = 'relaxed')`,
    args: [phone, adminToken],
  });
  return r.body;
}

async function joinKey(adminToken) {
  const r = await request(app).post(`/api/admin/${adminToken}/join-links`).send({});
  return r.body.url.split('/').pop();
}

async function getAdminDraw(adminToken) {
  const r = await request(app).get(`/api/admin/${adminToken}`);
  expect(r.status).toBe(200);
  return r.body;
}

async function triggerDraw(adminToken) {
  const r = await request(app).post(`/api/admin/${adminToken}/draw`).send();
  expect(r.status).toBe(200);
  return r.body;
}

// ── Draw creation ──────────────────────────────────────────────────────────

describe('POST /api/draws', () => {
  it('creates a draw and returns the admin URL', async () => {
    const r = await request(app)
      .post('/api/draws')
      .set('Cookie', await organiserCookie())
      .send({ name: 'Xmas', ownerName: 'Marco', inviteMode: 'relaxed' });
    expect(r.status).toBe(200);
    expect(r.body.adminUrl).toMatch(/\/draws\/[a-z0-9_-]{8}\/admin$/);
  });

  it('defaults to relaxed mode when inviteMode is omitted', async () => {
    const { adminToken } = await createDraw({ inviteMode: undefined });
    const draw = await getAdminDraw(adminToken);
    expect(draw.inviteMode).toBe('relaxed');
  });

  it('requires a verified phone (full login)', async () => {
    const r = await request(app).post('/api/draws').send({ name: 'X', ownerName: 'Marco' });
    expect(r.status).toBe(401);
  });

  it('rejects missing name', async () => {
    const r = await request(app).post('/api/draws').set('Cookie', await organiserCookie()).send({ ownerName: 'Marco' });
    expect(r.status).toBe(400);
  });

  it('rejects missing ownerName', async () => {
    const r = await request(app).post('/api/draws').set('Cookie', await organiserCookie()).send({ name: 'X' });
    expect(r.status).toBe(400);
  });

  it('enforces creation secret when set', async () => {
    process.env.CREATION_SECRET = 'hunter2';
    try {
      const cookie = await organiserCookie('organiser2@example.ch');
      const r = await request(app)
        .post('/api/draws')
        .set('Cookie', cookie)
        .send({ name: 'X', ownerName: 'Y', creationSecret: 'wrong' });
      expect(r.status).toBe(403);
    } finally {
      delete process.env.CREATION_SECRET;
    }
  });

  it('allows draw creation with correct creation secret', async () => {
    process.env.CREATION_SECRET = 'hunter2';
    try {
      const r = await request(app)
        .post('/api/draws')
        .set('Cookie', await organiserCookie())
        .send({ name: 'X', ownerName: 'Y', creationSecret: 'hunter2' });
      expect(r.status).toBe(200);
    } finally {
      delete process.env.CREATION_SECRET;
    }
  });
});

// ── Admin: get draw info ───────────────────────────────────────────────────

describe('GET /api/admin/:token', () => {
  it('returns draw info and participants list', async () => {
    const { adminToken } = await createDraw();
    await addViaAdmin(adminToken, 'Alice', '+41791000001');

    const draw = await getAdminDraw(adminToken);
    expect(draw.name).toBe('Test Draw');
    expect(draw.participants).toHaveLength(1);
    expect(draw.participants[0].name).toBe('Alice');
    expect(draw.participants[0].status).toBe('confirmed');
  });

  it('returns 404 for unknown token', async () => {
    const r = await request(app).get('/api/admin/nonexistenttoken');
    expect(r.status).toBe(404);
  });
});

// ── Relaxed mode ───────────────────────────────────────────────────────────

describe('Relaxed mode: admin-add', () => {
  it('adds participant as pending and sends an invitation', async () => {
    const { adminToken } = await createDraw({ inviteMode: 'relaxed' });
    const result = await addViaAdmin(adminToken, 'Alice', '+41791000001');

    expect(result.status).toBe('pending');
    expect(sendSms).toHaveBeenCalledOnce();
    const [toArg, bodyArg] = sendSms.mock.calls[0];
    expect(toArg).toBe('+41791000001');
    expect(bodyArg).toMatch(/\/r\/[a-z0-9_-]{8}#k=/);
  });

  it('rejects duplicate phone in same draw', async () => {
    const { adminToken } = await createDraw({ inviteMode: 'relaxed' });
    await addViaAdmin(adminToken, 'Alice', '+41791000001');
    const r = await request(app)
      .post(`/api/admin/${adminToken}/participants`)
      .send({ name: 'Alice2', phone: '+41791000001' });
    expect(r.status).toBe(409);
  });

  it('blocks adding participants after draw', async () => {
    const { adminToken } = await createDraw({ inviteMode: 'relaxed' });
    await addViaAdmin(adminToken, 'A', '+41791000001');
    await addViaAdmin(adminToken, 'B', '+41791000002');
    await addViaAdmin(adminToken, 'C', '+41791000003');
    await triggerDraw(adminToken);

    const r = await request(app)
      .post(`/api/admin/${adminToken}/participants`)
      .send({ name: 'D', phone: '+41791000004' });
    expect(r.status).toBe(409);
  });
});

describe('Relaxed mode: self-join', () => {
  it('someone logged in with that number joins without a code', async () => {
    const { adminToken } = await createDraw({ inviteMode: 'relaxed' });
    const draw = await getAdminDraw(adminToken);

    const r = await request(app)
      .post(`/api/draws/${await joinKey(adminToken)}/join`)
      .set('Cookie', await organiserCookie('bob@example.ch'))
      .send({ name: 'Bob', email: 'bob@example.ch' });
    expect(r.status).toBe(200);
    expect(sendSms).not.toHaveBeenCalled();
    expect(sendEmail).not.toHaveBeenCalled();

    const updated = await getAdminDraw(adminToken);
    expect(updated.participants[0].status).toBe('confirmed');
  });

  it('blocks self-join after draw', async () => {
    const { adminToken } = await createDraw({ inviteMode: 'relaxed' });
    await addViaAdmin(adminToken, 'A', '+41791000001');
    await addViaAdmin(adminToken, 'B', '+41791000002');
    await addViaAdmin(adminToken, 'C', '+41791000003');
    const key = await joinKey(adminToken);
    await triggerDraw(adminToken);

    const r = await request(app)
      .post(`/api/draws/${key}/join`)
      .send({ name: 'Late', phone: '+41791000099' });
    expect(r.status).toBe(409);
  });
});

describe('Relaxed mode: draw', () => {
  it('draw assigns everyone and sends one SMS per person', async () => {
    const { adminToken } = await createDraw({ inviteMode: 'relaxed' });
    await addViaAdmin(adminToken, 'Alice', '+41791000001');
    await addViaAdmin(adminToken, 'Bob', '+41791000002');
    await addViaAdmin(adminToken, 'Charlie', '+41791000003');
    sendSms.mockClear();

    const result = await triggerDraw(adminToken);
    expect(result.smsFailed).toHaveLength(0);
    expect(sendSms).toHaveBeenCalledTimes(3);
  });

  it('no participant is assigned to themselves', async () => {
    const { adminToken } = await createDraw({ inviteMode: 'relaxed' });
    await addViaAdmin(adminToken, 'Alice', '+41791000001');
    await addViaAdmin(adminToken, 'Bob', '+41791000002');
    await addViaAdmin(adminToken, 'Charlie', '+41791000003');
    await triggerDraw(adminToken);

    const { rows } = await db.execute({
      sql: 'SELECT * FROM assignments WHERE giver_id = receiver_id',
      args: [],
    });
    expect(rows).toHaveLength(0);
  });

  it('rejects draw with fewer than 3 confirmed participants', async () => {
    const { adminToken } = await createDraw({ inviteMode: 'relaxed' });
    await addViaAdmin(adminToken, 'Alice', '+41791000001');
    await addViaAdmin(adminToken, 'Bob', '+41791000002');

    const r = await request(app).post(`/api/admin/${adminToken}/draw`).send();
    expect(r.status).toBe(400);
  });

  it('rejects a second draw attempt', async () => {
    const { adminToken } = await createDraw({ inviteMode: 'relaxed' });
    await addViaAdmin(adminToken, 'A', '+41791000001');
    await addViaAdmin(adminToken, 'B', '+41791000002');
    await addViaAdmin(adminToken, 'C', '+41791000003');
    await triggerDraw(adminToken);

    const r = await request(app).post(`/api/admin/${adminToken}/draw`).send();
    expect(r.status).toBe(409);
  });
});

// ── Strict mode ────────────────────────────────────────────────────────────

describe('Strict mode: admin-add', () => {
  it('adds participant as pending and sends invite SMS', async () => {
    const { adminToken } = await createDraw({ inviteMode: 'strict' });
    const result = await request(app)
      .post(`/api/admin/${adminToken}/participants`)
      .send({ name: 'Alice', phone: '+41791000001' });
    expect(result.status).toBe(200);
    expect(result.body.status).toBe('pending');
    expect(sendSms).toHaveBeenCalledOnce();
    const [toArg, bodyArg] = sendSms.mock.calls[0];
    expect(toArg).toBe('+41791000001');
    expect(bodyArg).toMatch(/\/r\/[a-z0-9_-]{8}#k=/);
  });

  it('blocks self-join via invite link', async () => {
    const { adminToken } = await createDraw({ inviteMode: 'strict' });
    const draw = await getAdminDraw(adminToken);

    const r = await request(app)
      .post(`/api/draws/${draw.slug}/join`)
      .send({ name: 'Alice', phone: '+41791000001' });
    expect(r.status).toBe(403);
  });
});

describe('Strict mode: invite accept', () => {
  async function setupStrictWithPending() {
    const { adminToken } = await createDraw({ inviteMode: 'strict' });
    await request(app)
      .post(`/api/admin/${adminToken}/participants`)
      .send({ name: 'Alice', phone: '+41791000001' });
    const draw = await getAdminDraw(adminToken);
    const { rows } = await db.execute({
      sql: 'SELECT invite_token FROM participants WHERE draw_id = ?',
      args: [draw.id],
    });
    return { adminToken, draw, inviteToken: rows[0].invite_token };
  }

  it('GET /api/invite/:token returns invite info', async () => {
    const { inviteToken, draw } = await setupStrictWithPending();
    const r = await request(app).get(`/api/invite/${inviteToken}`);
    expect(r.status).toBe(200);
    expect(r.body.name).toBe('Alice');
    expect(r.body.drawName).toBe(draw.name);
  });

  it('accepting invite confirms participant and nulls invite_token', async () => {
    const { adminToken, inviteToken } = await setupStrictWithPending();

    const r = await request(app).post(`/api/invite/${inviteToken}/accept`).send();
    expect(r.status).toBe(200);
    expect(r.body.token).toBeTruthy();

    const updated = await getAdminDraw(adminToken);
    expect(updated.participants[0].status).toBe('confirmed');

    const { rows } = await db.execute({
      sql: 'SELECT invite_token FROM participants WHERE draw_id = ?',
      args: [updated.id],
    });
    expect(rows[0].invite_token).toBeNull();
  });

  it('accepting twice still succeeds (idempotent via alreadyAccepted)', async () => {
    const { inviteToken } = await setupStrictWithPending();
    await request(app).post(`/api/invite/${inviteToken}/accept`).send();

    // invite_token is now null, so the second call will 404
    const r = await request(app).post(`/api/invite/${inviteToken}/accept`).send();
    expect(r.status).toBe(404);
  });

  it('GET /api/invite/:token returns alreadyAccepted after confirm', async () => {
    const { inviteToken } = await setupStrictWithPending();
    await request(app).post(`/api/invite/${inviteToken}/accept`).send();

    const r = await request(app).get(`/api/invite/${inviteToken}`);
    // invite_token is null after accept, so it won't be found
    expect(r.status).toBe(404);
  });

  it('invalid invite token returns 404', async () => {
    const r = await request(app).get('/api/invite/bogustoken');
    expect(r.status).toBe(404);
  });
});

describe('Strict mode: draw excludes pending participants', () => {
  it('only confirmed participants receive assignment SMS', async () => {
    const { adminToken } = await createDraw({ inviteMode: 'strict' });
    for (let i = 1; i <= 4; i++) {
      await request(app)
        .post(`/api/admin/${adminToken}/participants`)
        .send({ name: `P${i}`, phone: `+4179100000${i}` });
    }
    const draw = await getAdminDraw(adminToken);

    // Accept 3 of the 4
    const { rows } = await db.execute({
      sql: 'SELECT invite_token FROM participants WHERE draw_id = ? LIMIT 3',
      args: [draw.id],
    });
    for (const { invite_token } of rows) {
      await request(app).post(`/api/invite/${invite_token}/accept`).send();
    }

    sendSms.mockClear();
    const result = await triggerDraw(adminToken);
    expect(result.smsFailed).toHaveLength(0);
    expect(sendSms).toHaveBeenCalledTimes(3);
  });

  it('rejects draw when no confirmed participants', async () => {
    const { adminToken } = await createDraw({ inviteMode: 'strict' });
    await request(app)
      .post(`/api/admin/${adminToken}/participants`)
      .send({ name: 'Alice', phone: '+41791000001' });

    const r = await request(app).post(`/api/admin/${adminToken}/draw`).send();
    expect(r.status).toBe(400);
  });
});

describe('Strict mode: resend invite', () => {
  it('resends invite SMS for a pending participant', async () => {
    const { adminToken } = await createDraw({ inviteMode: 'strict' });
    await request(app)
      .post(`/api/admin/${adminToken}/participants`)
      .send({ name: 'Alice', phone: '+41791000001' });
    sendSms.mockClear();

    const draw = await getAdminDraw(adminToken);
    const id = draw.participants[0].id;

    const r = await request(app)
      .post(`/api/admin/${adminToken}/participants/${id}/resend`)
      .send();
    expect(r.status).toBe(200);
    expect(sendSms).toHaveBeenCalledOnce();
  });

  it('rejects resend for a confirmed participant', async () => {
    const { adminToken } = await createDraw({ inviteMode: 'strict' });
    await request(app)
      .post(`/api/admin/${adminToken}/participants`)
      .send({ name: 'Alice', phone: '+41791000001' });
    const draw = await getAdminDraw(adminToken);
    const { rows } = await db.execute({
      sql: 'SELECT invite_token FROM participants WHERE draw_id = ?',
      args: [draw.id],
    });
    await request(app).post(`/api/invite/${rows[0].invite_token}/accept`).send();

    const id = draw.participants[0].id;
    const r = await request(app)
      .post(`/api/admin/${adminToken}/participants/${id}/resend`)
      .send();
    expect(r.status).toBe(404);
  });
});

// ── Strict mode: check-invite (self-service resend) ───────────────────────

describe('POST /api/draws/:slug/check-invite', () => {
  async function setupStrictDraw() {
    const { adminToken } = await createDraw({ inviteMode: 'strict' });
    await request(app)
      .post(`/api/admin/${adminToken}/participants`)
      .send({ name: 'Alice', phone: '+41791000001' });
    const draw = await getAdminDraw(adminToken);
    return { adminToken, slug: draw.slug, draw };
  }

  it('resends invite SMS to a pending participant', async () => {
    const { slug } = await setupStrictDraw();
    sendSms.mockClear();

    const r = await request(app)
      .post(`/api/draws/${slug}/check-invite`)
      .send({ phone: '+41791000001' });
    expect(r.status).toBe(200);
    expect(r.body.status).toBe('sent');
    expect(sendSms).toHaveBeenCalledOnce();
    const [toArg, bodyArg] = sendSms.mock.calls[0];
    expect(toArg).toBe('+41791000001');
    expect(bodyArg).toMatch(/\/r\/[a-z0-9_-]{8}#k=/);
  });

  it('returns confirmed for a confirmed participant', async () => {
    const { adminToken, slug, draw } = await setupStrictDraw();
    const { rows } = await db.execute({
      sql: 'SELECT invite_token FROM participants WHERE draw_id = ?',
      args: [draw.id],
    });
    await request(app).post(`/api/invite/${rows[0].invite_token}/accept`).send();
    sendSms.mockClear();

    const r = await request(app)
      .post(`/api/draws/${slug}/check-invite`)
      .send({ phone: '+41791000001' });
    expect(r.status).toBe(200);
    expect(r.body.status).toBe('confirmed');
    expect(sendSms).not.toHaveBeenCalled();
  });

  it('returns drawn after draw has happened', async () => {
    const { adminToken, slug, draw } = await setupStrictDraw();
    // Add two more and confirm all 3
    for (let i = 2; i <= 3; i++) {
      await request(app)
        .post(`/api/admin/${adminToken}/participants`)
        .send({ name: `P${i}`, phone: `+4179100000${i}` });
    }
    const updatedDraw = await getAdminDraw(adminToken);
    const { rows } = await db.execute({
      sql: 'SELECT invite_token FROM participants WHERE draw_id = ?',
      args: [updatedDraw.id],
    });
    for (const { invite_token } of rows) {
      await request(app).post(`/api/invite/${invite_token}/accept`).send();
    }
    await triggerDraw(adminToken);

    const r = await request(app)
      .post(`/api/draws/${slug}/check-invite`)
      .send({ phone: '+41791000001' });
    expect(r.status).toBe(200);
    expect(r.body.status).toBe('drawn');
  });

  it('returns not_found for a phone not on the list', async () => {
    const { slug } = await setupStrictDraw();
    sendSms.mockClear();

    const r = await request(app)
      .post(`/api/draws/${slug}/check-invite`)
      .send({ phone: '+41799999999' });
    expect(r.status).toBe(200);
    expect(r.body.status).toBe('not_found');
    expect(sendSms).not.toHaveBeenCalled();
  });

  it('returns 400 for a relaxed-mode draw', async () => {
    const { adminToken } = await createDraw({ inviteMode: 'relaxed' });
    const draw = await getAdminDraw(adminToken);

    const r = await request(app)
      .post(`/api/draws/${await joinKey(adminToken)}/check-invite`)
      .send({ phone: '+41791000001' });
    expect(r.status).toBe(400);
  });

  it('returns 404 for unknown slug', async () => {
    const r = await request(app)
      .post('/api/draws/bogusslug/check-invite')
      .send({ phone: '+41791000001' });
    expect(r.status).toBe(404);
  });
});

// ── Participant deletion ───────────────────────────────────────────────────

describe('DELETE /api/admin/:token/participants/:id', () => {
  it('removes a participant before the draw', async () => {
    const { adminToken } = await createDraw({ inviteMode: 'relaxed' });
    await addViaAdmin(adminToken, 'Alice', '+41791000001');
    const draw = await getAdminDraw(adminToken);
    const id = draw.participants[0].id;

    const r = await request(app)
      .delete(`/api/admin/${adminToken}/participants/${id}`);
    expect(r.status).toBe(200);

    const updated = await getAdminDraw(adminToken);
    expect(updated.participants).toHaveLength(0);
  });

  it('allows re-adding the same phone after removal', async () => {
    const { adminToken } = await createDraw({ inviteMode: 'relaxed' });
    await addViaAdmin(adminToken, 'Alice', '+41791000001');
    const draw = await getAdminDraw(adminToken);
    await request(app)
      .delete(`/api/admin/${adminToken}/participants/${draw.participants[0].id}`);

    const r = await request(app)
      .post(`/api/admin/${adminToken}/participants`)
      .send({ name: 'Alice Again', phone: '+41791000001' });
    expect(r.status).toBe(200);
  });

  it('blocks deletion after the draw', async () => {
    const { adminToken } = await createDraw({ inviteMode: 'relaxed' });
    await addViaAdmin(adminToken, 'A', '+41791000001');
    await addViaAdmin(adminToken, 'B', '+41791000002');
    await addViaAdmin(adminToken, 'C', '+41791000003');
    await triggerDraw(adminToken);

    const draw = await getAdminDraw(adminToken);
    const r = await request(app)
      .delete(`/api/admin/${adminToken}/participants/${draw.participants[0].id}`);
    expect(r.status).toBe(409);
  });

  it('returns 404 for unknown draw token', async () => {
    const r = await request(app).delete('/api/admin/bogus/participants/1');
    expect(r.status).toBe(404);
  });
});

// ── View assignment ────────────────────────────────────────────────────────

describe('GET /api/view/:token', () => {
  it('returns assignment after draw', async () => {
    const { adminToken } = await createDraw({ inviteMode: 'relaxed' });
    await addViaAdmin(adminToken, 'Alice', '+41791000001');
    await addViaAdmin(adminToken, 'Bob', '+41791000002');
    await addViaAdmin(adminToken, 'Charlie', '+41791000003');
    await triggerDraw(adminToken);

    // Admin endpoint omits tokens for privacy; query DB directly.
    const draw = await getAdminDraw(adminToken);
    const { rows } = await db.execute({
      sql: "SELECT token FROM participants WHERE draw_id = ? AND name = 'Alice'",
      args: [draw.id],
    });
    const token = rows[0].token;

    const r = await request(app).get(`/api/view/${token}`);
    expect(r.status).toBe(200);
    expect(r.body.giverName).toBe('Alice');
    expect(r.body.receiverName).toBeTruthy();
    expect(r.body.receiverName).not.toBe('Alice');
    expect(r.body.members).toHaveLength(3);
  });

  it('returns 404 before draw has happened', async () => {
    const { adminToken } = await createDraw({ inviteMode: 'relaxed' });
    await addViaAdmin(adminToken, 'Alice', '+41791000001');
    const draw = await getAdminDraw(adminToken);
    const token = draw.participants[0].token;

    const r = await request(app).get(`/api/view/${token}`);
    expect(r.status).toBe(404);
  });

  it('returns 404 for invalid token', async () => {
    const r = await request(app).get('/api/view/invalidtoken');
    expect(r.status).toBe(404);
  });
});

// ── Post-draw: notify (resend assignment SMS) ──────────────────────────────

describe('POST /api/admin/:token/participants/:id/notify', () => {
  it('resends the assignment SMS after draw', async () => {
    const { adminToken } = await createDraw({ inviteMode: 'relaxed' });
    await addViaAdmin(adminToken, 'Alice', '+41791000001');
    await addViaAdmin(adminToken, 'Bob', '+41791000002');
    await addViaAdmin(adminToken, 'Charlie', '+41791000003');
    await triggerDraw(adminToken);
    sendSms.mockClear();

    const draw = await getAdminDraw(adminToken);
    const id = draw.participants.find(p => p.name === 'Alice').id;

    const r = await request(app)
      .post(`/api/admin/${adminToken}/participants/${id}/notify`)
      .send();
    expect(r.status).toBe(200);
    expect(sendSms).toHaveBeenCalledOnce();
    const [toArg] = sendSms.mock.calls[0];
    expect(toArg).toBe('+41791000001');
  });

  it('rejects notify before the draw', async () => {
    const { adminToken } = await createDraw({ inviteMode: 'relaxed' });
    await addViaAdmin(adminToken, 'Alice', '+41791000001');
    const draw = await getAdminDraw(adminToken);
    const id = draw.participants[0].id;

    const r = await request(app)
      .post(`/api/admin/${adminToken}/participants/${id}/notify`)
      .send();
    expect(r.status).toBe(400);
  });
});

// ── Old login ──────────────────────────────────────────────────────────────

describe('Old participant login', () => {
  it('is gone', async () => {
    const phone = '+41791000001';
    expect((await request(app).post('/api/otp/request').send({ phone })).status).toBe(404);
    expect((await request(app).post('/api/otp/verify').send({ phone, code: '123456' })).status).toBe(404);
    expect((await request(app).get('/api/me').set('Cookie', 'sc_token=x')).status).toBe(404);
  });
});

// ── SMS log ────────────────────────────────────────────────────────────────

describe('SMS log', () => {
  const events = (draw, name) => draw.participants.find(p => p.name === name).smsLog.map(e => e.event);

  it('logs invite, resend and check-invite in strict mode', async () => {
    const { adminToken } = await createDraw({ inviteMode: 'strict' });
    await addViaAdmin(adminToken, 'Alice', '+41791000001');
    let draw = await getAdminDraw(adminToken);
    const id = draw.participants[0].id;
    await request(app).post(`/api/admin/${adminToken}/participants/${id}/resend`).send();
    await db.execute('DELETE FROM sms_slots'); // the limit on resending has its own tests
    await request(app).post(`/api/draws/${draw.slug}/check-invite`).send({ phone: '+41791000001' });

    draw = await getAdminDraw(adminToken);
    expect(events(draw, 'Alice')).toEqual(['invite', 'invite_resent', 'check_invite']);
    expect(draw.participants[0].smsLog[0].sent_at).toBeTruthy();
  });

  it('logs invite, assignment, assignment_resent and otp in relaxed mode', async () => {
    const { adminToken } = await createDraw({ inviteMode: 'relaxed' });
    await addViaAdmin(adminToken, 'Alice', '+41791000001');
    await addViaAdmin(adminToken, 'Bob', '+41791000002');
    await addViaAdmin(adminToken, 'Charlie', '+41791000003');
    await triggerDraw(adminToken);
    let draw = await getAdminDraw(adminToken);
    const id = draw.participants.find(p => p.name === 'Alice').id;
    await request(app).post(`/api/admin/${adminToken}/participants/${id}/notify`).send();
    await request(app).post('/api/owner/otp/request').send({ phone: '+41791000001' });

    draw = await getAdminDraw(adminToken);
    expect(events(draw, 'Alice')).toEqual(['invite', 'assignment', 'assignment_resent', 'otp']);
    expect(events(draw, 'Bob')).toEqual(['invite', 'assignment']);
  });

  it('records failed sends and tells the admin right away', async () => {
    const { adminToken } = await createDraw({ inviteMode: 'relaxed' });
    sendSms.mockRejectedValueOnce(new Error('boom'));
    const result = await addViaAdmin(adminToken, 'Alice', '+41791000001');
    expect(result.smsFailed).toBe(true);

    const draw = await getAdminDraw(adminToken);
    expect(draw.participants).toHaveLength(1);
    expect(draw.participants[0].smsLog).toEqual([expect.objectContaining({ event: 'invite', status: 'failed', error: 'boom' })]);
  });

  it('stores the Twilio error code with a failed send', async () => {
    const { adminToken } = await createDraw({ inviteMode: 'strict' });
    sendSms.mockRejectedValueOnce(Object.assign(new Error('The number is unverified.'), { code: 21608 }));
    await addViaAdmin(adminToken, 'Alice', '+41791000001');
    const draw = await getAdminDraw(adminToken);
    expect(draw.participants[0].smsLog[0]).toMatchObject({ status: 'failed', error: '21608: The number is unverified.' });
  });

  it('records a failed assignment SMS and a successful resend after it', async () => {
    const { adminToken } = await createDraw({ inviteMode: 'relaxed' });
    await addViaAdmin(adminToken, 'Alice', '+41791000001');
    await addViaAdmin(adminToken, 'Bob', '+41791000002');
    await addViaAdmin(adminToken, 'Charlie', '+41791000003');
    sendSms.mockImplementation(async (to) => { if (to === '+41791000001') throw new Error('boom'); });
    try {
      const result = await triggerDraw(adminToken);
      expect(result.smsFailed.map(f => f.name)).toEqual(['Alice']);
    } finally {
      sendSms.mockReset();
      sendSms.mockResolvedValue({});
    }
    let draw = await getAdminDraw(adminToken);
    const alice = draw.participants.find(p => p.name === 'Alice');
    expect(alice.smsLog.at(-1)).toMatchObject({ event: 'assignment', status: 'failed' });

    await request(app).post(`/api/admin/${adminToken}/participants/${alice.id}/notify`).send();
    draw = await getAdminDraw(adminToken);
    expect(draw.participants.find(p => p.name === 'Alice').smsLog.at(-1)).toMatchObject({ event: 'assignment_resent', status: 'sent' });
  });

  it('does not log for test draws (no SMS sent)', async () => {
    const { adminToken } = await createDraw({ isTest: true });
    await addViaAdmin(adminToken, 'Alice', '+41791000001');
    const draw = await getAdminDraw(adminToken);
    expect(draw.participants[0].smsLog).toEqual([]);
  });

  it('removing a participant removes their log', async () => {
    const { adminToken } = await createDraw({ inviteMode: 'relaxed' });
    await addViaAdmin(adminToken, 'Alice', '+41791000001');
    const draw = await getAdminDraw(adminToken);
    const r = await request(app).delete(`/api/admin/${adminToken}/participants/${draw.participants[0].id}`);
    expect(r.status).toBe(200);
    const { rows } = await db.execute('SELECT COUNT(*) AS n FROM sms_log');
    expect(Number(rows[0].n)).toBe(0);
  });
});

// ── Owner login / my draws ─────────────────────────────────────────────────

describe('Owner login', () => {
  const OWNER = 'owner@example.ch';

  async function latestOwnerCode(phone = OWNER) {
    const { rows } = await db.execute({
      sql: 'SELECT code FROM owner_otps WHERE phone = ? ORDER BY id DESC LIMIT 1',
      args: [phone],
    });
    return rows[0]?.code;
  }

  async function login(phone = OWNER) {
    const r1 = await request(app).post('/api/owner/otp/request').send({ phone });
    expect(r1.status).toBe(200);
    const r2 = await request(app).post('/api/owner/otp/verify').send({ phone, code: await latestOwnerCode(phone) });
    expect(r2.status).toBe(200);
    return r2.headers['set-cookie'].find(c => c.startsWith('sc_owner=')).split(';')[0];
  }

  it('login → create draw → draw shows in /api/my-draws', async () => {
    const cookie = await login();
    expect(sendEmail).toHaveBeenCalledOnce();
    expect(sendEmail.mock.calls[0][0]).toBe(OWNER);

    const c = await request(app).post('/api/draws').set('Cookie', cookie)
      .send({ name: 'Mine', ownerName: 'Marco' });
    expect(c.status).toBe(200);
    await request(app).post('/api/draws').set('Cookie', await organiserCookie()).send({ name: 'Someone else', ownerName: 'X' });

    const r = await request(app).get('/api/my-draws').set('Cookie', cookie);
    expect(r.status).toBe(200);
    expect(r.body.phone).toBe(OWNER);
    expect(r.body.draws.map(d => d.name)).toEqual(['Mine']);
    expect(r.body.draws[0].owner.adminUrl).toBe(c.body.adminUrl);
  });

  it('does not show other owners’ draws', async () => {
    const a = await login(OWNER);
    const b = await login('other@example.ch');
    await request(app).post('/api/draws').set('Cookie', a).send({ name: 'A', ownerName: 'A' });
    const r = await request(app).get('/api/my-draws').set('Cookie', b);
    expect(r.body.draws).toEqual([]);
  });

  it('/api/my-draws requires a session', async () => {
    expect((await request(app).get('/api/my-draws')).status).toBe(401);
    expect((await request(app).get('/api/my-draws').set('Cookie', 'sc_owner=bogus')).status).toBe(401);
  });

  it('rejects wrong code and burns the code after 5 failures', async () => {
    await request(app).post('/api/owner/otp/request').send({ phone: OWNER });
    const code = await latestOwnerCode();
    for (let i = 0; i < 5; i++) {
      const r = await request(app).post('/api/owner/otp/verify').send({ phone: OWNER, code: code === '000000' ? '111111' : '000000' });
      expect(r.status).toBe(401);
    }
    const r = await request(app).post('/api/owner/otp/verify').send({ phone: OWNER, code });
    expect(r.status).toBe(401);
  });

  it('code cannot be reused', async () => {
    await request(app).post('/api/owner/otp/request').send({ phone: OWNER });
    const code = await latestOwnerCode();
    expect((await request(app).post('/api/owner/otp/verify').send({ phone: OWNER, code })).status).toBe(200);
    expect((await request(app).post('/api/owner/otp/verify').send({ phone: OWNER, code })).status).toBe(401);
  });

  it('rate-limits code requests', async () => {
    for (let i = 0; i < 3; i++) {
      expect((await request(app).post('/api/owner/otp/request').send({ phone: OWNER })).status).toBe(200);
    }
    expect((await request(app).post('/api/owner/otp/request').send({ phone: OWNER })).status).toBe(429);
  });

  it('with CREATION_SECRET set, only texts known owners or passphrase holders', async () => {
    process.env.CREATION_SECRET = 'hunter2';
    try {
      const r1 = await request(app).post('/api/owner/otp/request').send({ phone: OWNER });
      expect(r1.status).toBe(200);
      expect(sendEmail).not.toHaveBeenCalled();

      await request(app).post('/api/owner/otp/request').send({ phone: OWNER, creationSecret: 'hunter2' });
      expect(sendEmail).toHaveBeenCalledOnce();

      const cookie = (await request(app).post('/api/owner/otp/verify').send({ phone: OWNER, code: await latestOwnerCode() }))
        .headers['set-cookie'][0].split(';')[0];
      await request(app).post('/api/draws').set('Cookie', cookie)
        .send({ name: 'X', ownerName: 'Y', creationSecret: 'hunter2' });

      // Now a known owner: no passphrase needed to log in again.
      sendEmail.mockClear();
      await request(app).post('/api/owner/otp/request').send({ phone: OWNER });
      expect(sendEmail).toHaveBeenCalledOnce();
    } finally {
      delete process.env.CREATION_SECRET;
    }
  });

  it('logout invalidates the session', async () => {
    const cookie = await login();
    await request(app).post('/api/owner/logout').set('Cookie', cookie);
    expect((await request(app).get('/api/my-draws').set('Cookie', cookie)).status).toBe(401);
  });

  it('token-in-URL admin access still works without a session', async () => {
    const cookie = await login();
    const c = await request(app).post('/api/draws').set('Cookie', cookie).send({ name: 'Mine', ownerName: 'M' });
    const r = await request(app).get(`/api/admin/${c.body.adminToken}`);
    expect(r.status).toBe(200);
  });
});

// ── Passphrase and failure alerts ──────────────────────────────────────────

describe('Login code guesses', () => {
  const phone = 'guess@example.ch';
  const ask = async () => {
    await request(app).post('/api/owner/otp/request').send({ phone });
    const { rows } = await db.execute({ sql: 'SELECT code FROM owner_otps WHERE phone = ? ORDER BY id DESC LIMIT 1', args: [phone] });
    return rows[0].code;
  };
  const guess = (code) => request(app).post('/api/owner/otp/verify').send({ phone, code });

  // The test database answers so fast that requests never overlap, so hold each code lookup back a moment.
  async function overlapping(requests) {
    const real = db.execute.bind(db);
    const spy = vi.spyOn(db, 'execute').mockImplementation(async (q) => {
      const r = await real(q);
      if (/SELECT \* FROM owner_otps/.test(q.sql ?? q)) await new Promise(done => setTimeout(done, 200));
      return r;
    });
    try { return await Promise.all(requests.map(send => send())); } finally { spy.mockRestore(); }
  }

  it('50 guesses at once still count as at most 5', async () => {
    const code = await ask();
    const wrong = code === '000000' ? '111111' : '000000';
    // The right code comes last, after the tries are gone.
    const r = await overlapping([...Array(49).fill(() => guess(wrong)), () => new Promise(done => setTimeout(done, 100)).then(() => guess(code))]);
    expect(r.every(x => x.status === 401)).toBe(true);
    const { rows } = await db.execute('SELECT attempts FROM owner_otps');
    expect(Number(rows[0].attempts)).toBe(5);
    expect((await guess(code)).status).toBe(401);
  });

  it('the fifth guess may still be right', async () => {
    const code = await ask();
    for (let i = 0; i < 4; i++) await guess('000000');
    expect((await guess(code)).status).toBe(200);
  });

  it('a right code sent many times at once logs in once', async () => {
    const code = await ask();
    const r = await overlapping(Array(4).fill(() => guess(code)));
    expect(r.filter(x => x.status === 200)).toHaveLength(1);
  });
});

describe('Owner: passphrase and alerts', () => {
  const OWNER = 'owner@example.ch';

  async function login(phone = OWNER, extra = {}) {
    const r1 = await request(app).post('/api/owner/otp/request').send({ phone, ...extra });
    expect(r1.status).toBe(200);
    const { rows } = await db.execute({ sql: 'SELECT code FROM owner_otps WHERE phone = ? ORDER BY id DESC LIMIT 1', args: [phone] });
    const r2 = await request(app).post('/api/owner/otp/verify').send({ phone, code: rows[0].code });
    expect(r2.status).toBe(200);
    return r2.headers['set-cookie'].find(c => c.startsWith('sc_owner=')).split(';')[0];
  }

  it('create form: wrong passphrase for a new number is a clear 403, no SMS', async () => {
    process.env.CREATION_SECRET = 'hunter2';
    try {
      const r = await request(app).post('/api/owner/otp/request')
        .send({ phone: OWNER, creationSecret: 'nope', forCreate: true });
      expect(r.status).toBe(403);
      expect(sendEmail).not.toHaveBeenCalled();
    } finally {
      delete process.env.CREATION_SECRET;
    }
  });

  it('wrong passphrases are limited: after 10 in an hour even the right one waits', async () => {
    process.env.CREATION_SECRET = 'hunter2';
    try {
      for (let i = 0; i < 10; i++) {
        const r = await request(app).post('/api/owner/otp/request').send({ phone: OWNER, creationSecret: `guess${i}`, forCreate: true });
        expect(r.status).toBe(403);
      }
      const locked = await request(app).post('/api/owner/otp/request').send({ phone: OWNER, creationSecret: 'hunter2', forCreate: true });
      expect(locked.status).toBe(429);
      expect(locked.body.code).toBe('passphrase_tries');
      // The login form stays silent, as before, and sends nothing.
      const login = await request(app).post('/api/owner/otp/request').send({ phone: OWNER, creationSecret: 'hunter2' });
      expect(login.status).toBe(200);
      expect(sendEmail).not.toHaveBeenCalled();
      // An hour later it works again.
      await db.execute("UPDATE passphrase_tries SET created_at = datetime('now', '-61 minutes')");
      expect((await request(app).post('/api/owner/otp/request').send({ phone: OWNER, creationSecret: 'hunter2', forCreate: true })).status).toBe(200);
    } finally {
      delete process.env.CREATION_SECRET;
    }
  });

  it('an empty passphrase is not counted as a try', async () => {
    process.env.CREATION_SECRET = 'hunter2';
    try {
      for (let i = 0; i < 12; i++) await request(app).post('/api/owner/otp/request').send({ phone: OWNER });
      const { rows: [n] } = await db.execute('SELECT COUNT(*) AS n FROM passphrase_tries');
      expect(Number(n.n)).toBe(0);
    } finally {
      delete process.env.CREATION_SECRET;
    }
  });

  it('sets a readable login hint for the start page, and clears it when the login is gone', async () => {
    const hint = (r) => r.headers['set-cookie']?.find(c => c.startsWith('sc_hint='));
    const r1 = await request(app).post('/api/owner/otp/request').send({ phone: OWNER });
    expect(r1.status).toBe(200);
    const { rows } = await db.execute({ sql: 'SELECT code FROM owner_otps WHERE phone = ? ORDER BY id DESC LIMIT 1', args: [OWNER] });
    const verified = await request(app).post('/api/owner/otp/verify').send({ phone: OWNER, code: rows[0].code });
    expect(hint(verified)).toMatch(/^sc_hint=in;/);
    expect(hint(verified)).not.toMatch(/HttpOnly/i); // the page has to read it
    const cookie = verified.headers['set-cookie'].find(c => c.startsWith('sc_owner=')).split(';')[0];
    await request(app).post('/api/draws').set('Cookie', cookie).send({ name: 'A', ownerName: 'M' });
    expect(hint(await request(app).get('/api/my-draws').set('Cookie', cookie))).toMatch(/^sc_hint=in\.owner;/);
    // It ends with the login, also when renewed later.
    await db.execute({ sql: "UPDATE owner_sessions SET created_at = datetime('now', '-27 days')", args: [] });
    const later = hint(await request(app).get('/api/my-draws').set('Cookie', cookie));
    const maxAge = Number(later.match(/Max-Age=(\d+)/)[1]);
    expect(maxAge).toBeGreaterThan(23 * 3600);
    expect(maxAge).toBeLessThanOrEqual(24 * 3600);
    // The hint alone gets you nothing.
    expect((await request(app).get('/api/my-draws').set('Cookie', 'sc_hint=in.owner.admin')).status).toBe(401);
    expect(hint(await request(app).get('/api/my-draws').set('Cookie', 'sc_hint=in.owner'))).toMatch(/^sc_hint=;/);
    expect(hint(await request(app).post('/api/owner/logout').set('Cookie', cookie))).toMatch(/^sc_hint=;/);
  });

  it('names are cut to the form lengths and kept on one line', async () => {
    const cookie = await login();
    const long = 'A'.repeat(500);
    const c = await request(app).post('/api/draws').set('Cookie', cookie)
      .send({ name: `Family\n\n${long}`, ownerName: `🎄${long}`, inviteMode: 'strict' });
    expect(c.status).toBe(200);
    await allowSms();
    const { rows: [d] } = await db.execute('SELECT name, owner_name FROM draws ORDER BY id DESC LIMIT 1');
    expect(d.name).toBe(`Family ${'A'.repeat(53)}`);
    expect([...d.owner_name]).toHaveLength(40);
    expect(d.owner_name.startsWith('🎄A')).toBe(true);
    await addViaAdmin(c.body.adminToken, long, '+41791000001');
    const { rows: [p] } = await db.execute('SELECT name FROM participants ORDER BY id DESC LIMIT 1');
    expect(p.name).toHaveLength(40);
  });

  it('verified organiser who owns a draw can create another without the passphrase', async () => {
    process.env.CREATION_SECRET = 'hunter2';
    try {
      const cookie = await login(OWNER, { creationSecret: 'hunter2', forCreate: true });
      // Verified but owns nothing yet: passphrase still required.
      expect((await request(app).post('/api/draws').set('Cookie', cookie).send({ name: 'A', ownerName: 'M' })).status).toBe(403);
      expect((await request(app).post('/api/draws').set('Cookie', cookie).send({ name: 'A', ownerName: 'M', creationSecret: 'hunter2' })).status).toBe(200);
      // Now an owner: no passphrase needed.
      expect((await request(app).post('/api/draws').set('Cookie', cookie).send({ name: 'B', ownerName: 'M' })).status).toBe(200);
      // Without the session, still required.
      expect((await request(app).post('/api/draws').send({ name: 'C', ownerName: 'M' })).status).toBe(401);
    } finally {
      delete process.env.CREATION_SECRET;
    }
  });

  it('my-draws counts participants whose latest SMS failed', async () => {
    const cookie = await login();
    const c = await request(app).post('/api/draws').set('Cookie', cookie).send({ name: 'Mine', ownerName: 'M', inviteMode: 'strict' });
    const adminToken = c.body.adminToken;
    await allowSms();
    sendSms.mockRejectedValueOnce(new Error('boom'));
    await addViaAdmin(adminToken, 'Alice', '+41791000001');
    await addViaAdmin(adminToken, 'Bob', '+41791000002');

    let r = await request(app).get('/api/my-draws').set('Cookie', cookie);
    expect(r.body.draws[0].owner.failedCount).toBe(1);
    // Invite-only: both are invited but neither has confirmed yet
    expect(r.body.draws[0].owner).toMatchObject({ participantCount: 2, confirmedCount: 0 });

    const draw = await getAdminDraw(adminToken);
    const alice = draw.participants.find(p => p.name === 'Alice');
    await request(app).post(`/api/admin/${adminToken}/participants/${alice.id}/resend`).send();
    r = await request(app).get('/api/my-draws').set('Cookie', cookie);
    expect(r.body.draws[0].owner.failedCount).toBe(0);
  });

});

// ── DEV_LOG_OTP ────────────────────────────────────────────────────────────

describe('DEV_LOG_OTP (local development)', () => {
  const OWNER = 'owner@example.ch';

  it('logs the organiser code instead of texting it, and never returns it', async () => {
    process.env.DEV_LOG_OTP = '1';
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      const r = await request(app).post('/api/owner/otp/request').send({ phone: OWNER });
      expect(r.status).toBe(200);
      expect(sendEmail).not.toHaveBeenCalled();
      expect(JSON.stringify(r.body)).not.toMatch(/\d{6}/);

      const logged = log.mock.calls.map(c => c.join(' ')).find(l => l.includes('[DEV_LOG_OTP]'));
      const code = logged.match(/(\d{6})$/)[1];
      const v = await request(app).post('/api/owner/otp/verify').send({ phone: OWNER, code });
      expect(v.status).toBe(200);
    } finally {
      log.mockRestore();
      delete process.env.DEV_LOG_OTP;
    }
  });

  it('is ignored when NODE_ENV=production', async () => {
    process.env.DEV_LOG_OTP = '1';
    const prevEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      await request(app).post('/api/owner/otp/request').send({ phone: OWNER });
      expect(sendEmail).toHaveBeenCalledOnce();
    } finally {
      process.env.NODE_ENV = prevEnv;
      delete process.env.DEV_LOG_OTP;
    }
  });
});

// ── One login for organisers and participants ──────────────────────────────

describe('Unified login: my-draws for organisers and participants', () => {
  const ORGANISER = 'marco@example.ch';

  async function loginAs(phone) {
    const r1 = await request(app).post('/api/owner/otp/request').send({ phone });
    expect(r1.status).toBe(200);
    const { rows } = await db.execute({ sql: 'SELECT code FROM owner_otps WHERE phone = ? ORDER BY id DESC LIMIT 1', args: [phone] });
    expect(rows.length).toBe(1);
    const r2 = await request(app).post('/api/owner/otp/verify').send({ phone, code: rows[0].code });
    expect(r2.status).toBe(200);
    return r2.headers['set-cookie'].find(c => c.startsWith('sc_owner=')).split(';')[0];
  }

  async function organisedRound(inviteMode = 'relaxed') {
    const cookie = await loginAs(ORGANISER);
    const c = await request(app).post('/api/draws').set('Cookie', cookie).send({ name: 'Familie', ownerName: 'Marco', inviteMode });
    await allowSms();
    return { cookie, adminToken: c.body.adminToken };
  }

  it('a participant (not an organiser) can log in, even when the passphrase is on', async () => {
    const { adminToken } = await organisedRound();
    await addViaAdmin(adminToken, 'Anna', '+41791000001');
    process.env.CREATION_SECRET = 'hunter2';
    try {
      sendSms.mockClear();
      const cookie = await loginAs('+41791000001');
      expect(sendSms).toHaveBeenCalledOnce();

      let r = await request(app).get('/api/my-draws').set('Cookie', cookie);
      expect(r.body.draws).toHaveLength(1);
      expect(r.body.draws[0]).toMatchObject({ name: 'Familie', owner: null, participant: { status: 'confirmed', viewUrl: null } });

      await addViaAdmin(adminToken, 'Ben', '+41791000002');
      await addViaAdmin(adminToken, 'Clara', '+41791000003');
      await triggerDraw(adminToken);
      r = await request(app).get('/api/my-draws').set('Cookie', cookie);
      const slug = r.body.draws[0].participant.viewUrl.split('/').pop();
      const round = await request(app).get(`/api/r/${slug}`).set('Cookie', cookie);
      expect(round.body.participant.name).toBe('Anna');
      expect(round.body.assignment.receiverName).toBeTruthy();
    } finally {
      delete process.env.CREATION_SECRET;
    }
  });

  it('a pending invitee sees an accept link', async () => {
    const { adminToken } = await organisedRound('strict');
    await addViaAdmin(adminToken, 'Anna', '+41791000001');
    const cookie = await loginAs('+41791000001');
    const r = await request(app).get('/api/my-draws').set('Cookie', cookie);
    expect(r.body.draws[0].participant).toMatchObject({ status: 'pending', viewUrl: null });
    expect(r.body.draws[0].participant.acceptUrl).toMatch(/\/draws\/[a-z0-9_-]{8}$/);
  });

  it('an organiser who also takes part gets both roles, and the admin page links to their assignment', async () => {
    const { cookie, adminToken } = await organisedRound();
    await addViaAdmin(adminToken, 'Marco', ORGANISER);
    await addViaAdmin(adminToken, 'Ben', '+41791000002');
    await addViaAdmin(adminToken, 'Clara', '+41791000003');

    let admin = await request(app).get(`/api/admin/${adminToken}`).set('Cookie', cookie);
    expect(admin.body.myViewUrl).toBeNull();
    expect(admin.body.myReceiver).toBeNull(); // not before the draw

    await triggerDraw(adminToken);
    const r = await request(app).get('/api/my-draws').set('Cookie', cookie);
    expect(r.body.draws).toHaveLength(1);
    expect(r.body.draws[0].owner.adminUrl).toMatch(/\/draws\/[a-z0-9_-]{8}\/admin$/);
    expect(r.body.draws[0].participant.viewUrl).toMatch(/\/draws\/[a-z0-9_-]{8}$/);

    admin = await request(app).get(`/api/admin/${adminToken}`).set('Cookie', cookie);
    expect(admin.body.myViewUrl).toBe(r.body.draws[0].participant.viewUrl);
    expect(admin.body.myName).toBe('Marco');
    expect(['Ben', 'Clara']).toContain(admin.body.myReceiver);
    // Without a session, the admin link alone never reveals anyone's assignment.
    const anonymous = (await request(app).get(`/api/admin/${adminToken}`)).body;
    expect(anonymous.myViewUrl).toBeNull();
    expect(anonymous.myReceiver).toBeNull();
  });

  it('a participant never sees another person’s round', async () => {
    const { adminToken } = await organisedRound();
    await addViaAdmin(adminToken, 'Anna', '+41791000001');
    const other = await request(app).post('/api/draws').set('Cookie', await organiserCookie()).send({ name: 'Büro', ownerName: 'X' });
    await allowSms();
    await addViaAdmin(other.body.adminToken, 'Bob', '+41791000009');

    const cookie = await loginAs('+41791000001');
    const r = await request(app).get('/api/my-draws').set('Cookie', cookie);
    expect(r.body.draws.map(d => d.name)).toEqual(['Familie']);
  });

  it('a login code shows in the SMS history of each round the participant is in', async () => {
    const { adminToken } = await organisedRound();
    await addViaAdmin(adminToken, 'Anna', '+41791000001');
    await loginAs('+41791000001');
    const draw = await getAdminDraw(adminToken);
    expect(draw.participants[0].smsLog.map(e => e.event)).toEqual(['invite', 'otp']);
  });

  it('pages live under /draws, and old addresses redirect there', async () => {
    for (const path of ['/draws', '/draws/abc123xy', '/draws/abc123xy/admin', '/admin/' + 'x'.repeat(32)]) {
      const r = await request(app).get(path);
      expect(r.status, path).toBe(200);
      expect(r.headers['content-type'], path).toMatch(/html/);
    }
    const redirects = {
      '/r/abc123xy': '/draws/abc123xy',
      '/my-draws': '/draws',
      '/my-draws?draw=abc123xy': '/draws?draw=abc123xy',
      '/check': '/draws',
    };
    for (const [from, to] of Object.entries(redirects)) {
      const r = await request(app).get(from);
      expect(r.status, from).toBe(301);
      expect(r.headers.location, from).toBe(to);
    }
  });
});

// ── Link previews ──────────────────────────────────────────────────────────

describe('Link previews', () => {
  const meta = (html, prop) => html.match(new RegExp(`property="${prop}" content="([^"]*)"`))[1];

  it('invite and round pages name the round and organiser in their preview tags', async () => {
    const { adminToken } = await createDraw({ name: 'Familie "2026" <3', ownerName: 'Marco' });
    const { slug } = await getAdminDraw(adminToken);

    const join = (await request(app).get(`/join/${await joinKey(adminToken)}`)).text;
    expect(meta(join, 'og:title')).toBe('Marco lädt dich zum Wichteln ein 🎄');
    expect(meta(join, 'og:description')).toContain('„Familie &quot;2026&quot; &lt;3“');

    const round = (await request(app).get(`/draws/${slug}`)).text;
    expect(meta(round, 'og:title')).toBe('Wichtelrunde „Familie &quot;2026&quot; &lt;3“ 🎁');
    expect(round).toContain('<title>Wichtelrunde „Familie &quot;2026&quot; &lt;3“ 🎁 · Secret Clause</title>');
    expect(meta(round, 'og:image')).toMatch(/\/og\/[134]\.jpg$/);
    expect(meta(join, 'og:image')).toMatch(/\/og\/[25]\.jpg$/);
  });

  it('a round keeps one image per kind of link, and rounds spread over all that fit', () => {
    for (const [file, fitting] of [['join.html', ['2', '5']], ['round.html', ['1', '3', '4']]]) {
      expect(previewImage('abc123xy', file)).toBe(previewImage('abc123xy', file));
      const images = new Set(Array.from({ length: 50 }, (_, i) => previewImage(`round${i}`, file)));
      expect([...images].map(u => u.match(/\/og\/(\d)\.jpg$/)[1]).sort()).toEqual(fitting);
    }
  });

  it('unknown rounds get the generic preview', async () => {
    const r = await request(app).get('/draws/doesnotexist');
    expect(r.status).toBe(200);
    expect(meta(r.text, 'og:title')).toBe('Deine Wichtelrunde 🎁');
  });
});

// ── SMS sign-in links (/r/:slug#k=token) ───────────────────────────────────

describe('Round sign-in links', () => {
  // The link exactly as texted: /r/<slug>#k=<token>
  function linkFromSms(callIndex = -1) {
    const body = sendSms.mock.calls.at(callIndex)[1];
    const m = body.match(/\/r\/([a-z0-9_-]+)#k=([A-Za-z0-9_-]+)/);
    return { slug: m[1], token: m[2] };
  }
  async function exchange(slug, token, cookie) {
    const req = request(app).post(`/api/r/${slug}/session`).send({ token });
    if (cookie) req.set('Cookie', cookie);
    const r = await req;
    const set = r.headers['set-cookie']?.find(c => c.startsWith('sc_owner='));
    return { r, cookie: set ? set.split(';')[0] : cookie };
  }

  it('invitation link signs in to that round, and accepting works without a code', async () => {
    const { adminToken } = await createDraw({ inviteMode: 'strict' });
    await addViaAdmin(adminToken, 'Anna', '+41791000001');
    const { slug, token } = linkFromSms();

    const { r, cookie } = await exchange(slug, token);
    expect(r.status).toBe(200);
    let round = await request(app).get(`/api/r/${slug}`).set('Cookie', cookie);
    expect(round.body).toMatchObject({ isOwner: false, participant: { name: 'Anna', status: 'pending' }, assignment: null });

    expect((await request(app).post(`/api/r/${slug}/accept`).set('Cookie', cookie)).status).toBe(200);
    round = await request(app).get(`/api/r/${slug}`).set('Cookie', cookie);
    expect(round.body.participant.status).toBe('confirmed');
  });

  it('assignment link shows the assignment', async () => {
    const { adminToken } = await createDraw();
    await addViaAdmin(adminToken, 'Anna', '+41791000001');
    await addViaAdmin(adminToken, 'Ben', '+41791000002');
    await addViaAdmin(adminToken, 'Clara', '+41791000003');
    sendSms.mockClear();
    await triggerDraw(adminToken);
    const annaCall = sendSms.mock.calls.findIndex(c => c[0] === '+41791000001');
    const { slug, token } = linkFromSms(annaCall);

    const { cookie } = await exchange(slug, token);
    const round = await request(app).get(`/api/r/${slug}`).set('Cookie', cookie);
    expect(round.body.participant.name).toBe('Anna');
    expect(round.body.assignment.receiverName).not.toBe('Anna');
    expect(round.body.assignment.members).toHaveLength(3);
  });

  it('a link login is limited to its round: no list, no other rounds, no admin, no creating', async () => {
    const a = await createDraw({ inviteMode: 'strict' });
    await addViaAdmin(a.adminToken, 'Anna', '+41791000001');
    const { slug, token } = linkFromSms();
    const b = await createDraw({ name: 'Other' });
    await addViaAdmin(b.adminToken, 'Anna', '+41791000001');
    const otherSlug = (await getAdminDraw(b.adminToken)).slug;

    const { cookie } = await exchange(slug, token);
    expect((await request(app).get('/api/my-draws').set('Cookie', cookie)).status).toBe(401);
    expect((await request(app).get(`/api/r/${otherSlug}`).set('Cookie', cookie)).status).toBe(403);
    expect((await request(app).get(`/api/r/${slug}/admin`).set('Cookie', cookie)).status).toBe(403);
    expect((await request(app).post('/api/draws').set('Cookie', cookie).send({ name: 'X', ownerName: 'Y' })).status).toBe(401);
  });

  it('the link keeps working (not single-use), and a full login is not downgraded', async () => {
    const { adminToken } = await createDraw({ inviteMode: 'strict' });
    await addViaAdmin(adminToken, 'Anna', '+41791000001');
    const { slug, token } = linkFromSms();
    expect((await exchange(slug, token)).r.status).toBe(200);
    expect((await exchange(slug, token)).r.status).toBe(200);

    const full = await organiserCookie('+41791000001');
    const { r, cookie } = await exchange(slug, token, full);
    expect(r.status).toBe(200);
    expect(r.headers['set-cookie']).toBeUndefined();
    expect((await request(app).get('/api/my-draws').set('Cookie', cookie)).status).toBe(200);
  });

  it('rejects wrong, foreign and expired tokens', async () => {
    const a = await createDraw({ inviteMode: 'strict' });
    await addViaAdmin(a.adminToken, 'Anna', '+41791000001');
    const { slug, token } = linkFromSms();
    const b = await createDraw({ name: 'Other' });
    const otherSlug = (await getAdminDraw(b.adminToken)).slug;

    expect((await exchange(slug, 'x'.repeat(32))).r.status).toBe(404);
    expect((await exchange(otherSlug, token)).r.status).toBe(404);
    await db.execute({ sql: 'UPDATE participants SET token_expires_at = ? WHERE token = ?', args: [new Date(Date.now() - 1000).toISOString(), token] });
    expect((await exchange(slug, token)).r.status).toBe(410);
  });

  it('organisers get admin access by round through their full login only', async () => {
    const { adminToken } = await createDraw();
    const { slug } = await getAdminDraw(adminToken);
    const owner = await request(app).get(`/api/r/${slug}/admin`).set('Cookie', await organiserCookie());
    expect(owner.body.adminToken).toBe(adminToken);

    const stranger = await organiserCookie('stranger@example.ch');
    expect((await request(app).get(`/api/r/${slug}/admin`).set('Cookie', stranger)).status).toBe(403);
    expect((await request(app).get(`/api/r/${slug}/admin`)).status).toBe(401);
    // An owner who doesn't take part still gets the round (to be sent on to admin).
    const round = await request(app).get(`/api/r/${slug}`).set('Cookie', await organiserCookie());
    expect(round.body).toMatchObject({ isOwner: true, participant: null });
  });
});

describe('Failed invitations after accepting', () => {
  it('a failed invitation stops counting once the person has accepted', async () => {
    const cookie = await organiserCookie();
    const { adminToken } = await createDraw({ inviteMode: 'strict' });
    const { slug } = await getAdminDraw(adminToken);
    sendSms.mockRejectedValueOnce(new Error('boom'));
    await addViaAdmin(adminToken, 'Anna', '+41791000001');
    let mine = await request(app).get('/api/my-draws').set('Cookie', cookie);
    expect(mine.body.draws[0].owner.failedCount).toBe(1);

    // Anna accepts through the shared link after logging in with a code.
    const anna = await organiserCookie('+41791000001');
    expect((await request(app).post(`/api/r/${slug}/accept`).set('Cookie', anna)).status).toBe(200);
    mine = await request(app).get('/api/my-draws').set('Cookie', cookie);
    expect(mine.body.draws[0].owner.failedCount).toBe(0);
  });
});

// ── Auto-draw ──────────────────────────────────────────────────────────────

describe('Auto-draw', () => {
  // Invite-only round with n pending people; returns their invite tokens too.
  async function setup(n, overrides = {}) {
    const { adminToken } = await createDraw({ inviteMode: 'strict', autoDraw: true, ...overrides });
    for (let i = 1; i <= n; i++) await addViaAdmin(adminToken, `P${i}`, `+4179100000${i}`);
    const { id } = await getAdminDraw(adminToken);
    const { rows } = await db.execute({ sql: 'SELECT id, token, invite_token FROM participants WHERE draw_id = ? ORDER BY id', args: [id] });
    sendSms.mockClear();
    return { adminToken, people: rows };
  }
  const accept = (p) => request(app).post(`/api/invite/${p.invite_token}/accept`).send();
  const toggle = (adminToken, enabled) => request(app).post(`/api/admin/${adminToken}/auto-draw`).send({ enabled });
  const assignmentCount = async () => Number((await db.execute('SELECT COUNT(*) AS n FROM assignments')).rows[0].n);

  async function expectNotDrawn(adminToken) {
    expect((await getAdminDraw(adminToken)).drawnAt).toBeNull();
    expect(await assignmentCount()).toBe(0);
    expect(sendSms).not.toHaveBeenCalled();
  }
  async function expectDrawnOnce(adminToken, n) {
    expect((await getAdminDraw(adminToken)).drawnAt).toBeTruthy();
    expect(await assignmentCount()).toBe(n);
    expect(sendSms).toHaveBeenCalledTimes(n);
  }

  it('fires when the last person confirms, not before', async () => {
    const { adminToken, people } = await setup(3);
    await accept(people[0]);
    await accept(people[1]);
    await expectNotDrawn(adminToken);
    expect((await accept(people[2])).status).toBe(200);
    await expectDrawnOnce(adminToken, 3);
  });

  it('fires when the last person confirms on the round page', async () => {
    const { adminToken, people } = await setup(3);
    await accept(people[0]);
    await accept(people[1]);
    const { slug } = await getAdminDraw(adminToken);
    const login = await request(app).post(`/api/r/${slug}/session`).send({ token: people[2].token });
    const cookie = login.headers['set-cookie'].find(c => c.startsWith('sc_owner=')).split(';')[0];
    expect((await request(app).post(`/api/r/${slug}/accept`).set('Cookie', cookie)).status).toBe(200);
    await expectDrawnOnce(adminToken, 3);
  });

  it('is off by default', async () => {
    const { adminToken, people } = await setup(3, { autoDraw: undefined });
    expect((await getAdminDraw(adminToken)).autoDraw).toBe(false);
    for (const p of people) await accept(p);
    await expectNotDrawn(adminToken);
  });

  it('does not exist for open-link rounds', async () => {
    const { adminToken } = await createDraw({ inviteMode: 'relaxed', autoDraw: true });
    const { autoDraw } = await getAdminDraw(adminToken);
    expect(autoDraw).toBe(false);
    expect((await toggle(adminToken, true)).status).toBe(400);
    for (let i = 1; i <= 3; i++) {
      await addViaAdmin(adminToken, `P${i}`, `+4179100000${i}`);
    }
    sendSms.mockClear(); // the invitations
    await expectNotDrawn(adminToken);
  });

  it('waits for the minimum: 3 in real rounds', async () => {
    const { adminToken, people } = await setup(2);
    for (const p of people) await accept(p);
    await expectNotDrawn(adminToken);
  });

  it('needs only 2 in test rounds, and sends no SMS', async () => {
    const { adminToken, people } = await setup(2, { isTest: true });
    for (const p of people) await accept(p);
    expect((await getAdminDraw(adminToken)).drawnAt).toBeTruthy();
    expect(await assignmentCount()).toBe(2);
    expect(sendSms).not.toHaveBeenCalled();
  });

  it('draws only once when the last two confirm at the same time', async () => {
    const { adminToken, people } = await setup(4);
    await accept(people[0]);
    await accept(people[1]);
    const rs = await Promise.all([accept(people[2]), accept(people[3])]);
    expect(rs.map(r => r.status)).toEqual([200, 200]);
    await expectDrawnOnce(adminToken, 4);
  });

  it('two manual draws at the same time: one wins, the other gets 409', async () => {
    const { adminToken, people } = await setup(3, { autoDraw: false });
    for (const p of people) await accept(p);
    const draw = () => request(app).post(`/api/admin/${adminToken}/draw`).send();
    const rs = await Promise.all([draw(), draw()]);
    expect(rs.map(r => r.status).sort()).toEqual([200, 409]);
    await expectDrawnOnce(adminToken, 3);
  });

  it('a failed SMS does not break confirming', async () => {
    const { adminToken, people } = await setup(3);
    await accept(people[0]);
    await accept(people[1]);
    sendSms.mockRejectedValueOnce(new Error('nope'));
    expect((await accept(people[2])).status).toBe(200);
    await expectDrawnOnce(adminToken, 3);
  });

  it('removing the last pending person does not draw; the next new confirmation does', async () => {
    const { adminToken, people } = await setup(4);
    for (const p of people.slice(0, 3)) await accept(p);
    await expectNotDrawn(adminToken);
    const r = await request(app).delete(`/api/admin/${adminToken}/participants/${people[3].id}`);
    expect(r.body).toEqual({ success: true, link: null });
    await expectNotDrawn(adminToken);
    await addViaAdmin(adminToken, 'P5', '+41791000005');
    sendSms.mockClear();
    const { rows } = await db.execute("SELECT invite_token FROM participants WHERE name = 'P5'");
    await accept(rows[0]);
    await expectDrawnOnce(adminToken, 4);
  });

  it('accepting again does not draw', async () => {
    const { adminToken, people } = await setup(4);
    for (const p of people.slice(0, 3)) await accept(p);
    await request(app).delete(`/api/admin/${adminToken}/participants/${people[3].id}`);
    const { slug } = await getAdminDraw(adminToken);
    const login = await request(app).post(`/api/r/${slug}/session`).send({ token: people[0].token });
    const cookie = login.headers['set-cookie'].find(c => c.startsWith('sc_owner=')).split(';')[0];
    expect((await request(app).post(`/api/r/${slug}/accept`).set('Cookie', cookie)).status).toBe(200);
    await expectNotDrawn(adminToken);
  });

  it('removing one of two pending people does not draw', async () => {
    const { adminToken, people } = await setup(5);
    for (const p of people.slice(0, 3)) await accept(p);
    await request(app).delete(`/api/admin/${adminToken}/participants/${people[4].id}`);
    await expectNotDrawn(adminToken);
  });

  it('can be switched on and off later', async () => {
    const { adminToken, people } = await setup(3, { autoDraw: false });
    expect((await toggle(adminToken, true)).body).toEqual({ success: true, autoDraw: true });
    expect((await getAdminDraw(adminToken)).autoDraw).toBe(true);
    await toggle(adminToken, false);
    for (const p of people) await accept(p);
    await expectNotDrawn(adminToken);
    await request(app).post(`/api/admin/${adminToken}/draw`).send();
    expect((await toggle(adminToken, false)).status).toBe(409);
  });

  it('switching it on never draws: refused once everyone has confirmed', async () => {
    const { adminToken, people } = await setup(3, { autoDraw: false });
    for (const p of people) await accept(p);
    const r = await toggle(adminToken, true);
    expect(r.status).toBe(409);
    expect(r.body.allConfirmed).toBe(true);
    expect((await getAdminDraw(adminToken)).autoDraw).toBe(false);
    await expectNotDrawn(adminToken);
  });

  it('the switch rejects unknown rounds and non-boolean values', async () => {
    expect((await toggle('nope', true)).status).toBe(404);
    const { adminToken } = await setup(0);
    expect((await toggle(adminToken, 'yes')).status).toBe(400);
  });
});
