import 'dotenv/config';
import express from 'express';
import cookieParser from 'cookie-parser';
import { join } from 'path';
import { db, tokenExpiry } from './db.js';
import { nanoid } from 'nanoid';
import { drawAssignments } from './draw.js';
import { sendSms, assignmentMessage, otpMessage, inviteMessage, addedMessage } from './sms.js';

const app = express();
const BASE_URL = process.env.BASE_URL || 'http://localhost:3000';
const COOKIE_NAME = 'sc_token';
const OWNER_COOKIE_NAME = 'sc_owner';
const COOKIE_MAX_AGE = 4 * 7 * 24 * 60 * 60 * 1000; // 4 weeks

async function logSms(participantId, event, status, error = null) {
  try {
    await db.execute({
      sql: 'INSERT INTO sms_log (participant_id, event, status, error) VALUES (?, ?, ?, ?)',
      args: [participantId, event, status, error],
    });
  } catch (err) {
    console.error('sms_log error:', err.message);
  }
}

// Sends an SMS to a participant and records the outcome; rethrows on failure.
async function sendToParticipant(participantId, to, body, event) {
  try {
    await sendSms(to, body);
  } catch (err) {
    console.error('SMS error:', err.code ?? '', err.message);
    // Twilio errors carry a numeric code (e.g. 21608 = trial account, unverified number).
    const reason = `${err.code ? `${err.code}: ` : ''}${err.message || 'Unknown error'}`.slice(0, 300);
    await logSms(participantId, event, 'failed', reason);
    throw err;
  }
  await logSms(participantId, event, 'sent');
}

async function ownsADraw(phone) {
  if (!phone) return false;
  const { rows } = await db.execute({ sql: 'SELECT 1 FROM draws WHERE owner_phone = ? LIMIT 1', args: [phone] });
  return rows.length > 0;
}

async function getOwnerPhone(req) {
  const ownerToken = req.cookies?.[OWNER_COOKIE_NAME];
  if (!ownerToken) return null;
  const { rows } = await db.execute({
    sql: "SELECT phone FROM owner_sessions WHERE token = ? AND created_at > datetime('now', '-28 days')",
    args: [ownerToken],
  });
  return rows.length ? rows[0].phone : null;
}

const normalisePhone = (phone) => phone.trim().replace(/\s+/g, '');

// Local development only: print organiser login codes to the server console instead of texting them.
// The code never goes to the browser, so this can't be used to verify a phone you don't hold.
const devLogOtp = () => process.env.DEV_LOG_OTP === '1' && process.env.NODE_ENV !== 'production';
if (devLogOtp()) console.warn('⚠️  DEV_LOG_OTP is on: organiser login codes are logged, not texted. Never set this in production.');
const OWNER_OTP_MAX_ATTEMPTS = 5;
const OWNER_OTP_MAX_PER_10_MIN = 3;

app.use(express.json());
app.use(cookieParser());
app.use(express.static(join(process.cwd(), 'public')));

// ── Draws ──────────────────────────────────────────────────────────────────

