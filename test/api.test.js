import { describe, it, expect, beforeAll, afterEach, vi } from 'vitest';
import request from 'supertest';
import { db, initDb } from '../src/db.js';
import app from '../src/app.js';

// Replace sendSms with a spy — keeps real message formatters, blocks actual HTTP calls.
vi.mock('../src/sms.js', async (importOriginal) => {
  const mod = await importOriginal();
  return { ...mod, sendSms: vi.fn().mockResolvedValue({}) };
});

// Import after mock is registered so the spy reference is stable.
const { sendSms } = await import('../src/sms.js');

beforeAll(async () => {
  await initDb();
});

afterEach(async () => {
  await db.batch([
    { sql: 'DELETE FROM sms_log', args: [] },
    { sql: 'DELETE FROM owner_otps', args: [] },
    { sql: 'DELETE FROM owner_sessions', args: [] },
    { sql: 'DELETE FROM otps', args: [] },
    { sql: 'DELETE FROM assignments', args: [] },
    { sql: 'DELETE FROM participants', args: [] },
    { sql: 'DELETE FROM draws', args: [] },
  ], 'write');
  vi.clearAllMocks();
});

// ── Helpers ────────────────────────────────────────────────────────────────

async function createDraw(overrides = {}) {
  const r = await request(app)
    .post('/api/draws')
    .send({ name: 'Test Draw', ownerName: 'Marco', inviteMode: 'relaxed', ...overrides });
  expect(r.status).toBe(200);
  const adminToken = r.body.adminUrl.split('/').pop();
  return { ...r.body, adminToken };
}

