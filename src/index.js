import 'dotenv/config';
import express from 'express';
import cookieParser from 'cookie-parser';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { db, initDb, tokenExpiry } from './db.js';
import { nanoid } from 'nanoid';
import { drawAssignments } from './draw.js';
import { sendSms, assignmentMessage, otpMessage, inviteMessage, addedMessage } from './sms.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const app = express();
const BASE_URL = process.env.BASE_URL || 'http://localhost:3000';
const COOKIE_NAME = 'sc_token';
const COOKIE_MAX_AGE = 4 * 7 * 24 * 60 * 60 * 1000; // 4 weeks

app.use(express.json());
app.use(cookieParser());
app.use(express.static(join(__dirname, '../public')));

// ── Draws ──────────────────────────────────────────────────────────────────

app.post('/api/draws', async (req, res) => {
  const { name, ownerName, isTest, inviteMode } = req.body;
  if (!name?.trim() || !ownerName?.trim()) {
    return res.status(400).json({ error: 'Name and owner name are required.' });
  }
  const slug = nanoid(8).toLowerCase();
  const adminToken = nanoid(32);
  const mode = inviteMode === 'strict' ? 'strict' : 'relaxed';
  await db.execute({
    sql: 'INSERT INTO draws (name, slug, admin_token, owner_name, is_test, invite_mode) VALUES (?, ?, ?, ?, ?, ?)',
    args: [name.trim(), slug, adminToken, ownerName.trim(), isTest ? 1 : 0, mode],
  });
  res.json({
    adminUrl: `${BASE_URL}/admin/${adminToken}`,
    inviteUrl: `${BASE_URL}/join/${slug}`,
  });
});

app.get('/api/admin/:token', async (req, res) => {
  const { rows } = await db.execute({ sql: 'SELECT * FROM draws WHERE admin_token = ?', args: [req.params.token] });
  if (!rows.length) return res.status(404).json({ error: 'Draw not found.' });
  const draw = rows[0];

  const { rows: participants } = await db.execute({
    sql: 'SELECT id, name, phone, status, token, joined_at FROM participants WHERE draw_id = ? ORDER BY joined_at ASC',
    args: [draw.id],
  });

  let testLog = null;
  if (draw.is_test && draw.drawn_at) {
    const { rows: assignments } = await db.execute({
      sql: `SELECT g.name AS giver, r.name AS receiver, g.token AS giver_token
            FROM assignments a
            JOIN participants g ON a.giver_id = g.id
            JOIN participants r ON a.receiver_id = r.id
            WHERE a.draw_id = ?`,
      args: [draw.id],
    });
    testLog = assignments.map(a => ({
      giver: a.giver,
      receiver: a.receiver,
      viewUrl: `${BASE_URL}/view/${a.giver_token}`,
    }));
  }

  res.json({
    id: draw.id,
    name: draw.name,
    ownerName: draw.owner_name,
    slug: draw.slug,
    isTest: !!draw.is_test,
    inviteMode: draw.invite_mode,
    drawnAt: draw.drawn_at,
    inviteUrl: `${BASE_URL}/join/${draw.slug}`,
    participants: participants.map(p => ({ id: p.id, name: p.name, phone: p.phone, status: p.status, joined_at: p.joined_at })),
    testLog,
  });
});