app.post('/api/draws', async (req, res) => {
  const { name, ownerName, isTest, inviteMode, creationSecret } = req.body;
  const CREATION_SECRET = process.env.CREATION_SECRET;
  const ownerPhone = await getOwnerPhone(req);
  // Verified organisers who already own a draw were let in by the passphrase once; don't ask again.
  if (CREATION_SECRET && creationSecret !== CREATION_SECRET && !(await ownsADraw(ownerPhone))) {
    return res.status(403).json({ error: 'Invalid passphrase.' });
  }
  if (!name?.trim() || !ownerName?.trim()) {
    return res.status(400).json({ error: 'Name and owner name are required.' });
  }
  const slug = nanoid(8).toLowerCase();
  const adminToken = nanoid(32);
  const mode = inviteMode === 'strict' ? 'strict' : 'relaxed';
  await db.execute({
    sql: 'INSERT INTO draws (name, slug, admin_token, owner_name, is_test, invite_mode, owner_phone) VALUES (?, ?, ?, ?, ?, ?, ?)',
    args: [name.trim(), slug, adminToken, ownerName.trim(), isTest ? 1 : 0, mode, ownerPhone],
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

  const { rows: smsLogRows } = await db.execute({
    sql: 'SELECT participant_id, event, status, error, sent_at FROM sms_log WHERE participant_id IN (SELECT id FROM participants WHERE draw_id = ?) ORDER BY sent_at ASC, id ASC',
    args: [draw.id],
  });
  const smsLogByParticipant = {};
  for (const row of smsLogRows) {
    if (!smsLogByParticipant[row.participant_id]) smsLogByParticipant[row.participant_id] = [];
    smsLogByParticipant[row.participant_id].push({ event: row.event, status: row.status, error: row.error, sent_at: row.sent_at });
  }

  const sessionPhone = await getOwnerPhone(req);
  const owner = !draw.owner_phone ? 'none' : draw.owner_phone === sessionPhone ? 'you' : 'other';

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
    participants: participants.map(p => ({ id: p.id, name: p.name, phone: p.phone, status: p.status, joined_at: p.joined_at, smsLog: smsLogByParticipant[p.id] || [] })),
    testLog,
    owner,
    loggedIn: !!sessionPhone,
  });
});

// Holding the admin link proves ownership; this ties a draw created before phone login to the session's phone.
app.post('/api/admin/:token/claim', async (req, res) => {
  const phone = await getOwnerPhone(req);
  if (!phone) return res.status(401).json({ error: 'Not logged in.' });
  const { rows } = await db.execute({ sql: 'SELECT id, owner_phone FROM draws WHERE admin_token = ?', args: [req.params.token] });
  if (!rows.length) return res.status(404).json({ error: 'Draw not found.' });
  if (rows[0].owner_phone && rows[0].owner_phone !== phone) {
    return res.status(409).json({ error: 'This draw is already linked to another number.' });
  }
  await db.execute({ sql: 'UPDATE draws SET owner_phone = ? WHERE id = ?', args: [phone, rows[0].id] });
  res.json({ success: true });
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
    const insertResult = await db.execute({
      sql: 'INSERT INTO participants (draw_id, name, phone, token, invite_token, status, token_expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      args: [draw.id, name.trim(), normalised, participantToken, invToken, 'pending', expiry],
    });
    const newId = Number(insertResult.lastInsertRowid);
    const acceptUrl = `${BASE_URL}/accept/${invToken}`;
    let smsFailed = false;
    if (draw.is_test) {
      console.log(`[TEST] Invite SMS to ${name} (${normalised}): ${inviteMessage(draw.owner_name, draw.name, acceptUrl)}`);
    } else {
      try { await sendToParticipant(newId, normalised, inviteMessage(draw.owner_name, draw.name, acceptUrl), 'invite'); }
      catch { smsFailed = true; }
    }
    res.json({ success: true, status: 'pending', smsFailed });
  } else {
    const insertResult = await db.execute({
      sql: 'INSERT INTO participants (draw_id, name, phone, token, status, token_expires_at) VALUES (?, ?, ?, ?, ?, ?)',
      args: [draw.id, name.trim(), normalised, participantToken, 'confirmed', expiry],
    });
    const newId = Number(insertResult.lastInsertRowid);
    let smsFailed = false;
    if (draw.is_test) {
      console.log(`[TEST] Added SMS to ${name} (${normalised}): ${addedMessage(draw.owner_name, draw.name)}`);
    } else {
      try { await sendToParticipant(newId, normalised, addedMessage(draw.owner_name, draw.name), 'added'); }
      catch { smsFailed = true; }
    }
    res.json({ success: true, status: 'confirmed', smsFailed });
  }
});

app.delete('/api/admin/:token/participants/:id', async (req, res) => {
  const { rows } = await db.execute({ sql: 'SELECT * FROM draws WHERE admin_token = ?', args: [req.params.token] });
  if (!rows.length) return res.status(404).json({ error: 'Draw not found.' });
  const draw = rows[0];
  if (draw.drawn_at) return res.status(409).json({ error: 'Draw already completed.' });

  await db.batch([
    { sql: 'DELETE FROM otps WHERE participant_id = ?', args: [req.params.id] },
    { sql: 'DELETE FROM sms_log WHERE participant_id IN (SELECT id FROM participants WHERE id = ? AND draw_id = ?)', args: [req.params.id, draw.id] },
    { sql: 'DELETE FROM participants WHERE id = ? AND draw_id = ?', args: [req.params.id, draw.id] },
  ], 'write');
  res.json({ success: true });
});