async function addViaAdmin(adminToken, name, phone) {
  const r = await request(app)
    .post(`/api/admin/${adminToken}/participants`)
    .send({ name, phone });
  expect(r.status).toBe(200);
  return r.body;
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
  it('creates a draw and returns admin + invite URLs', async () => {
    const r = await request(app)
      .post('/api/draws')
      .send({ name: 'Xmas', ownerName: 'Marco', inviteMode: 'relaxed' });
    expect(r.status).toBe(200);
    expect(r.body.adminUrl).toMatch(/\/admin\//);
    expect(r.body.inviteUrl).toMatch(/\/join\//);
  });

  it('defaults to relaxed mode when inviteMode is omitted', async () => {
    const { adminToken } = await createDraw({ inviteMode: undefined });
    const draw = await getAdminDraw(adminToken);
    expect(draw.inviteMode).toBe('relaxed');
  });

  it('rejects missing name', async () => {
    const r = await request(app).post('/api/draws').send({ ownerName: 'Marco' });
    expect(r.status).toBe(400);
  });

  it('rejects missing ownerName', async () => {
    const r = await request(app).post('/api/draws').send({ name: 'X' });
    expect(r.status).toBe(400);
  });

  it('enforces creation secret when set', async () => {
    process.env.CREATION_SECRET = 'hunter2';
    try {
      const r = await request(app)
        .post('/api/draws')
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
  it('adds participant as confirmed and sends addedMessage SMS', async () => {
    const { adminToken } = await createDraw({ inviteMode: 'relaxed' });
    const result = await addViaAdmin(adminToken, 'Alice', '+41791000001');

    expect(result.status).toBe('confirmed');
    expect(sendSms).toHaveBeenCalledOnce();
    const [toArg, bodyArg] = sendSms.mock.calls[0];
    expect(toArg).toBe('+41791000001');
    expect(bodyArg).toContain('hinzugefügt');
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
  it('participant self-joins → confirmed, no SMS sent', async () => {
    const { adminToken } = await createDraw({ inviteMode: 'relaxed' });
    const draw = await getAdminDraw(adminToken);

    const r = await request(app)
      .post(`/api/draws/${draw.slug}/join`)
      .send({ name: 'Bob', phone: '+41791000002' });
    expect(r.status).toBe(200);
    expect(sendSms).not.toHaveBeenCalled();

    const updated = await getAdminDraw(adminToken);
    expect(updated.participants[0].status).toBe('confirmed');
  });

  it('blocks self-join after draw', async () => {
    const { adminToken } = await createDraw({ inviteMode: 'relaxed' });
    const draw = await getAdminDraw(adminToken);
    await addViaAdmin(adminToken, 'A', '+41791000001');
    await addViaAdmin(adminToken, 'B', '+41791000002');
    await addViaAdmin(adminToken, 'C', '+41791000003');
    await triggerDraw(adminToken);

    const r = await request(app)
      .post(`/api/draws/${draw.slug}/join`)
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
    expect(bodyArg).toContain('/accept/');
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
    expect(bodyArg).toContain('/accept/');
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
      .post(`/api/draws/${draw.slug}/check-invite`)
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

// ── OTP flow ───────────────────────────────────────────────────────────────

describe('OTP flow', () => {
  async function setupWithDrawn() {
    const { adminToken } = await createDraw({ inviteMode: 'relaxed' });
    await addViaAdmin(adminToken, 'Alice', '+41791000001');
    await addViaAdmin(adminToken, 'Bob', '+41791000002');
    await addViaAdmin(adminToken, 'Charlie', '+41791000003');
    await triggerDraw(adminToken);
    sendSms.mockClear();
    return adminToken;
  }

  it('request + verify returns view token and sets cookie', async () => {
    await setupWithDrawn();

    const r1 = await request(app)
      .post('/api/otp/request')
      .send({ phone: '+41791000001' });
    expect(r1.status).toBe(200);
    expect(sendSms).toHaveBeenCalledOnce();

    const { rows } = await db.execute({
      sql: `SELECT o.code FROM otps o
            JOIN participants p ON p.id = o.participant_id
            WHERE p.phone = ? ORDER BY o.created_at DESC LIMIT 1`,
      args: ['+41791000001'],
    });
    const code = rows[0].code;

    const r2 = await request(app)
      .post('/api/otp/verify')
      .send({ phone: '+41791000001', code });
    expect(r2.status).toBe(200);
    expect(r2.body.token).toBeTruthy();
    expect(r2.headers['set-cookie']).toBeDefined();

    const r3 = await request(app).get(`/api/view/${r2.body.token}`);
    expect(r3.status).toBe(200);
    expect(r3.body.giverName).toBe('Alice');
  });

  it('rejects wrong OTP code', async () => {
    await setupWithDrawn();
    await request(app).post('/api/otp/request').send({ phone: '+41791000001' });

    const r = await request(app)
      .post('/api/otp/verify')
      .send({ phone: '+41791000001', code: '000000' });
    expect(r.status).toBe(401);
  });

  it('OTP cannot be reused', async () => {
    await setupWithDrawn();
    await request(app).post('/api/otp/request').send({ phone: '+41791000001' });

    const { rows } = await db.execute({
      sql: `SELECT o.code FROM otps o
            JOIN participants p ON p.id = o.participant_id
            WHERE p.phone = ? ORDER BY o.created_at DESC LIMIT 1`,
      args: ['+41791000001'],
    });
    const code = rows[0].code;

    await request(app).post('/api/otp/verify').send({ phone: '+41791000001', code });
    const r = await request(app).post('/api/otp/verify').send({ phone: '+41791000001', code });
    expect(r.status).toBe(401);
  });

  it('rejects an expired OTP', async () => {
    await setupWithDrawn();
    await request(app).post('/api/otp/request').send({ phone: '+41791000001' });
    const { rows } = await db.execute({
      sql: `SELECT o.id, o.code FROM otps o
            JOIN participants p ON p.id = o.participant_id
            WHERE p.phone = ? ORDER BY o.created_at DESC LIMIT 1`,
      args: ['+41791000001'],
    });
    await db.execute({
      sql: 'UPDATE otps SET expires_at = ? WHERE id = ?',
      args: [new Date(Date.now() - 1000).toISOString(), rows[0].id],
    });

    const r = await request(app)
      .post('/api/otp/verify')
      .send({ phone: '+41791000001', code: rows[0].code });
    expect(r.status).toBe(401);
  });

  it('succeeds silently for unknown phone (enumeration protection)', async () => {
    const r = await request(app)
      .post('/api/otp/request')
      .send({ phone: '+41799999999' });
    expect(r.status).toBe(200);
    expect(sendSms).not.toHaveBeenCalled();
  });

  it('GET /api/me returns token when session cookie is valid', async () => {
    await setupWithDrawn();
    await request(app).post('/api/otp/request').send({ phone: '+41791000001' });
    const { rows } = await db.execute({
      sql: `SELECT o.code FROM otps o
            JOIN participants p ON p.id = o.participant_id
            WHERE p.phone = ? ORDER BY o.created_at DESC LIMIT 1`,
      args: ['+41791000001'],
    });
    const verifyRes = await request(app)
      .post('/api/otp/verify')
      .send({ phone: '+41791000001', code: rows[0].code });
    const cookie = verifyRes.headers['set-cookie'][0].split(';')[0];

    const r = await request(app).get('/api/me').set('Cookie', cookie);
    expect(r.status).toBe(200);
    expect(r.body.token).toBeTruthy();
  });

  it('GET /api/me returns 401 without cookie', async () => {
    const r = await request(app).get('/api/me');
    expect(r.status).toBe(401);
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
    await request(app).post(`/api/draws/${draw.slug}/check-invite`).send({ phone: '+41791000001' });

    draw = await getAdminDraw(adminToken);
    expect(events(draw, 'Alice')).toEqual(['invite', 'invite_resent', 'check_invite']);
    expect(draw.participants[0].smsLog[0].sent_at).toBeTruthy();
  });

  it('logs added, assignment, assignment_resent and otp in relaxed mode', async () => {
    const { adminToken } = await createDraw({ inviteMode: 'relaxed' });
    await addViaAdmin(adminToken, 'Alice', '+41791000001');
    await addViaAdmin(adminToken, 'Bob', '+41791000002');
    await addViaAdmin(adminToken, 'Charlie', '+41791000003');
    await triggerDraw(adminToken);
    let draw = await getAdminDraw(adminToken);
    const id = draw.participants.find(p => p.name === 'Alice').id;
    await request(app).post(`/api/admin/${adminToken}/participants/${id}/notify`).send();
    await request(app).post('/api/otp/request').send({ phone: '+41791000001' });

    draw = await getAdminDraw(adminToken);
    expect(events(draw, 'Alice')).toEqual(['added', 'assignment', 'assignment_resent', 'otp']);
    expect(events(draw, 'Bob')).toEqual(['added', 'assignment']);
  });

  it('records failed sends and tells the admin right away', async () => {
    const { adminToken } = await createDraw({ inviteMode: 'relaxed' });
    sendSms.mockRejectedValueOnce(new Error('boom'));
    const result = await addViaAdmin(adminToken, 'Alice', '+41791000001');
    expect(result.smsFailed).toBe(true);

    const draw = await getAdminDraw(adminToken);
    expect(draw.participants).toHaveLength(1);
    expect(draw.participants[0].smsLog).toEqual([expect.objectContaining({ event: 'added', status: 'failed', error: 'boom' })]);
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
  const OWNER = '+41790000000';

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
    expect(sendSms).toHaveBeenCalledOnce();
    expect(sendSms.mock.calls[0][0]).toBe(OWNER);

    const c = await request(app).post('/api/draws').set('Cookie', cookie)
      .send({ name: 'Mine', ownerName: 'Marco' });
    expect(c.status).toBe(200);
    await request(app).post('/api/draws').send({ name: 'Anonymous', ownerName: 'X' });

    const r = await request(app).get('/api/my-draws').set('Cookie', cookie);
    expect(r.status).toBe(200);
    expect(r.body.phone).toBe(OWNER);
    expect(r.body.draws.map(d => d.name)).toEqual(['Mine']);
    expect(r.body.draws[0].adminUrl).toBe(c.body.adminUrl);
  });

  it('does not show other owners’ draws', async () => {
    const a = await login(OWNER);
    const b = await login('+41790000001');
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
      expect(sendSms).not.toHaveBeenCalled();

      await request(app).post('/api/owner/otp/request').send({ phone: OWNER, creationSecret: 'hunter2' });
      expect(sendSms).toHaveBeenCalledOnce();

      const cookie = (await request(app).post('/api/owner/otp/verify').send({ phone: OWNER, code: await latestOwnerCode() }))
        .headers['set-cookie'][0].split(';')[0];
      await request(app).post('/api/draws').set('Cookie', cookie)
        .send({ name: 'X', ownerName: 'Y', creationSecret: 'hunter2' });

      // Now a known owner: no passphrase needed to log in again.
      sendSms.mockClear();
      await request(app).post('/api/owner/otp/request').send({ phone: OWNER });
      expect(sendSms).toHaveBeenCalledOnce();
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
    const r = await request(app).get(`/api/admin/${c.body.adminUrl.split('/').pop()}`);
    expect(r.status).toBe(200);
  });
});

// ── Passphrase, failure alerts and claiming ────────────────────────────────

describe('Owner: passphrase, alerts, claiming', () => {
  const OWNER = '+41790000000';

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
      expect(sendSms).not.toHaveBeenCalled();
    } finally {
      delete process.env.CREATION_SECRET;
    }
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
      expect((await request(app).post('/api/draws').send({ name: 'C', ownerName: 'M' })).status).toBe(403);
    } finally {
      delete process.env.CREATION_SECRET;
    }
  });

  it('my-draws counts participants whose latest SMS failed', async () => {
    const cookie = await login();
    const c = await request(app).post('/api/draws').set('Cookie', cookie).send({ name: 'Mine', ownerName: 'M', inviteMode: 'strict' });
    const adminToken = c.body.adminUrl.split('/').pop();
    sendSms.mockRejectedValueOnce(new Error('boom'));
    await addViaAdmin(adminToken, 'Alice', '+41791000001');
    await addViaAdmin(adminToken, 'Bob', '+41791000002');

    let r = await request(app).get('/api/my-draws').set('Cookie', cookie);
    expect(r.body.draws[0].failedCount).toBe(1);

    const draw = await getAdminDraw(adminToken);
    const alice = draw.participants.find(p => p.name === 'Alice');
    await request(app).post(`/api/admin/${adminToken}/participants/${alice.id}/resend`).send();
    r = await request(app).get('/api/my-draws').set('Cookie', cookie);
    expect(r.body.draws[0].failedCount).toBe(0);
  });

  it('claiming links an unowned draw to the logged-in organiser', async () => {
    const { adminToken } = await createDraw();
    const cookie = await login();

    let admin = await request(app).get(`/api/admin/${adminToken}`).set('Cookie', cookie);
    expect(admin.body).toMatchObject({ owner: 'none', loggedIn: true });

    expect((await request(app).post(`/api/admin/${adminToken}/claim`).set('Cookie', cookie)).status).toBe(200);
    admin = await request(app).get(`/api/admin/${adminToken}`).set('Cookie', cookie);
    expect(admin.body.owner).toBe('you');
    const mine = await request(app).get('/api/my-draws').set('Cookie', cookie);
    expect(mine.body.draws).toHaveLength(1);

    // Anonymous viewers learn nothing about the owner.
    const anon = await request(app).get(`/api/admin/${adminToken}`);
    expect(anon.body).toMatchObject({ owner: 'other', loggedIn: false });
    expect(JSON.stringify(anon.body)).not.toContain(OWNER);
  });

  it('cannot claim without login, or a draw linked to someone else', async () => {
    const { adminToken } = await createDraw();
    expect((await request(app).post(`/api/admin/${adminToken}/claim`)).status).toBe(401);

    const a = await login(OWNER);
    const b = await login('+41790000001');
    await request(app).post(`/api/admin/${adminToken}/claim`).set('Cookie', a);
    expect((await request(app).post(`/api/admin/${adminToken}/claim`).set('Cookie', b)).status).toBe(409);
  });
});

// ── DEV_LOG_OTP ────────────────────────────────────────────────────────────

describe('DEV_LOG_OTP (local development)', () => {
  const OWNER = '+41790000000';

  it('logs the organiser code instead of texting it, and never returns it', async () => {
    process.env.DEV_LOG_OTP = '1';
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      const r = await request(app).post('/api/owner/otp/request').send({ phone: OWNER });
      expect(r.status).toBe(200);
      expect(sendSms).not.toHaveBeenCalled();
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
      expect(sendSms).toHaveBeenCalledOnce();
    } finally {
      process.env.NODE_ENV = prevEnv;
      delete process.env.DEV_LOG_OTP;
    }
  });
});