// Owner adds a participant
app.post('/api/admin/:token/participants', async (req, res) => {
  const { rows } = await db.execute({ sql: 'SELECT * FROM draws WHERE admin_token = ?', args: [req.params.token] });
  if (!rows.length) return res.status(404).json({ error: 'Draw not found.' });
  const draw = rows[0];
  if (draw.drawn_at) return res.status(409).json({ error: 'Draw already completed.' });

  const { name, phone } = req.body;
  if (!name?.trim() || !phone?.trim()) {
    return res.status(400).json({ error: 'Name and phone number are required.' });
  }
  const normalised = phone.trim().replace(/\s+/g, '');

  if (!draw.is_test) {
    const { rows: existing } = await db.execute({
      sql: 'SELECT id FROM participants WHERE draw_id = ? AND phone = ?',
      args: [draw.id, normalised],
    });
    if (existing.length) return res.status(409).json({ error: 'This phone number is already registered.' });
  }

  const participantToken = nanoid(32);
  const expiry = tokenExpiry();

  if (draw.invite_mode === 'strict') {
    const invToken = nanoid(32);
    await db.execute({
      sql: 'INSERT INTO participants (draw_id, name, phone, token, invite_token, status, token_expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      args: [draw.id, name.trim(), normalised, participantToken, invToken, 'pending', expiry],
    });
    const acceptUrl = `${BASE_URL}/accept/${invToken}`;
    if (draw.is_test) {
      console.log(`[TEST] Invite SMS to ${name} (${normalised}): ${inviteMessage(draw.owner_name, draw.name, acceptUrl)}`);
    } else {
      try { await sendSms(normalised, inviteMessage(draw.owner_name, draw.name, acceptUrl)); } catch (err) {
        console.error('SMS error:', err.message);
      }
    }
    res.json({ success: true, status: 'pending' });
  } else {
    await db.execute({
      sql: 'INSERT INTO participants (draw_id, name, phone, token, status, token_expires_at) VALUES (?, ?, ?, ?, ?, ?)',
      args: [draw.id, name.trim(), normalised, participantToken, 'confirmed', expiry],
    });
    if (draw.is_test) {
      console.log(`[TEST] Added SMS to ${name} (${normalised}): ${addedMessage(draw.owner_name, draw.name)}`);
    } else {
      try { await sendSms(normalised, addedMessage(draw.owner_name, draw.name)); } catch (err) {
        console.error('SMS error:', err.message);
      }
    }
    res.json({ success: true, status: 'confirmed' });
  }
});

app.post('/api/admin/:token/draw', async (req, res) => {
  const { rows } = await db.execute({ sql: 'SELECT * FROM draws WHERE admin_token = ?', args: [req.params.token] });
  if (!rows.length) return res.status(404).json({ error: 'Draw not found.' });
  const draw = rows[0];
  if (draw.drawn_at) return res.status(409).json({ error: 'Draw already completed.' });

  const { rows: participants } = await db.execute({
    sql: "SELECT * FROM participants WHERE draw_id = ? AND status = 'confirmed'",
    args: [draw.id],
  });
  const min = draw.is_test ? 2 : 3;
  if (participants.length < min) {
    return res.status(400).json({ error: `Need at least ${min} confirmed participants.` });
  }

  const result = drawAssignments(participants);
  if (!result) return res.status(500).json({ error: 'Could not find a valid draw. Try again.' });

  const stmts = result.map(({ giverId, receiverId }) => ({
    sql: 'INSERT INTO assignments (draw_id, giver_id, receiver_id) VALUES (?, ?, ?)',
    args: [draw.id, giverId, receiverId],
  }));
  stmts.push({ sql: "UPDATE draws SET drawn_at = datetime('now') WHERE id = ?", args: [draw.id] });
  await db.batch(stmts, 'write');

  const participantMap = Object.fromEntries(participants.map(p => [p.id, p]));
  const errors = [];
  const testLog = [];

  await Promise.allSettled(result.map(async ({ giverId, receiverId }) => {
    const giver = participantMap[giverId];
    const receiver = participantMap[receiverId];
    const viewUrl = `${BASE_URL}/view/${giver.token}`;
    const msg = assignmentMessage(receiver.name, viewUrl);

    if (draw.is_test) {
      testLog.push({ giver: giver.name, receiver: receiver.name, viewUrl });
      console.log(`[TEST] SMS to ${giver.name} (${giver.phone}): ${msg}`);
    } else {
      try { await sendSms(giver.phone, msg); } catch (err) {
        errors.push({ name: giver.name, error: err.message });
      }
    }
  }));

  res.json({ success: true, smsFailed: errors, testLog: draw.is_test ? testLog : undefined });
});

// ── Participants / Join ────────────────────────────────────────────────────

app.get('/api/draws/:slug', async (req, res) => {
  const { rows } = await db.execute({
    sql: 'SELECT id, name, owner_name, is_test, invite_mode, drawn_at FROM draws WHERE slug = ?',
    args: [req.params.slug],
  });
  if (!rows.length) return res.status(404).json({ error: 'Draw not found.' });
  res.json(rows[0]);
});

app.get('/api/draws/:slug/participants', async (req, res) => {
  const { rows: drRows } = await db.execute({ sql: 'SELECT id FROM draws WHERE slug = ?', args: [req.params.slug] });
  if (!drRows.length) return res.status(404).json({ error: 'Draw not found.' });
  const { rows } = await db.execute({
    sql: "SELECT name, status FROM participants WHERE draw_id = ? AND status = 'confirmed' ORDER BY joined_at ASC",
    args: [drRows[0].id],
  });
  res.json(rows.map(p => p.name));
});