app.post('/api/admin/:token/participants/:id/notify', async (req, res) => {
  const { rows } = await db.execute({ sql: 'SELECT * FROM draws WHERE admin_token = ?', args: [req.params.token] });
  if (!rows.length) return res.status(404).json({ error: 'Draw not found.' });
  const draw = rows[0];
  if (!draw.drawn_at) return res.status(400).json({ error: 'Draw has not happened yet.' });

  const { rows: pRows } = await db.execute({
    sql: `SELECT p.*, r.name AS receiver_name
          FROM participants p
          JOIN assignments a ON a.giver_id = p.id
          JOIN participants r ON r.id = a.receiver_id
          WHERE p.id = ? AND p.draw_id = ?`,
    args: [req.params.id, draw.id],
  });
  if (!pRows.length) return res.status(404).json({ error: 'Participant not found or not assigned.' });
  const p = pRows[0];

  const viewUrl = `${BASE_URL}/view/${p.token}`;
  if (draw.is_test) {
    console.log(`[TEST] Resend assignment to ${p.name}: ${assignmentMessage(p.receiver_name, viewUrl)}`);
  } else {
    try { await sendToParticipant(p.id, p.phone, assignmentMessage(p.receiver_name, viewUrl), 'assignment_resent'); }
    catch { return res.status(500).json({ error: 'Could not send SMS.' }); }
  }
  res.json({ success: true });
});

app.post('/api/admin/:token/participants/:id/resend', async (req, res) => {
  const { rows } = await db.execute({ sql: 'SELECT * FROM draws WHERE admin_token = ?', args: [req.params.token] });
  if (!rows.length) return res.status(404).json({ error: 'Draw not found.' });
  const draw = rows[0];
  if (draw.drawn_at) return res.status(409).json({ error: 'Draw already completed.' });
  if (draw.invite_mode !== 'strict') return res.status(400).json({ error: 'Only available in strict mode.' });

  const { rows: pRows } = await db.execute({
    sql: "SELECT * FROM participants WHERE id = ? AND draw_id = ? AND status = 'pending'",
    args: [req.params.id, draw.id],
  });
  if (!pRows.length) return res.status(404).json({ error: 'Pending participant not found.' });
  const participant = pRows[0];

  if (!participant.invite_token) {
    const newToken = nanoid(32);
    await db.execute({ sql: 'UPDATE participants SET invite_token = ? WHERE id = ?', args: [newToken, participant.id] });
    participant.invite_token = newToken;
  }

  const acceptUrl = `${BASE_URL}/accept/${participant.invite_token}`;
  if (draw.is_test) {
    console.log(`[TEST] Resend invite to ${participant.name} (${participant.phone}): ${inviteMessage(draw.owner_name, draw.name, acceptUrl)}`);
  } else {
    try { await sendToParticipant(participant.id, participant.phone, inviteMessage(draw.owner_name, draw.name, acceptUrl), 'invite_resent'); }
    catch { return res.status(500).json({ error: 'Could not send SMS.' }); }
  }
  res.json({ success: true });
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
      try {
        await sendToParticipant(giver.id, giver.phone, msg, 'assignment');
      } catch (err) {
        errors.push({ id: giver.id, name: giver.name, error: err.message });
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
    sql: "SELECT name FROM participants WHERE draw_id = ? AND status = 'confirmed' ORDER BY joined_at ASC",
    args: [drRows[0].id],
  });
  res.json(rows.map(p => p.name));
});

app.post('/api/draws/:slug/check-invite', async (req, res) => {
  const { rows: drRows } = await db.execute({ sql: 'SELECT * FROM draws WHERE slug = ?', args: [req.params.slug] });
  if (!drRows.length) return res.status(404).json({ error: 'Draw not found.' });
  const draw = drRows[0];
  if (draw.invite_mode !== 'strict') return res.status(400).json({ error: 'Not a strict-mode draw.' });

  const { phone } = req.body;
  if (!phone?.trim()) return res.status(400).json({ error: 'Phone required.' });
  const normalised = phone.trim().replace(/\s+/g, '');

  const { rows } = await db.execute({
    sql: 'SELECT * FROM participants WHERE draw_id = ? AND phone = ?',
    args: [draw.id, normalised],
  });
  if (!rows.length) return res.json({ status: 'not_found' });
  const participant = rows[0];

  if (draw.drawn_at) return res.json({ status: 'drawn' });
  if (participant.status === 'confirmed') return res.json({ status: 'confirmed' });

  if (!participant.invite_token) {
    const newToken = nanoid(32);
    await db.execute({ sql: 'UPDATE participants SET invite_token = ? WHERE id = ?', args: [newToken, participant.id] });
    participant.invite_token = newToken;
  }

  const acceptUrl = `${BASE_URL}/accept/${participant.invite_token}`;
  if (draw.is_test) {
    console.log(`[TEST] check-invite resend to ${participant.name} (${normalised}): ${inviteMessage(draw.owner_name, draw.name, acceptUrl)}`);
  } else {
    try { await sendToParticipant(participant.id, normalised, inviteMessage(draw.owner_name, draw.name, acceptUrl), 'check_invite'); }
    catch { return res.status(500).json({ error: 'Could not send SMS.' }); }
  }
  return res.json({ status: 'sent' });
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

  try { await sendToParticipant(participant.id, normalised, otpMessage(code), 'otp'); }
  catch { return res.status(500).json({ error: 'Could not send SMS. Please try again.' }); }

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
    sql: `SELECT * FROM otps WHERE participant_id = ? AND code = ? AND used_at IS NULL AND expires_at > ?
          ORDER BY created_at DESC LIMIT 1`,
    args: [pRows[0].id, code.trim(), new Date().toISOString()],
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

// ── Owner login ────────────────────────────────────────────────────────────

app.post('/api/owner/otp/request', async (req, res) => {
  const { phone, creationSecret, forCreate } = req.body;
  if (!phone?.trim()) return res.status(400).json({ error: 'Phone number required.' });
  const normalised = normalisePhone(phone);

  // Only text numbers that already own a draw, or that are about to create one (passphrase-gated),
  // so this endpoint can't be used to send SMS to arbitrary numbers.
  const CREATION_SECRET = process.env.CREATION_SECRET;
  const mayCreate = !CREATION_SECRET || creationSecret === CREATION_SECRET;
  if (!mayCreate && !(await ownsADraw(normalised))) {
    // On the create form, a wrong passphrase must say so (POST /api/draws reveals it anyway).
    // On the login form, stay silent so the response doesn't reveal which numbers own draws.
    if (forCreate) return res.status(403).json({ error: 'Invalid passphrase.' });
    return res.json({ success: true });
  }

  const { rows: recent } = await db.execute({
    sql: "SELECT COUNT(*) AS n FROM owner_otps WHERE phone = ? AND created_at > datetime('now', '-10 minutes')",
    args: [normalised],
  });
  if (Number(recent[0].n) >= OWNER_OTP_MAX_PER_10_MIN) {
    return res.status(429).json({ error: 'Too many codes requested. Please wait a few minutes.' });
  }

  const code = String(Math.floor(100000 + Math.random() * 900000));
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
  await db.execute({
    sql: 'INSERT INTO owner_otps (phone, code, expires_at) VALUES (?, ?, ?)',
    args: [normalised, code, expiresAt],
  });

  if (devLogOtp()) {
    console.log(`[DEV_LOG_OTP] Organiser code for ${normalised}: ${code}`);
    return res.json({ success: true });
  }

  try {
    await sendSms(normalised, otpMessage(code));
  } catch (err) {
    console.error('SMS error:', err.message);
    return res.status(500).json({ error: 'Could not send SMS. Please try again.' });
  }
  res.json({ success: true });
});

app.post('/api/owner/otp/verify', async (req, res) => {
  const { phone, code } = req.body;
  if (!phone?.trim() || !code?.trim()) return res.status(400).json({ error: 'Phone and code required.' });
  const normalised = normalisePhone(phone);

  // expires_at is ISO (set from JS), so compare against an ISO timestamp, not datetime('now').
  const { rows } = await db.execute({
    sql: 'SELECT * FROM owner_otps WHERE phone = ? AND used_at IS NULL AND expires_at > ? ORDER BY created_at DESC, id DESC LIMIT 1',
    args: [normalised, new Date().toISOString()],
  });
  if (!rows.length) return res.status(401).json({ error: 'Invalid or expired code.' });
  const otp = rows[0];

  if (otp.code !== code.trim()) {
    const attempts = Number(otp.attempts) + 1;
    await db.execute({
      sql: `UPDATE owner_otps SET attempts = ?, used_at = CASE WHEN ? >= ? THEN datetime('now') ELSE used_at END WHERE id = ?`,
      args: [attempts, attempts, OWNER_OTP_MAX_ATTEMPTS, otp.id],
    });
    return res.status(401).json({ error: 'Invalid or expired code.' });
  }

  const sessionToken = nanoid(32);
  await db.batch([
    { sql: "UPDATE owner_otps SET used_at = datetime('now') WHERE id = ?", args: [otp.id] },
    { sql: 'INSERT INTO owner_sessions (phone, token) VALUES (?, ?)', args: [normalised, sessionToken] },
  ], 'write');

  res.cookie(OWNER_COOKIE_NAME, sessionToken, {
    maxAge: COOKIE_MAX_AGE,
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
  });
  res.json({ success: true });
});

app.post('/api/owner/logout', async (req, res) => {
  const ownerToken = req.cookies?.[OWNER_COOKIE_NAME];
  if (ownerToken) await db.execute({ sql: 'DELETE FROM owner_sessions WHERE token = ?', args: [ownerToken] });
  res.clearCookie(OWNER_COOKIE_NAME);
  res.json({ success: true });
});

app.get('/api/my-draws', async (req, res) => {
  const phone = await getOwnerPhone(req);
  if (!phone) return res.status(401).json({ error: 'Not logged in.' });

  const { rows } = await db.execute({
    sql: `SELECT d.name, d.slug, d.admin_token, d.drawn_at, d.created_at, d.is_test, d.invite_mode,
                 (SELECT COUNT(*) FROM participants p WHERE p.draw_id = d.id AND p.status = 'confirmed') AS confirmed_count,
                 (SELECT COUNT(*) FROM participants p WHERE p.draw_id = d.id AND
                    (SELECT s.status FROM sms_log s WHERE s.participant_id = p.id ORDER BY s.sent_at DESC, s.id DESC LIMIT 1) = 'failed'
                 ) AS failed_count
          FROM draws d WHERE d.owner_phone = ? ORDER BY d.created_at DESC, d.id DESC`,
    args: [phone],
  });
  res.json({
    phone,
    draws: rows.map(d => ({
      name: d.name,
      adminUrl: `${BASE_URL}/admin/${d.admin_token}`,
      drawnAt: d.drawn_at,
      createdAt: d.created_at,
      isTest: !!d.is_test,
      inviteMode: d.invite_mode,
      confirmedCount: Number(d.confirmed_count),
      failedCount: Number(d.failed_count),
    })),
  });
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

app.get('/admin/:token',  (_, res) => res.sendFile(join(process.cwd(), 'public/admin.html')));
app.get('/my-draws',      (_, res) => res.sendFile(join(process.cwd(), 'public/my-draws.html')));
app.get('/join/:slug',    (_, res) => res.sendFile(join(process.cwd(), 'public/join.html')));
app.get('/view/:token',   (_, res) => res.sendFile(join(process.cwd(), 'public/view.html')));
app.get('/check',         (_, res) => res.sendFile(join(process.cwd(), 'public/check.html')));
app.get('/accept/:token', (_, res) => res.sendFile(join(process.cwd(), 'public/accept.html')));

export default app;