app.post('/api/draws/:slug/join', async (req, res) => {
  const { rows: drRows } = await db.execute({ sql: 'SELECT * FROM draws WHERE slug = ?', args: [req.params.slug] });
  if (!drRows.length) return res.status(404).json({ error: 'Draw not found.' });
  const draw = drRows[0];
  if (draw.drawn_at) return res.status(409).json({ error: 'This draw has already happened.' });
  if (draw.invite_mode === 'strict') return res.status(403).json({ error: 'This draw is by invitation only.' });

  const { name, phone } = req.body;
  if (!name?.trim() || !phone?.trim()) return res.status(400).json({ error: 'Name and phone number are required.' });
  const normalised = phone.trim().replace(/\s+/g, '');

  if (!draw.is_test) {
    const { rows: existing } = await db.execute({
      sql: 'SELECT id FROM participants WHERE draw_id = ? AND phone = ?',
      args: [draw.id, normalised],
    });
    if (existing.length) return res.status(409).json({ error: 'This phone number is already registered.' });
  }

  const token = nanoid(32);
  await db.execute({
    sql: 'INSERT INTO participants (draw_id, name, phone, token, status, token_expires_at) VALUES (?, ?, ?, ?, ?, ?)',
    args: [draw.id, name.trim(), normalised, token, 'confirmed', tokenExpiry()],
  });
  res.json({ success: true });
});

// ── Invite accept ──────────────────────────────────────────────────────────

app.get('/api/invite/:inviteToken', async (req, res) => {
  const { rows } = await db.execute({
    sql: `SELECT p.*, d.name AS draw_name, d.owner_name, d.drawn_at
          FROM participants p JOIN draws d ON d.id = p.draw_id
          WHERE p.invite_token = ?`,
    args: [req.params.inviteToken],
  });
  if (!rows.length) return res.status(404).json({ error: 'Invalid invitation link.' });
  const p = rows[0];
  if (p.status === 'confirmed') return res.json({ alreadyAccepted: true, name: p.name, drawName: p.draw_name });
  if (p.drawn_at) return res.status(410).json({ error: 'This draw has already happened.' });
  res.json({ name: p.name, drawName: p.draw_name, ownerName: p.owner_name });
});

app.post('/api/invite/:inviteToken/accept', async (req, res) => {
  const { rows } = await db.execute({
    sql: `SELECT p.*, d.drawn_at FROM participants p JOIN draws d ON d.id = p.draw_id WHERE p.invite_token = ?`,
    args: [req.params.inviteToken],
  });
  if (!rows.length) return res.status(404).json({ error: 'Invalid invitation link.' });
  const p = rows[0];
  if (p.drawn_at) return res.status(410).json({ error: 'This draw has already happened.' });
  await db.execute({
    sql: "UPDATE participants SET status = 'confirmed', invite_token = NULL WHERE id = ?",
    args: [p.id],
  });
  res.json({ success: true, token: p.token });
});

// ── View assignment ────────────────────────────────────────────────────────

app.get('/api/view/:token', async (req, res) => {
  const { rows } = await db.execute({ sql: 'SELECT * FROM participants WHERE token = ?', args: [req.params.token] });
  if (!rows.length) return res.status(404).json({ error: 'Invalid link.' });
  const participant = rows[0];

  if (participant.token_expires_at && new Date(participant.token_expires_at) < new Date()) {
    return res.status(410).json({ error: 'This link has expired.' });
  }

  const { rows: aRows } = await db.execute({
    sql: `SELECT p.name AS receiver_name, d.name AS draw_name
          FROM assignments a
          JOIN participants p ON p.id = a.receiver_id
          JOIN draws d ON d.id = a.draw_id
          WHERE a.giver_id = ?`,
    args: [participant.id],
  });
  if (!aRows.length) return res.status(404).json({ error: 'Draw has not happened yet.' });

  const { rows: membersRows } = await db.execute({
    sql: "SELECT name FROM participants WHERE draw_id = ? AND status = 'confirmed' ORDER BY joined_at ASC",
    args: [participant.draw_id],
  });

  res.json({
    giverName: participant.name,
    receiverName: aRows[0].receiver_name,
    drawName: aRows[0].draw_name,
    members: membersRows.map(m => m.name),
  });
});

// ── OTP ────────────────────────────────────────────────────────────────────

app.post('/api/otp/request', async (req, res) => {
  const { phone } = req.body;
  if (!phone?.trim()) return res.status(400).json({ error: 'Phone number required.' });
  const normalised = phone.trim().replace(/\s+/g, '');

  const { rows } = await db.execute({
    sql: "SELECT * FROM participants WHERE phone = ? AND status = 'confirmed' ORDER BY joined_at DESC LIMIT 1",
    args: [normalised],
  });

  if (!rows.length) return res.json({ success: true }); // avoid enumeration

  const draw = (await db.execute({ sql: 'SELECT is_test FROM draws WHERE id = ?', args: [rows[0].draw_id] })).rows[0];
  const participant = rows[0];
  const code = String(Math.floor(100000 + Math.random() * 900000));
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

  await db.execute({
    sql: 'INSERT INTO otps (participant_id, code, expires_at) VALUES (?, ?, ?)',
    args: [participant.id, code, expiresAt],
  });

  if (draw?.is_test) {
    console.log(`[TEST] OTP for ${participant.name} (${normalised}): ${code}`);
    return res.json({ success: true, testCode: code });
  }

  try {
    await sendSms(normalised, otpMessage(code));
  } catch (err) {
    console.error('SMS error:', err.message);
    return res.status(500).json({ error: 'Could not send SMS. Please try again.' });
  }

  res.json({ success: true });
});

app.post('/api/otp/verify', async (req, res) => {
  const { phone, code } = req.body;
  if (!phone?.trim() || !code?.trim()) return res.status(400).json({ error: 'Phone and code required.' });
  const normalised = phone.trim().replace(/\s+/g, '');

  const { rows: pRows } = await db.execute({
    sql: "SELECT * FROM participants WHERE phone = ? AND status = 'confirmed' ORDER BY joined_at DESC LIMIT 1",
    args: [normalised],
  });
  if (!pRows.length) return res.status(401).json({ error: 'Invalid code.' });

  const { rows: otpRows } = await db.execute({
    sql: `SELECT * FROM otps WHERE participant_id = ? AND code = ? AND used_at IS NULL AND expires_at > datetime('now')
          ORDER BY created_at DESC LIMIT 1`,
    args: [pRows[0].id, code.trim()],
  });
  if (!otpRows.length) return res.status(401).json({ error: 'Invalid or expired code.' });

  await db.execute({ sql: "UPDATE otps SET used_at = datetime('now') WHERE id = ?", args: [otpRows[0].id] });

  res.cookie(COOKIE_NAME, pRows[0].token, {
    maxAge: COOKIE_MAX_AGE,
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
  });

  res.json({ token: pRows[0].token });
});

// ── Session check ──────────────────────────────────────────────────────────

app.get('/api/me', async (req, res) => {
  const token = req.cookies?.[COOKIE_NAME];
  if (!token) return res.status(401).json({ error: 'No session.' });

  const { rows } = await db.execute({ sql: 'SELECT * FROM participants WHERE token = ?', args: [token] });
  if (!rows.length) return res.status(401).json({ error: 'Invalid session.' });

  const p = rows[0];
  if (p.token_expires_at && new Date(p.token_expires_at) < new Date()) {
    res.clearCookie(COOKIE_NAME);
    return res.status(401).json({ error: 'Session expired.' });
  }

  res.json({ token: p.token });
});

// ── SPA fallbacks ──────────────────────────────────────────────────────────

app.get('/admin/:token',  (_, res) => res.sendFile(join(__dirname, '../public/admin.html')));
app.get('/join/:slug',    (_, res) => res.sendFile(join(__dirname, '../public/join.html')));
app.get('/view/:token',   (_, res) => res.sendFile(join(__dirname, '../public/view.html')));
app.get('/check',         (_, res) => res.sendFile(join(__dirname, '../public/check.html')));
app.get('/accept/:token', (_, res) => res.sendFile(join(__dirname, '../public/accept.html')));

// ── Boot ───────────────────────────────────────────────────────────────────

const PORT = process.env.PORT || 3000;
await initDb();
app.listen(PORT, () => console.log(`Secret Clause running at http://localhost:${PORT}`));
