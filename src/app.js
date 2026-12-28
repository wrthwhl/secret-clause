import 'dotenv/config';
import express from 'express';
import cookieParser from 'cookie-parser';
import { createHash, randomInt, timingSafeEqual } from 'crypto';
import { join } from 'path';
import { readFile } from 'fs/promises';
import { db, tokenExpiry, linkHash, findUser, userFor, addAddress, removeAddress, deleteUser } from './db.js';
import { nanoid } from 'nanoid';
import { drawAssignments, isValidDraw } from './draw.js';
import { isValidEndDate, cleanReminderDays, reminderDays, dueReminder, today } from './reminders.js';
import { sendSms, deliveryStatus, RELEASE_CHECK_MESSAGE, assignmentMessage, otpMessage, inviteMessage, addedMessage, reminderMessage } from './sms.js';
import { normaliseAddress, isValidAddress, isEmail } from '../public/address.js';
import { sendEmail, otpEmail, inviteEmail, assignmentEmail, reminderEmail, warningEmail } from './email.js';
import { takeSmsSlot, clientIp, SmsLimitError, unlinkSmsSlot, linkCounts, usage } from './sms-limits.js';
import { maskName, maskAddress } from './mask.js';
import { adminEmails } from './admins.js';

const app = express();
const BASE_URL = process.env.BASE_URL || 'http://localhost:3000';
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

// SMS needs two switches: SMS_ENABLED=1 for the whole app (off when unset), and the round's sms_allowed, which an
// app admin turns on. Email always works. Columns named phone hold the address: a phone number or an email address.
const smsEnabled = () => process.env.SMS_ENABLED === '1';
const smsOn = (draw) => smsEnabled() && !!draw?.sms_allowed;

class SmsOffError extends Error {
  constructor() { super('SMS is off for this round.'); }
}

// Only languages the emails exist in; anything else is unknown (NULL), and the emails fall back to German.
const cleanLang = (lang) => (['de', 'en'].includes(lang) ? lang : null);

// The messages, as SMS and as email. The SMS are German only.
const messages = {
  invite: (draw, acceptUrl, lang, again = false) => ({
    sms: inviteMessage(draw.owner_name, draw.name, acceptUrl, !!again),
    email: inviteEmail(draw.owner_name, draw.name, acceptUrl, lang, !!again),
  }),
  assignment: (draw, viewUrl, lang) => ({ sms: assignmentMessage(draw.name, viewUrl), email: assignmentEmail(draw.name, viewUrl, lang) }),
  reminder: (draw, viewUrl, lang) => ({
    sms: reminderMessage(draw.name, draw.end_date, viewUrl),
    email: reminderEmail(draw.owner_name, draw.name, draw.end_date, viewUrl, lang),
  }),
  otp: (code, lang) => ({ sms: otpMessage(code), email: otpEmail(code, lang) }),
};

// Sends a message to an address, by email or SMS. Callers check first that SMS is allowed.
async function deliver(address, message) {
  if (!isEmail(address)) return sendSms(address, message.sms);
  const sent = await sendEmail(address, message.email);
  await warnIfEmailRunsLow();
  return sent;
}

// Where the warning goes: ALERT_EMAIL, else the email addresses among the app admins. Nobody: only the log.
const alertAddresses = () => (process.env.ALERT_EMAIL
  ? process.env.ALERT_EMAIL.split(',').filter(a => a.trim()).map(normaliseAddress)
  : adminEmails());

// One warning a day for the daily limit and one a month for the monthly, once the share EMAIL_WARN_PERCENT is used.
// Never throws: the email that triggered it was sent.
async function warnIfEmailRunsLow() {
  try {
    const { email: u } = await usage();
    const today = new Date().toISOString();
    for (const [period, used, max, key] of [
      ['day', u.day, u.dailyLimit, `day:${today.slice(0, 10)}`],
      ['month', u.month, u.monthlyLimit, `month:${today.slice(0, 7)}`],
    ]) {
      if (!max || used * 100 < max * u.warnPercent) continue;
      const { rowsAffected } = await db.execute({ sql: 'INSERT OR IGNORE INTO email_alerts (period) VALUES (?)', args: [key] });
      if (!rowsAffected) continue; // already warned
      console.warn(`Emails running low: ${used} of ${max} used (${period}).`);
      for (const to of alertAddresses()) {
        await takeSmsSlot('email_warning', { phone: to });
        await sendEmail(to, warningEmail({ period, used, max, reservePercent: u.reservePercent }));
      }
    }
  } catch (err) {
    console.error('Email warning error:', err.message);
  }
}

// Sends a message to a participant and records the outcome; rethrows on failure. A message stopped by a limit is
// recorded only if it's one the person hasn't had yet: a blocked resend must not look like a lost message.
async function sendToParticipant(draw, participant, message, event, ip = null) {
  const { id, phone, draw_id: drawId } = participant;
  if (await isBlocked(drawId, phone)) throw new SmsLimitError();
  if (!isEmail(phone) && !smsOn(draw)) {
    await logSms(id, event, 'failed', 'SMS is off for this round.');
    throw new SmsOffError();
  }
  try {
    await takeSmsSlot(event, { phone, drawId, ip });
  } catch (err) {
    console.error('SMS not sent:', event, err.message);
    if (['invite', 'added', 'assignment'].includes(event)) await logSms(id, event, 'failed');
    throw err;
  }
  try {
    await deliver(phone, message);
  } catch (err) {
    console.error(isEmail(phone) ? 'Email error:' : 'SMS error:', err.code ?? '', err.message);
    // Twilio errors carry a numeric code (e.g. 21608 = trial account, unverified number).
    const reason = `${err.code ? `${err.code}: ` : ''}${err.message || 'Unknown error'}`.slice(0, 300);
    await logSms(id, event, 'failed', reason);
    throw err;
  }
  await logSms(id, event, 'sent');
}

// Over a limit, the answer is 429 ("not now"); SMS switched off is 409; any other failure is a 500.
const smsStatus = (err) => (err instanceof SmsLimitError ? 429 : err instanceof SmsOffError ? 409 : 500);

async function isBlocked(drawId, phone) {
  const { rows } = await db.execute({ sql: 'SELECT 1 FROM sms_blocks WHERE draw_id = ? AND phone = ?', args: [drawId, phone] });
  return rows.length > 0;
}

const invalidPhone = (res) => res.status(400).json({ error: 'Please check the phone number.', code: 'invalid_phone' });
const invalidAddress = (res, address) => (isEmail(address)
  ? res.status(400).json({ error: 'Please check the email address.', code: 'invalid_email' })
  : invalidPhone(res));
const smsOff = (res) => res.status(409).json({ error: 'Please use an email address.', code: 'sms_off' });

// The address in a request: an email address or a phone number, as `email` or `phone` (empty if neither).
const addressOf = (body) => normaliseAddress(String(body?.email || body?.phone || '').trim());

// App admins: users whose email is in ADMINS (comma-separated) and who have a verified phone on their account.
// They may log in with either. Nobody if ADMINS isn't set.
const isAdminUser = (user) => !!user?.email && !!user.phone && adminEmails().includes(user.email);
// Whether an address belongs to an app admin's account.
const isAdminAddress = async (address) => isAdminUser(await findUser(address));
// The admins' accounts, in the order of ADMINS (the release check texts the first one's phone).
async function adminUsers() {
  const emails = adminEmails();
  if (!emails.length) return [];
  const { rows } = await db.execute({
    sql: 'SELECT * FROM users WHERE email IN (SELECT value FROM json_each(?)) AND phone IS NOT NULL', args: [JSON.stringify(emails)],
  });
  return rows.sort((a, b) => emails.indexOf(a.email) - emails.indexOf(b.email));
}

// Test rounds print their messages instead of sending them. The live site gets a line built from the fields
// below, never from the message: names and numbers are masked, round titles and private links are left out.
function testLog(message, { event, roundId, participant, receiver, organiser, hasTitle, hasLink }) {
  if (!process.env.AWS_LAMBDA_FUNCTION_NAME && process.env.NODE_ENV !== 'production') {
    return console.log(`[TEST] ${message}`);
  }
  console.log(`[TEST] ${[
    `${event}: round ${Number(roundId)}`,
    `participant ${Number(participant.id)}`,
    `to ${maskName(participant.name)} (${maskAddress(participant.phone)})`,
    receiver !== undefined && `receiver ${maskName(receiver)}`,
    organiser !== undefined && `from ${maskName(organiser)}`,
    hasTitle && 'title [hidden]',
    hasLink && '[link hidden]',
  ].filter(Boolean).join(', ')}`);
}

async function ownsADraw(userId) {
  if (!userId) return false;
  const { rows } = await db.execute({ sql: 'SELECT 1 FROM draws WHERE owner_user_id = ? LIMIT 1', args: [userId] });
  return rows.length > 0;
}

async function isParticipantAnywhere(phone) {
  const { rows } = await db.execute({ sql: "SELECT 1 FROM participants WHERE phone = ? AND status <> 'declined' LIMIT 1", args: [phone] });
  return rows.length > 0;
}

// Whether a phone organises (as the round's address or its organiser's phone) or takes part in a round that may send SMS.
async function inSmsRound(phone) {
  const { rows } = await db.execute({
    sql: `SELECT 1 FROM draws d WHERE d.sms_allowed = 1 AND (d.owner_phone = ?
            OR d.owner_user_id IN (SELECT id FROM users WHERE phone = ?)
            OR EXISTS (SELECT 1 FROM participants p WHERE p.draw_id = d.id AND p.phone = ? AND p.status <> 'declined')) LIMIT 1`,
    args: [phone, phone, phone],
  });
  return rows.length > 0;
}

// Participant rows that should show a login-code SMS in their round's history (real rounds only).
async function participantIdsForLog(phone) {
  const { rows } = await db.execute({
    sql: "SELECT p.id FROM participants p JOIN draws d ON d.id = p.draw_id WHERE p.phone = ? AND p.status <> 'declined' AND d.is_test = 0",
    args: [phone],
  });
  return rows.map(r => Number(r.id));
}

// Sessions come in two kinds: a full login (a code, belongs to a user and covers all their rounds) and a
// link login (a link from a message, participantId set, covers only that participant's round).
// address: the address they logged in with. addresses: all of the user's addresses (empty for a link login).
async function getSession(req) {
  const sessionToken = req.cookies?.[OWNER_COOKIE_NAME];
  if (!sessionToken) return null;
  const { rows } = await db.execute({
    sql: `SELECT s.phone, s.participant_id, u.id AS user_id, s.created_at, u.email AS user_email, u.phone AS user_phone,
                 u.delete_after_days
          FROM owner_sessions s LEFT JOIN users u ON u.id = s.user_id
          WHERE s.token = ? AND s.created_at > datetime('now', '-28 days')`,
    args: [sessionToken],
  });
  if (!rows.length) return null;
  const row = rows[0];
  const participantId = row.participant_id == null ? null : Number(row.participant_id);
  // A full login whose user is gone (deleted) is no login.
  if (participantId === null && row.user_id == null) return null;
  return {
    address: row.phone,
    participantId,
    userId: participantId === null ? Number(row.user_id) : null,
    addresses: participantId === null ? [row.user_email, row.user_phone].filter(Boolean) : [],
    deleteAfterDays: row.delete_after_days == null ? null : Number(row.delete_after_days),
    endsAt: Date.parse(`${row.created_at.replace(' ', 'T')}Z`) + COOKIE_MAX_AGE, // created_at is UTC
  };
}

// A full login only; link logins never count as organiser or list access.
async function getLogin(req) {
  const s = await getSession(req);
  return s && s.participantId === null ? s : null;
}

const hasAddress = (login, address) => !!login && login.addresses.includes(address);
// An admin's email in ADMINS, logged in: an admin once their account has a phone too, until then asked to add it.
const loginIsAdminCandidate = (login) => !!login && login.addresses.some(a => adminEmails().includes(a));
const loginIsAdmin = (login) => loginIsAdminCandidate(login) && login.addresses.some(a => !isEmail(a));

// A readable hint for the start page: whether this browser is logged in, owns a round, or is an app admin,
// so the page shows the right form from the first moment instead of changing a moment later.
// It grants nothing: every request is still checked against the login cookie (sc_owner), which pages can't read.
// It ends when the login ends, so it doesn't outlive it. If it is ever wrong, the page corrects itself and the
// server clears it (GET /api/my-draws).
const HINT_COOKIE_NAME = 'sc_hint';
const setHint = (res, flags, endsAt = Date.now() + COOKIE_MAX_AGE) => res.cookie(HINT_COOKIE_NAME, flags.filter(Boolean).join('.'), {
  maxAge: Math.max(0, endsAt - Date.now()), sameSite: 'lax', secure: process.env.NODE_ENV === 'production',
});

// A full login (no participantId) logs in the user with that address, made if needed.
async function startSession(res, address, participantId = null, lang = null) {
  let userId = null;
  if (participantId === null) {
    const user = await userFor(address, lang);
    userId = user.id;
    await db.execute({
      sql: "UPDATE users SET last_login_at = datetime('now'), lang = COALESCE(?, lang) WHERE id = ?", args: [lang, userId],
    });
  }
  const sessionToken = nanoid(32);
  await db.execute({
    sql: 'INSERT INTO owner_sessions (phone, token, participant_id, user_id) VALUES (?, ?, ?, ?)',
    args: [address, sessionToken, participantId, userId],
  });
  res.cookie(OWNER_COOKIE_NAME, sessionToken, {
    maxAge: COOKIE_MAX_AGE,
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
  });
  if (participantId === null) setHint(res, ['in']);
}

// Page addresses: /draws (your list), /draws/<slug> (your side of a round), /draws/<slug>/admin (managing it).
const roundUrl = (slug) => `${BASE_URL}/draws/${slug}`;
// Join links work for a day. A round can have several, and each can be stopped.
const JOIN_LINK_MS = 24 * 60 * 60 * 1000;
const MAX_JOIN_LINKS = 20;

// The round behind a join link (with the link's id as link_id), or null if it is unknown, stopped or expired.
// Invite-only and drawn rounds can't be joined, so their permanent address works too: it only leads to "resend my
// invitation" or "already drawn".
async function drawByJoinLink(key, graceMs = 0) {
  const { rows } = await db.execute({
    sql: `SELECT d.*, l.id AS link_id FROM draws d JOIN join_links l ON l.draw_id = d.id
          WHERE l.hash = ? AND l.stopped = 0 AND (l.expires_at > ? OR d.drawn_at IS NOT NULL)`,
    args: [linkHash(key), new Date(Date.now() - graceMs).toISOString()],
  });
  if (rows[0]) return rows[0];
  const { rows: bySlug } = await db.execute({
    sql: "SELECT * FROM draws WHERE slug = ? AND (invite_mode = 'strict' OR drawn_at IS NOT NULL)", args: [key],
  });
  return bySlug[0] ?? null;
}

// Active links, the ones that sent codes to the most people first: that shows best if a link has leaked. Their addresses can't be shown again.
async function activeLinks(draw) {
  if (draw.invite_mode === 'strict' || draw.drawn_at) return [];
  const { rows } = await db.execute({
    sql: `SELECT id, number, name, expires_at, visits, joins, removed, ${linkCounts}
          FROM join_links WHERE draw_id = ? AND stopped = 0 AND expires_at > ? ORDER BY codes DESC, joins DESC, number DESC`,
    args: [draw.id, new Date().toISOString()],
  });
  return rows.map(l => ({ ...l }));
}

const linkExpired = (res) => res.status(404).json({ error: 'This link is no longer valid.', code: 'link_expired' });

const adminUrl = (slug) => `${BASE_URL}/draws/${slug}/admin`;

// Sign-in link sent by SMS. /r/ is a short alias of /draws/ (SMS with emoji allow only 70 chars per segment).
// The token sits after '#', so it never reaches servers, logs or link previews; the round page exchanges it
// for a cookie and removes it from the address bar.
const roundLink = (slug, token) => `${BASE_URL}/r/${slug}#k=${token}`;

// Local development only: print organiser login codes to the server console instead of texting them.
// The code never goes to the browser, so this can't be used to verify a phone you don't hold.
const devLogOtp = () => process.env.DEV_LOG_OTP === '1' && process.env.NODE_ENV !== 'production';
if (devLogOtp()) console.warn('⚠️  DEV_LOG_OTP is on: organiser login codes are logged, not texted. Never set this in production.');
const OWNER_OTP_MAX_ATTEMPTS = 5;

app.use(express.json());
app.use(cookieParser());
app.use(express.static(join(process.cwd(), 'public')));
// Pages for developing only, such as /dev/animations.html. Never on the live site: Netlify publishes public/ alone.
if (!process.env.AWS_LAMBDA_FUNCTION_NAME && process.env.NODE_ENV !== 'production') {
  app.use('/dev', express.static(join(process.cwd(), 'dev')));
  // Every picture the app ships, with its size and the files that use it, for /dev/graphics.html.
  app.get('/dev/graphics.json', async (req, res) => {
    const { readdir, stat } = await import('fs/promises');
    const root = join(process.cwd(), 'public');
    const all = (await readdir(root, { recursive: true })).filter(f => !f.startsWith('.'));
    const pictures = all.filter(f => /\.(png|webp|jpe?g|gif|svg|ico)$/i.test(f)).sort();
    const code = await Promise.all(all.filter(f => /\.(html|js|css|webmanifest)$/.test(f))
      .map(async f => [f, await readFile(join(root, f), 'utf8')]));
    // The server code builds some picture addresses too (the share pictures).
    const srcDir = join(process.cwd(), 'src');
    code.push(...await Promise.all((await readdir(srcDir)).filter(f => f.endsWith('.js'))
      .map(async f => [`src/${f}`, await readFile(join(srcDir, f), 'utf8')])));
    // Names built in code, such as the reveal film's name built from santa: each becomes a pattern. A choice like
    // x ? '-woman' : '' keeps its two options; anything else stands for one word with dashes.
    // A leading ${BASE_URL} or ${dir} is dropped, so the pattern matches the end of the path.
    // A pattern can match more than the code ever builds, so the page says "may be built".
    const quote = s => s.replace(/[.*+?^()|[\]\\]/g, '\\$&');
    const slot = /\$\{[^}]*\}/;
    const built = code.flatMap(([name, text]) =>
      [...text.matchAll(/(?:[\w\-./]|\$\{[^}]*\})*\$\{[^}]*\}(?:[\w\-./]|\$\{[^}]*\})*\.(?:png|webp|jpe?g|gif|svg)\b/g)].map(([raw]) => {
        const pattern = raw.replace(/^(?:\$\{[^}]*\})?\/*/, '').split(new RegExp(`(${slot.source})`)).map(part => {
          if (!slot.test(part)) return quote(part);
          const options = part.match(/\?\s*'([^']*)'\s*:\s*'([^']*)'/);
          return options ? `(?:${options.slice(1).map(quote).join('|')})` : '[\\w-]+';
        }).join('');
        return { name, pattern: raw.replace(/\$\{[^}]*\}/g, '…'), re: new RegExp(`(?:^|/)${pattern}$`) };
      }));
    res.json(await Promise.all(pictures.map(async f => ({
      file: f,
      bytes: (await stat(join(root, f))).size,
      usedIn: code.filter(([, text]) => text.includes(f.split('/').pop()) || text.includes('/' + f)).map(([name]) => name),
      builtIn: [...new Map(built.filter(b => b.re.test(f)).map(({ name, pattern }) => [name, { name, pattern }])).values()],
    }))));
  });
}

const minParticipants = (draw) => (draw.is_test ? 2 : 3);

// Draws a round: saves the assignments and texts everyone. Used by the organiser's button and by auto-draw.
// `auto` draws only if auto-draw is still on and nobody is pending at the moment of saving.
async function runDraw(draw, { auto = false } = {}) {
  if (draw.drawn_at) return { status: 409, error: 'Draw already completed.' };

  const { rows: participants } = await db.execute({
    sql: "SELECT * FROM participants WHERE draw_id = ? AND status = 'confirmed'",
    args: [draw.id],
  });
  const min = minParticipants(draw);
  if (participants.length < min) return { status: 400, error: `Need at least ${min} confirmed participants.` };

  const result = drawAssignments(participants);
  if (!result || !isValidDraw(participants, result)) return { status: 500, error: 'Could not find a valid draw. Try again.' };

  // Two draws may run at once (e.g. the last two people confirm together). Every statement carries the
  // same condition inside one write transaction, so only the first one saves anything.
  const open = `EXISTS (SELECT 1 FROM draws d WHERE d.id = ? AND d.drawn_at IS NULL${auto
    ? ` AND d.auto_draw = 1
        AND NOT EXISTS (SELECT 1 FROM participants p WHERE p.draw_id = d.id AND p.status <> 'confirmed')
        AND (SELECT COUNT(*) FROM participants p WHERE p.draw_id = d.id) = ${participants.length}`
    : ''})`;
  const stmts = result.map(({ giverId, receiverId }) => ({
    sql: `INSERT INTO assignments (draw_id, giver_id, receiver_id) SELECT ?, ?, ? WHERE ${open}`,
    args: [draw.id, giverId, receiverId, draw.id],
  }));
  stmts.push({ sql: `UPDATE draws SET drawn_at = datetime('now') WHERE id = ? AND ${open}`, args: [draw.id, draw.id] });
  const saved = await db.batch(stmts, 'write');
  if (!saved[saved.length - 1].rowsAffected) return { status: 409, error: 'Draw already completed.' };
  await db.execute({ sql: 'DELETE FROM join_issues WHERE draw_id = ?', args: [draw.id] })
    .catch(err => console.error('join_issues error:', err.message)); // the draw is saved, so its SMS must still go out

  const participantMap = Object.fromEntries(participants.map(p => [p.id, p]));
  const errors = [];
  const testResults = [];

  await Promise.allSettled(result.map(async ({ giverId, receiverId }) => {
    const giver = participantMap[giverId];
    const receiver = participantMap[receiverId];
    const viewUrl = `${BASE_URL}/view/${giver.token}`;
    const msg = messages.assignment(draw, roundLink(draw.slug, giver.token), giver.lang);

    if (draw.is_test) {
      testResults.push({ giver: giver.name, receiver: receiver.name, viewUrl });
      testLog(`Message to ${giver.name} (${giver.phone}): ${isEmail(giver.phone) ? msg.email.text : msg.sms}`,
        { event: 'assignment', roundId: draw.id, participant: giver, receiver: receiver.name, hasLink: true });
    } else {
      try {
        await sendToParticipant(draw, giver, msg, 'assignment');
      } catch (err) {
        errors.push({ id: giver.id, name: giver.name, error: err.message });
      }
    }
  }));

  return { status: 200, success: true, smsFailed: errors, testLog: draw.is_test ? testResults : undefined };
}

// Draws if the round is invite-only, auto-draw is on and everyone has confirmed. Returns whether it drew.
// Called only after someone newly confirms. Never throws: confirming must succeed even if the draw doesn't.
async function maybeAutoDraw(drawId) {
  try {
    const { rows } = await db.execute({
      sql: `SELECT * FROM draws WHERE id = ? AND invite_mode = 'strict' AND auto_draw = 1 AND drawn_at IS NULL
            AND NOT EXISTS (SELECT 1 FROM participants WHERE draw_id = draws.id AND status <> 'confirmed')`,
      args: [drawId],
    });
    return rows.length > 0 && (await runDraw(rows[0], { auto: true })).status === 200;
  } catch (err) {
    console.error('Auto-draw error:', err.message);
    return false;
  }
}

// ── Draws ──────────────────────────────────────────────────────────────────

// The passphrase decides who may make a round. Wrong tries are limited (10 an hour per address, 50 a day
// for the whole app), so it can't be found by trying many, and it is compared in constant time.
// Returns 'ok' (or no passphrase is set), 'wrong' or 'locked'. An empty passphrase is not counted as a try.
const PASSPHRASE_TRIES_PER_HOUR = 10, PASSPHRASE_TRIES_PER_DAY = 50;
export async function passphraseCheck(req, given) {
  const secret = process.env.CREATION_SECRET;
  if (!secret) return 'ok';
  const ip = clientIp(req);
  await db.execute("DELETE FROM passphrase_tries WHERE created_at < datetime('now', '-1 day')");
  const { rows: [n] } = await db.execute({
    sql: `SELECT COALESCE(SUM(ip = ? AND created_at > datetime('now', '-1 hour')), 0) AS mine, COUNT(*) AS everyone
          FROM passphrase_tries`,
    args: [ip],
  });
  if (Number(n.mine) >= PASSPHRASE_TRIES_PER_HOUR || Number(n.everyone) >= PASSPHRASE_TRIES_PER_DAY) return 'locked';
  const hash = (v) => createHash('sha256').update(String(v)).digest();
  if (typeof given === 'string' && given && timingSafeEqual(hash(given), hash(secret))) return 'ok';
  if (given) await db.execute({ sql: 'INSERT INTO passphrase_tries (ip) VALUES (?)', args: [ip] });
  return 'wrong';
}
const passphraseRefused = (res, pass) => pass === 'locked'
  ? res.status(429).json({ error: 'Too many wrong passphrases. Please try again in an hour.', code: 'passphrase_tries' })
  : res.status(403).json({ error: 'Invalid passphrase.' });

// Names go into SMS, so the server keeps them as short as the forms do (round 60, people 40) and on one line:
// a long name would turn one SMS into many paid parts. Counted in characters, so an emoji is never cut in half.
export const cleanName = (value, max) =>
  typeof value === 'string' ? [...value.replace(/\s+/g, ' ').trim()].slice(0, max).join('').trim() : '';

app.post('/api/draws', async (req, res) => {
  const { isTest, inviteMode, autoDraw, creationSecret } = req.body;
  const name = cleanName(req.body.name, 60), ownerName = cleanName(req.body.ownerName, 40);
  const login = await getLogin(req);
  // Every round has a verified owner; that login is the organiser's admin access.
  if (!login) return res.status(401).json({ error: 'Please verify your phone number first.' });
  // Verified organisers who already own a draw were let in by the passphrase once; don't ask again.
  if (!(await ownsADraw(login.userId))) {
    const pass = await passphraseCheck(req, creationSecret);
    if (pass !== 'ok') return passphraseRefused(res, pass);
  }
  if (!name?.trim() || !ownerName?.trim()) {
    return res.status(400).json({ error: 'Name and owner name are required.' });
  }
  if (isTest && !loginIsAdmin(login)) return res.status(403).json({ error: 'Only app admins can create test rounds.' });
  const slug = nanoid(8).toLowerCase();
  const adminToken = nanoid(32);
  const mode = inviteMode === 'strict' ? 'strict' : 'relaxed';
  await db.execute({
    sql: `INSERT INTO draws (name, slug, admin_token, owner_name, is_test, invite_mode, owner_phone, owner_user_id, auto_draw, has_join_links)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
    args: [name.trim(), slug, adminToken, ownerName.trim(), isTest ? 1 : 0, mode, login.address, login.userId,
      mode === 'strict' && autoDraw === true ? 1 : 0],
  });
  res.json({
    adminUrl: adminUrl(slug),
    adminToken,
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

  const { rows: joinIssues } = await db.execute({
    sql: 'SELECT id, name, phone, reason, created_at FROM join_issues WHERE draw_id = ? ORDER BY created_at DESC, id DESC', args: [draw.id],
  });

  const login = await getLogin(req);
  const mine = login && draw.drawn_at
    ? participants.find(p => hasAddress(login, p.phone) && p.status === 'confirmed')
    : null;
  // An organiser who takes part sees their own match right after the draw, as on their own page.
  let myReceiver = null;
  if (mine) {
    const { rows: own } = await db.execute({
      sql: 'SELECT r.name FROM assignments a JOIN participants r ON a.receiver_id = r.id WHERE a.giver_id = ?', args: [mine.id],
    });
    myReceiver = own[0]?.name ?? null;
  }

  let testResults = null;
  if (draw.is_test && draw.drawn_at) {
    const { rows: assignments } = await db.execute({
      sql: `SELECT g.name AS giver, r.name AS receiver, g.token AS giver_token
            FROM assignments a
            JOIN participants g ON a.giver_id = g.id
            JOIN participants r ON a.receiver_id = r.id
            WHERE a.draw_id = ?`,
      args: [draw.id],
    });
    testResults = assignments.map(a => ({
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
    autoDraw: !!draw.auto_draw,
    drawnAt: draw.drawn_at,
    endDate: draw.end_date,
    reminders: !!draw.reminders,
    joinLinks: await activeLinks(draw),
    participants: participants.map(p => ({ id: p.id, name: p.name, phone: p.phone, status: p.status, joined_at: p.joined_at, smsLog: smsLogByParticipant[p.id] || [] })),
    joinIssues: draw.drawn_at ? [] : joinIssues.map(i => ({ ...i })),
    testLog: testResults,
    // sms: whether this round sends SMS now; smsAllowed: its own switch, which app admins can change.
    sms: smsOn(draw),
    smsAllowed: !!draw.sms_allowed,
    smsEnabled: smsEnabled(),
    isAppAdmin: loginIsAdmin(login),
    loggedIn: !!login,
    // Starting the round again: for its organiser, once drawn. againSms: whether the new round could send SMS.
    canStartAgain: !!draw.drawn_at && ownsRound(login, draw),
    againSms: newRoundSms(login, draw),
    // Whose row is the organiser's own: they are in at once in a new round.
    myIds: login ? participants.filter(p => hasAddress(login, p.phone)).map(p => p.id) : [],
    myViewUrl: mine ? roundUrl(draw.slug) : null,
    myName: mine?.name ?? null,
    myReceiver,
  });
});

const ownsRound = (login, draw) => !!login && Number(draw.owner_user_id) === login.userId;
// SMS costs money and only app admins switch it on, so a new round keeps the switch only for them.
const newRoundSms = (login, draw) => smsOn(draw) && loginIsAdmin(login);

// A new round with the people of a drawn one. Everyone is invited again and takes part by accepting; the organiser
// is in at once. People who declined are left out, and so is anyone who can't be sent an invitation.
app.post('/api/admin/:token/again', async (req, res) => {
  const { rows } = await db.execute({ sql: 'SELECT * FROM draws WHERE admin_token = ?', args: [req.params.token] });
  if (!rows.length) return res.status(404).json({ error: 'Draw not found.' });
  const old = rows[0];
  const login = await getLogin(req);
  if (!ownsRound(login, old)) return res.status(403).json({ error: 'Only the organiser can manage this draw.' });
  if (!old.drawn_at) return res.status(409).json({ error: 'This round has not been drawn yet.' });
  if (old.is_test && !loginIsAdmin(login)) return res.status(403).json({ error: 'Only app admins can create test rounds.' });
  const name = cleanName(req.body.name, 60);
  if (!name) return res.status(400).json({ error: 'Name is required.' });

  const ids = new Set((Array.isArray(req.body.participants) ? req.body.participants : []).map(Number));
  const { rows: people } = await db.execute({
    sql: "SELECT * FROM participants WHERE draw_id = ? AND status <> 'declined' ORDER BY joined_at ASC, id ASC", args: [old.id],
  });
  const chosen = people.filter(p => ids.has(Number(p.id)));
  const sms = newRoundSms(login, old);
  const copied = chosen.filter(p => old.is_test || hasAddress(login, p.phone) || isEmail(p.phone) || sms);
  if (!copied.length) return res.status(400).json({ error: 'Choose at least one person.' });

  const slug = nanoid(8).toLowerCase();
  const adminToken = nanoid(32);
  await db.batch([
    { sql: `INSERT INTO draws (name, slug, admin_token, owner_name, is_test, invite_mode, owner_phone, owner_user_id, has_join_links, sms_allowed)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
      args: [name, slug, adminToken, old.owner_name, old.is_test, old.invite_mode, login.address, login.userId, sms ? 1 : 0] },
    ...copied.map(p => {
      const me = hasAddress(login, p.phone);
      return {
        sql: `INSERT INTO participants (draw_id, name, phone, token, invite_token, status, token_expires_at, lang, invited_again, reminder_days)
              SELECT id, ?, ?, ?, ?, ?, ?, ?, ?, ? FROM draws WHERE slug = ?`,
        args: [p.name, p.phone, nanoid(32), me ? null : nanoid(32), me ? 'confirmed' : 'pending', tokenExpiry(), p.lang, me ? 0 : 1, p.reminder_days, slug],
      };
    }),
  ], 'write');

  const { rows: [draw] } = await db.execute({ sql: 'SELECT * FROM draws WHERE slug = ?', args: [slug] });
  const { rows: invited } = await db.execute({
    sql: "SELECT * FROM participants WHERE draw_id = ? AND status = 'pending'", args: [draw.id],
  });
  // A failed invitation shows on the new round's page, where it can be sent again.
  await Promise.allSettled(invited.map(async p => {
    const acceptUrl = roundLink(slug, p.token);
    const message = messages.invite(draw, acceptUrl, p.lang, true);
    if (draw.is_test) {
      testLog(`Invite SMS to ${p.name} (${p.phone}): ${message.sms}`,
        { event: 'invite', roundId: draw.id, participant: p, organiser: draw.owner_name, hasTitle: true, hasLink: true });
    } else {
      await sendToParticipant(draw, p, message, 'invite');
    }
  }));
  res.json({ adminUrl: adminUrl(slug), adminToken });
});

// Owner adds a participant
app.post('/api/admin/:token/participants', async (req, res) => {
  const { rows } = await db.execute({ sql: 'SELECT * FROM draws WHERE admin_token = ?', args: [req.params.token] });
  if (!rows.length) return res.status(404).json({ error: 'Draw not found.' });
  const draw = rows[0];
  if (draw.drawn_at) return res.status(409).json({ error: 'Draw already completed.' });

  const normalised = addressOf(req.body);
  const name = cleanName(req.body.name, 40);
  if (!name?.trim() || !normalised) {
    return res.status(400).json({ error: 'Name and phone number are required.' });
  }
  if (!isValidAddress(normalised)) return invalidAddress(res, normalised);
  if (!isEmail(normalised) && !smsOn(draw) && !draw.is_test) return smsOff(res);
  // Someone the organiser adds gets the organiser's language until they use the site themselves.
  const lang = cleanLang(req.body.lang);

  if (!draw.is_test) {
    const { rows: existing } = await db.execute({
      sql: 'SELECT id FROM participants WHERE draw_id = ? AND phone = ?',
      args: [draw.id, normalised],
    });
    if (existing.length) return res.status(409).json({ error: 'This phone number is already registered.' });
  }

  await clearJoinIssue(draw.id, normalised);
  const participantToken = nanoid(32);
  const expiry = tokenExpiry();

  // Everyone proves their number by accepting through the link in their SMS. Test rounds send none.
  if (draw.invite_mode === 'strict' || !draw.is_test) {
    const blocked = await isBlocked(draw.id, normalised);
    const invToken = nanoid(32);
    const insertResult = await db.execute({
      sql: 'INSERT INTO participants (draw_id, name, phone, token, invite_token, status, token_expires_at, lang) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      args: [draw.id, name.trim(), normalised, participantToken, invToken, blocked ? 'declined' : 'pending', expiry, lang],
    });
    const newId = Number(insertResult.lastInsertRowid);
    const acceptUrl = roundLink(draw.slug, participantToken);
    let smsFailed = false;
    if (draw.is_test) {
      testLog(`Invite SMS to ${name} (${normalised}): ${inviteMessage(draw.owner_name, draw.name, acceptUrl)}`,
        { event: 'invite', roundId: draw.id, participant: { id: newId, name, phone: normalised }, organiser: draw.owner_name, hasTitle: true, hasLink: true });
    } else {
      try { await sendToParticipant(draw, { id: newId, phone: normalised, draw_id: draw.id }, messages.invite(draw, acceptUrl, lang), 'invite'); }
      catch { smsFailed = true; }
    }
    res.json({ success: true, status: blocked ? 'declined' : 'pending', smsFailed });
  } else {
    const { lastInsertRowid } = await db.execute({
      sql: 'INSERT INTO participants (draw_id, name, phone, token, status, token_expires_at, lang) VALUES (?, ?, ?, ?, ?, ?, ?)',
      args: [draw.id, name.trim(), normalised, participantToken, 'confirmed', expiry, lang],
    });
    testLog(`Added SMS to ${name} (${normalised}): ${addedMessage(draw.owner_name, draw.name)}`,
      { event: 'added', roundId: draw.id, participant: { id: lastInsertRowid, name, phone: normalised }, organiser: draw.owner_name, hasTitle: true });
    res.json({ success: true, status: 'confirmed', smsFailed: false });
  }
});

app.delete('/api/admin/:token/participants/:id', async (req, res) => {
  const { rows } = await db.execute({ sql: 'SELECT * FROM draws WHERE admin_token = ?', args: [req.params.token] });
  if (!rows.length) return res.status(404).json({ error: 'Draw not found.' });
  const draw = rows[0];
  if (draw.drawn_at) return res.status(409).json({ error: 'Draw already completed.' });

  const joinedWith = '(SELECT link_id FROM participants WHERE id = ? AND draw_id = ?)';
  const [link] = await db.batch([
    { sql: `SELECT id, number, name FROM join_links WHERE id = ${joinedWith} AND stopped = 0 AND expires_at > ?`,
      args: [req.params.id, draw.id, new Date().toISOString()] },
    { sql: `UPDATE join_links SET removed = removed + 1 WHERE id = ${joinedWith}`, args: [req.params.id, draw.id] },
    { sql: 'DELETE FROM otps WHERE participant_id = ?', args: [req.params.id] },
    { sql: 'DELETE FROM sms_log WHERE participant_id IN (SELECT id FROM participants WHERE id = ? AND draw_id = ?)', args: [req.params.id, draw.id] },
    { sql: 'DELETE FROM participants WHERE id = ? AND draw_id = ?', args: [req.params.id, draw.id] },
  ], 'write');
  // Never auto-draws, even if this was the last pending person: only a new confirmation does.
  // link: the one they joined with, if it still works
  res.json({ success: true, link: link.rows[0] ? { ...link.rows[0] } : null });
});

app.delete('/api/admin/:token/join-issues/:id', async (req, res) => {
  const { rows } = await db.execute({ sql: 'SELECT id FROM draws WHERE admin_token = ?', args: [req.params.token] });
  if (!rows.length) return res.status(404).json({ error: 'Draw not found.' });
  await db.execute({ sql: 'DELETE FROM join_issues WHERE id = ? AND draw_id = ?', args: [req.params.id, rows[0].id] });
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

  const viewUrl = roundLink(draw.slug, p.token);
  if (draw.is_test) {
    testLog(`Resend assignment to ${p.name}: ${assignmentMessage(draw.name, viewUrl)}`,
      { event: 'resend assignment', roundId: draw.id, participant: p, receiver: p.receiver_name, hasLink: true });
  } else {
    try { await sendToParticipant(draw, p, messages.assignment(draw, viewUrl, p.lang), 'assignment_resent'); }
    catch (err) { return res.status(smsStatus(err)).json({ error: 'Could not send the message.', code: 'send_failed' }); }
  }
  res.json({ success: true });
});

app.post('/api/admin/:token/participants/:id/resend', async (req, res) => {
  const { rows } = await db.execute({ sql: 'SELECT * FROM draws WHERE admin_token = ?', args: [req.params.token] });
  if (!rows.length) return res.status(404).json({ error: 'Draw not found.' });
  const draw = rows[0];
  if (draw.drawn_at) return res.status(409).json({ error: 'Draw already completed.' });

  const { rows: pRows } = await db.execute({
    sql: "SELECT * FROM participants WHERE id = ? AND draw_id = ? AND status = 'pending'",
    args: [req.params.id, draw.id],
  });
  if (!pRows.length) return res.status(404).json({ error: 'Pending participant not found.' });
  const participant = pRows[0];

  const acceptUrl = roundLink(draw.slug, participant.token);
  if (draw.is_test) {
    testLog(`Resend invite to ${participant.name} (${participant.phone}): ${inviteMessage(draw.owner_name, draw.name, acceptUrl, !!participant.invited_again)}`,
      { event: 'resend invite', roundId: draw.id, participant, organiser: draw.owner_name, hasTitle: true, hasLink: true });
  } else {
    try { await sendToParticipant(draw, participant, messages.invite(draw, acceptUrl, participant.lang, participant.invited_again), 'invite_resent'); }
    catch (err) { return res.status(smsStatus(err)).json({ error: 'Could not send the message.', code: 'send_failed' }); }
  }
  res.json({ success: true });
});

// Turn auto-draw on or off. This never draws by itself: if everyone has confirmed already, it is refused
// (checked in the same statement, as the organiser's page may be out of date).
// Creates a join link. This answer is the only time its address is shown.
app.post('/api/admin/:token/join-links', async (req, res) => {
  const { rows } = await db.execute({
    sql: "SELECT id FROM draws WHERE admin_token = ? AND invite_mode <> 'strict' AND drawn_at IS NULL", args: [req.params.token],
  });
  if (!rows.length) return res.status(404).json({ error: 'Draw not found.' });
  const id = rows[0].id;
  const name = cleanName(req.body.name, 40);
  const code = nanoid(16);
  const now = Date.now();
  const expiresAt = new Date(now + JOIN_LINK_MS).toISOString();
  const { rowsAffected, lastInsertRowid } = await db.execute({
    sql: `INSERT INTO join_links (draw_id, number, name, hash, expires_at)
          SELECT ?, (SELECT COALESCE(MAX(number), 0) + 1 FROM join_links WHERE draw_id = ?), ?, ?, ?
          WHERE (SELECT COUNT(*) FROM join_links WHERE draw_id = ? AND stopped = 0 AND expires_at > ?) < ?`,
    args: [id, id, name, linkHash(code), expiresAt, id, new Date(now).toISOString(), MAX_JOIN_LINKS],
  });
  if (!rowsAffected) return res.status(409).json({ error: 'Too many active links.', code: 'too_many_links' });
  res.json({ id: Number(lastInsertRowid), url: `${BASE_URL}/join/${code}`, expiresAt });
});

// Stops one link, or all of them. People already in the round stay.
app.delete(['/api/admin/:token/join-links/:id', '/api/admin/:token/join-links'], async (req, res) => {
  const { rows } = await db.execute({ sql: 'SELECT id FROM draws WHERE admin_token = ?', args: [req.params.token] });
  if (!rows.length) return res.status(404).json({ error: 'Draw not found.' });
  const one = req.params.id !== undefined;
  await db.execute({
    sql: `UPDATE join_links SET stopped = 1 WHERE draw_id = ?${one ? ' AND id = ?' : ''}`,
    args: one ? [rows[0].id, req.params.id] : [rows[0].id],
  });
  res.json({ success: true });
});

app.post('/api/admin/:token/auto-draw', async (req, res) => {
  const { rows } = await db.execute({ sql: 'SELECT * FROM draws WHERE admin_token = ?', args: [req.params.token] });
  if (!rows.length) return res.status(404).json({ error: 'Draw not found.' });
  const draw = rows[0];
  if (draw.drawn_at) return res.status(409).json({ error: 'Draw already completed.' });
  if (draw.invite_mode !== 'strict') return res.status(400).json({ error: 'Only available in strict mode.' });
  const { enabled } = req.body;
  if (typeof enabled !== 'boolean') return res.status(400).json({ error: 'enabled must be true or false.' });

  if (!enabled) {
    await db.execute({ sql: 'UPDATE draws SET auto_draw = 0 WHERE id = ?', args: [draw.id] });
    return res.json({ success: true, autoDraw: false });
  }
  const { rowsAffected } = await db.execute({
    sql: `UPDATE draws SET auto_draw = 1 WHERE id = ? AND drawn_at IS NULL AND (
            EXISTS (SELECT 1 FROM participants WHERE draw_id = draws.id AND status <> 'confirmed')
            OR (SELECT COUNT(*) FROM participants WHERE draw_id = draws.id) < ?)`,
    args: [draw.id, minParticipants(draw)],
  });
  if (!rowsAffected) return res.status(409).json({ error: 'Everyone has already confirmed.', allConfirmed: true });
  res.json({ success: true, autoDraw: true });
});

// Whether the site sends SMS at all, so the login form only suggests a phone number where it can work.
app.get('/api/features', (req, res) => {
  res.json({ sms: smsEnabled() });
});

// How much of the email and SMS limits is used, for the app admins' view.
app.get('/api/app-admin/usage', async (req, res) => {
  if (!loginIsAdmin(await getLogin(req))) return res.status(403).json({ error: 'Only app admins can see this.' });
  res.json({ ...(await usage()), smsEnabled: smsEnabled() });
});

// App admins switch SMS on or off for a round. Turning it off doesn't touch anyone already in the round:
// their messages fail and the organiser sees that, as with any failed SMS.
app.post('/api/admin/:token/sms', async (req, res) => {
  if (!loginIsAdmin(await getLogin(req))) return res.status(403).json({ error: 'Only app admins can change this.' });
  const { allowed } = req.body;
  if (typeof allowed !== 'boolean') return res.status(400).json({ error: 'allowed must be true or false.' });
  const { rowsAffected } = await db.execute({
    sql: 'UPDATE draws SET sms_allowed = ? WHERE admin_token = ?', args: [allowed ? 1 : 0, req.params.token],
  });
  if (!rowsAffected) return res.status(404).json({ error: 'Draw not found.' });
  res.json({ success: true, smsAllowed: allowed });
});

// The date all giving should be done; null removes it. Can be changed before and after the draw.
app.post('/api/admin/:token/end-date', async (req, res) => {
  const { endDate } = req.body;
  if (endDate !== null && !isValidEndDate(endDate)) {
    return res.status(400).json({ error: 'Choose a date in the next 13 months.', code: 'invalid_end_date' });
  }
  const { rowsAffected } = await db.execute({
    sql: 'UPDATE draws SET end_date = ? WHERE admin_token = ?', args: [endDate, req.params.token],
  });
  if (!rowsAffected) return res.status(404).json({ error: 'Draw not found.' });
  res.json({ success: true, endDate });
});

// Whether the round's people are reminded before its end date.
app.post('/api/admin/:token/reminders', async (req, res) => {
  const { enabled } = req.body;
  if (typeof enabled !== 'boolean') return res.status(400).json({ error: 'enabled must be true or false.' });
  const { rowsAffected } = await db.execute({
    sql: 'UPDATE draws SET reminders = ? WHERE admin_token = ?', args: [enabled ? 1 : 0, req.params.token],
  });
  if (!rowsAffected) return res.status(404).json({ error: 'Draw not found.' });
  res.json({ success: true, reminders: enabled });
});

app.post('/api/admin/:token/draw', async (req, res) => {
  const { rows } = await db.execute({ sql: 'SELECT * FROM draws WHERE admin_token = ?', args: [req.params.token] });
  if (!rows.length) return res.status(404).json({ error: 'Draw not found.' });
  const { status, ...body } = await runDraw(rows[0]);
  res.status(status).json(body);
});

// Sends the reminders due today. Run once a day (api/reminders.js). Returns how many went out.
export async function sendReminders(now = new Date()) {
  const { rows } = await db.execute({
    sql: `SELECT p.id, p.draw_id, p.phone, p.token, p.token_expires_at, p.lang, p.reminder_days,
                 d.name, d.slug, d.owner_name, d.end_date, d.drawn_at, d.sms_allowed
          FROM participants p JOIN draws d ON d.id = p.draw_id
          WHERE p.status = 'confirmed' AND d.reminders = 1 AND d.is_test = 0 AND d.drawn_at IS NOT NULL AND d.end_date > ?`,
    args: [today(now)],
  });
  const due = rows
    .map(p => ({ p, days: dueReminder({ endDate: p.end_date, drawnAt: p.drawn_at, days: reminderDays(p.reminder_days), now }) }))
    .filter(({ p, days }) => days && (isEmail(p.phone) || smsOn(p)));

  let sent = 0;
  const send = async ({ p, days }) => {
    // Noted before sending, so a second run can't send it twice; taken back if it didn't go out.
    const key = [p.id, p.end_date, days];
    const { rowsAffected } = await db.execute({ sql: 'INSERT OR IGNORE INTO reminders_sent (participant_id, end_date, days) VALUES (?, ?, ?)', args: key });
    if (!rowsAffected) return;
    // Links last a year from joining; the one in the reminder must work until a month after the end date.
    const until = new Date(Date.parse(`${p.end_date}T00:00:00Z`) + 30 * 24 * 60 * 60 * 1000).toISOString();
    if (p.token_expires_at < until) await db.execute({ sql: 'UPDATE participants SET token_expires_at = ? WHERE id = ?', args: [until, p.id] });
    try {
      await sendToParticipant(p, p, messages.reminder(p, roundLink(p.slug, p.token), p.lang), 'reminder');
      sent++;
    } catch (err) {
      await db.execute({ sql: 'DELETE FROM reminders_sent WHERE participant_id = ? AND end_date = ? AND days = ?', args: key });
    }
  };
  // A few at a time: quick enough for a scheduled function, without running into Resend's rate limit.
  for (let i = 0; i < due.length; i += 4) await Promise.all(due.slice(i, i + 4).map(send));
  return sent;
}

// ── Participants / Join ────────────────────────────────────────────────────

// :slug in these routes is the last part of the join link.
const PREVIEW_BOT = /(?<!cu)bot|crawl|spider|preview|externalhit|^whatsapp/i; // Cubot makes phones

app.get('/api/draws/:slug', async (req, res) => {
  const draw = await drawByJoinLink(req.params.slug);
  if (!draw) return linkExpired(res);
  // Chat apps that open a link to preview it are not visitors.
  if (draw.link_id && !PREVIEW_BOT.test(req.headers['user-agent'] ?? '')) {
    await db.execute({ sql: 'UPDATE join_links SET visits = visits + 1 WHERE id = ?', args: [draw.link_id] });
  }
  const { name, slug, owner_name, is_test, invite_mode, drawn_at } = draw;
  res.json({ name, slug, owner_name, is_test, invite_mode, drawn_at, sms: smsOn(draw) });
});

app.get('/api/draws/:slug/participants', async (req, res) => {
  const draw = await drawByJoinLink(req.params.slug);
  if (!draw) return linkExpired(res);
  const { rows } = await db.execute({
    sql: "SELECT name FROM participants WHERE draw_id = ? AND status = 'confirmed' ORDER BY joined_at ASC",
    args: [draw.id],
  });
  res.json(rows.map(p => p.name));
});

app.post('/api/draws/:slug/check-invite', async (req, res) => {
  const draw = await drawByJoinLink(req.params.slug);
  if (!draw) return linkExpired(res);
  if (draw.invite_mode !== 'strict') return res.status(400).json({ error: 'Not a strict-mode draw.' });

  const normalised = addressOf(req.body);
  if (!normalised) return res.status(400).json({ error: 'Phone required.' });
  if (!isValidAddress(normalised)) return invalidAddress(res, normalised);

  const { rows } = await db.execute({
    sql: 'SELECT * FROM participants WHERE draw_id = ? AND phone = ?',
    args: [draw.id, normalised],
  });
  if (!rows.length || rows[0].status === 'declined') return res.json({ status: 'not_found' });
  const participant = rows[0];

  if (draw.drawn_at) return res.json({ status: 'drawn' });
  if (participant.status === 'confirmed') return res.json({ status: 'confirmed' });

  const acceptUrl = roundLink(draw.slug, participant.token);
  if (draw.is_test) {
    testLog(`check-invite resend to ${participant.name} (${normalised}): ${inviteMessage(draw.owner_name, draw.name, acceptUrl)}`,
      { event: 'resend invite (check-invite)', roundId: draw.id, participant, organiser: draw.owner_name, hasTitle: true, hasLink: true });
  } else {
    try { await sendToParticipant(draw, participant, messages.invite(draw, acceptUrl, participant.lang, participant.invited_again), 'check_invite', clientIp(req)); }
    catch (err) { return res.status(smsStatus(err)).json({ error: 'Could not send the message.', code: 'send_failed' }); }
  }
  return res.json({ status: 'sent' });
});

// Joining by link takes two steps: ask for a code, then join with it. The code proves the number is theirs.
async function joinChecks(req, res, graceMs = 0) {
  const draw = await drawByJoinLink(req.params.slug, graceMs);
  if (!draw) return void linkExpired(res);
  if (draw.drawn_at) return void res.status(409).json({ error: 'This draw has already happened.' });
  if (draw.invite_mode === 'strict') return void res.status(403).json({ error: 'This draw is by invitation only.' });

  const normalised = addressOf(req.body);
  const name = cleanName(req.body.name, 40);
  if (!name?.trim() || !normalised) return void res.status(400).json({ error: 'Name and phone number are required.' });
  if (!isValidAddress(normalised)) return void invalidAddress(res, normalised);
  const login = await getLogin(req);
  const needsSms = !isEmail(normalised) && !draw.is_test && !hasAddress(login, normalised);
  if (needsSms && !smsOn(draw)) return void smsOff(res);

  let existing = null;
  if (!draw.is_test) {
    const { rows } = await db.execute({
      sql: "SELECT * FROM participants WHERE draw_id = ? AND phone = ? ORDER BY CASE status WHEN 'confirmed' THEN 0 ELSE 1 END",
      args: [draw.id, normalised],
    });
    existing = rows[0] ?? null;
    if (existing?.status === 'confirmed') return void res.status(409).json({ error: 'This phone number is already registered.' });
  }
  const needsCode = !draw.is_test && !hasAddress(login, normalised);
  return { draw, name: name.trim(), phone: normalised, existing, needsCode, lang: cleanLang(req.body.lang) };
}

// Shows the organiser who got stuck. The cap only stops abuse. People already in the round are on its list anyway.
const MAX_JOIN_ISSUES = 200;
async function noteJoinIssue({ draw, name, phone, existing }, reason) {
  if (existing) return;
  try {
    await db.execute({
      sql: `INSERT INTO join_issues (draw_id, phone, name, reason) SELECT ?, ?, ?, ?
            WHERE EXISTS (SELECT 1 FROM draws WHERE id = ? AND drawn_at IS NULL)
              AND (SELECT COUNT(*) FROM join_issues WHERE draw_id = ? AND phone <> ?) < ?
            ON CONFLICT (draw_id, phone) DO UPDATE SET name = excluded.name, reason = excluded.reason, created_at = datetime('now')`,
      args: [draw.id, phone, name.slice(0, 40), reason, draw.id, draw.id, phone, MAX_JOIN_ISSUES],
    });
  } catch (err) {
    console.error('join_issues error:', err.message);
  }
}

// They are in the round now, so no longer stuck.
const clearJoinIssue = (drawId, phone) => db.execute({ sql: 'DELETE FROM join_issues WHERE draw_id = ? AND phone = ?', args: [drawId, phone] });

app.post('/api/draws/:slug/join/code', async (req, res) => {
  const j = await joinChecks(req, res);
  if (!j) return;
  if (!j.needsCode) return res.json({ success: true, needsCode: false });
  // Someone with this phone asked not to be texted about this round.
  if (await isBlocked(j.draw.id, j.phone)) return res.status(429).json({ error: 'Could not send the message.', code: 'send_failed' });
  const onStuck = (reason) => noteJoinIssue(j, reason);
  if (await sendCode(req, res, j.phone, { onStuck, linkId: j.draw.link_id, lang: j.lang })) res.json({ success: true, needsCode: true });
});

app.post('/api/draws/:slug/join', async (req, res) => {
  const j = await joinChecks(req, res, 15 * 60 * 1000); // a code they just got still works if the link expires meanwhile
  if (!j) return;
  const { draw, name, phone, existing, lang } = j;
  if (j.needsCode) {
    const { code } = req.body;
    if (typeof code !== 'string' || !(await useCode(phone, code))) return res.status(401).json({ error: 'Invalid or expired code.' });
    await startSession(res, phone, null, lang);
  }

  let saved;
  if (existing) {
    // The organiser added them already. Their name stays as the organiser wrote it, unless it was someone else's.
    saved = await db.execute({
      sql: `UPDATE participants SET status = 'confirmed', invite_token = NULL, link_id = ?, name = CASE status WHEN 'declined' THEN ? ELSE name END,
              lang = COALESCE(?, lang)
            WHERE id = ? AND status <> 'confirmed' AND EXISTS (SELECT 1 FROM draws WHERE id = ? AND drawn_at IS NULL)`,
      args: [draw.link_id, name, lang, existing.id, draw.id],
    });
    await db.execute({ sql: 'DELETE FROM sms_blocks WHERE draw_id = ? AND phone = ?', args: [draw.id, phone] });
  } else {
    // One statement, so joining twice at once can't add a person twice.
    saved = await db.execute({
      sql: `INSERT INTO participants (draw_id, name, phone, token, status, token_expires_at, link_id, lang)
            SELECT ?, ?, ?, ?, 'confirmed', ?, ?, ?
            WHERE EXISTS (SELECT 1 FROM draws WHERE id = ? AND drawn_at IS NULL)
              AND (? OR NOT EXISTS (SELECT 1 FROM participants WHERE draw_id = ? AND phone = ?))`,
      args: [draw.id, name, phone, nanoid(32), tokenExpiry(), draw.link_id, lang, draw.id, draw.is_test ? 1 : 0, draw.id, phone],
    });
  }
  if (!saved.rowsAffected) return res.status(409).json({ error: 'This phone number is already registered.' });
  await clearJoinIssue(draw.id, phone);
  await db.execute({ sql: 'UPDATE join_links SET joins = joins + 1 WHERE id = ?', args: [draw.link_id] });
  res.json({ success: true });
});

// ── Invite accept ──────────────────────────────────────────────────────────

app.get('/api/invite/:inviteToken', async (req, res) => {
  const { rows } = await db.execute({
    sql: `SELECT p.*, d.name AS draw_name, d.slug AS draw_slug, d.owner_name, d.drawn_at
          FROM participants p JOIN draws d ON d.id = p.draw_id
          WHERE p.invite_token = ?`,
    args: [req.params.inviteToken],
  });
  if (!rows.length) return res.status(404).json({ error: 'Invalid invitation link.' });
  const p = rows[0];
  if (p.status === 'confirmed') return res.json({ alreadyAccepted: true, name: p.name, drawName: p.draw_name, slug: p.draw_slug });
  if (p.drawn_at) return res.status(410).json({ error: 'This draw has already happened.' });
  res.json({ name: p.name, drawName: p.draw_name, ownerName: p.owner_name, slug: p.draw_slug });
});

app.post('/api/invite/:inviteToken/accept', async (req, res) => {
  const { rows } = await db.execute({
    sql: `SELECT p.*, d.drawn_at FROM participants p JOIN draws d ON d.id = p.draw_id WHERE p.invite_token = ?`,
    args: [req.params.inviteToken],
  });
  if (!rows.length) return res.status(404).json({ error: 'Invalid invitation link.' });
  const p = rows[0];
  if (p.drawn_at) return res.status(410).json({ error: 'This draw has already happened.' });
  const { rowsAffected } = await db.execute({
    sql: "UPDATE participants SET status = 'confirmed', invite_token = NULL WHERE id = ? AND status = 'pending'",
    args: [p.id],
  });
  if (rowsAffected) await maybeAutoDraw(p.draw_id);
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

// ── Owner login ────────────────────────────────────────────────────────────

// Lets organisers see that someone is stuck, at most once a day per person. Only people already in a round are listed.
async function noteCodeLimit(phone) {
  console.warn(`Daily login code limit reached: ${maskAddress(phone)}`);
  try {
    for (const id of await participantIdsForLog(phone)) {
      await db.execute({
        sql: `INSERT INTO sms_log (participant_id, event, status) SELECT ?, 'otp_blocked', 'sent' WHERE NOT EXISTS (
                SELECT 1 FROM sms_log WHERE participant_id = ? AND event = 'otp_blocked' AND sent_at > datetime('now', '-1 day'))`,
        args: [id, id],
      });
    }
  } catch (err) {
    console.error('sms_log error:', err.message);
  }
}

// Sends a code that proves the address is theirs, by email or SMS (callers check that SMS is allowed).
// Answers the request itself if that fails.
async function sendCode(req, res, normalised, { onStuck = async () => {}, linkId = null, lang = null } = {}) {
  let slot;
  try {
    slot = await takeSmsSlot('otp', { phone: normalised, ip: clientIp(req), linkId });
  } catch (err) {
    if (!(err instanceof SmsLimitError)) throw err;
    if (err.codes) await noteCodeLimit(normalised);
    if (err.daily) await onStuck(err.codes ? 'codes' : 'sms');
    res.status(429).json(err.daily
      ? { error: 'Too many codes requested. Please try again tomorrow.', code: 'codes_daily' }
      : { error: 'Too many codes requested. Please wait a few minutes.' });
    return false;
  }

  const code = String(randomInt(100000, 1000000));
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
  await db.execute({
    sql: 'INSERT INTO owner_otps (phone, code, expires_at) VALUES (?, ?, ?)',
    args: [normalised, code, expiresAt],
  });

  if (devLogOtp()) {
    console.log(`[DEV_LOG_OTP] Login code for ${normalised}: ${code}`);
    return true;
  }

  const logIds = await participantIdsForLog(normalised);
  try {
    await deliver(normalised, messages.otp(code, lang));
  } catch (err) {
    console.error(isEmail(normalised) ? 'Email error:' : 'SMS error:', err.code ?? '', err.message);
    const reason = `${err.code ? `${err.code}: ` : ''}${err.message || 'Unknown error'}`.slice(0, 300);
    for (const id of logIds) await logSms(id, 'otp', 'failed', reason);
    if (linkId) await unlinkSmsSlot(slot);
    await onStuck('sms');
    res.status(500).json({ error: 'Could not send the message.', code: 'send_failed' });
    return false;
  }
  for (const id of logIds) await logSms(id, 'otp', 'sent');
  return true;
}

// Checks a code and uses it up.
async function useCode(normalised, code) {
  // expires_at is ISO (set from JS), so compare against an ISO timestamp, not datetime('now').
  const { rows } = await db.execute({
    sql: 'SELECT * FROM owner_otps WHERE phone = ? AND used_at IS NULL AND expires_at > ? ORDER BY created_at DESC, id DESC LIMIT 1',
    args: [normalised, new Date().toISOString()],
  });
  if (!rows.length) return false;
  const otp = rows[0];

  // Claim one of the tries before looking at the guess: guesses sent at the same moment can't share one.
  const claimed = await db.execute({
    sql: 'UPDATE owner_otps SET attempts = attempts + 1 WHERE id = ? AND used_at IS NULL AND attempts < ?',
    args: [otp.id, OWNER_OTP_MAX_ATTEMPTS],
  });
  if (!claimed.rowsAffected || otp.code !== code.trim()) {
    return false;
  }

  // Using the code up is one step too, so it logs in only once.
  const used = await db.execute({
    sql: "UPDATE owner_otps SET used_at = datetime('now') WHERE id = ? AND used_at IS NULL", args: [otp.id],
  });
  if (!used.rowsAffected) return false;
  return true;
}

app.post('/api/owner/otp/request', async (req, res) => {
  const { creationSecret, forCreate } = req.body;
  const normalised = addressOf(req.body);
  if (!normalised) return res.status(400).json({ error: 'Phone number required.' });
  if (!isValidAddress(normalised)) return invalidAddress(res, normalised);

  // A code by SMS only for app admins and numbers in a round that may send SMS. Everyone else uses email.
  // On the login form, say nothing, so the answer doesn't reveal which numbers are in such a round.
  if (!isEmail(normalised) && !(smsEnabled() && ((await isAdminAddress(normalised)) || (await inSmsRound(normalised))))) {
    return forCreate ? smsOff(res) : res.json({ success: true });
  }

  // Only send codes to addresses that organise or take part in a round, or that are about to create one
  // (passphrase-gated), so this endpoint can't be used to message arbitrary addresses.
  const known = !!(await findUser(normalised)) || (await isParticipantAnywhere(normalised));
  const pass = known ? 'ok' : await passphraseCheck(req, creationSecret);
  if (pass !== 'ok') {
    // On the create form, a wrong passphrase must say so (POST /api/draws reveals it anyway).
    // On the login form, stay silent so the response doesn't reveal which numbers own draws.
    if (forCreate) return passphraseRefused(res, pass);
    return res.json({ success: true });
  }

  if (await sendCode(req, res, normalised, { lang: cleanLang(req.body.lang) })) res.json({ success: true });
});

app.post('/api/owner/otp/verify', async (req, res) => {
  const { code } = req.body;
  const normalised = addressOf(req.body);
  if (!normalised || !code?.trim()) return res.status(400).json({ error: 'Phone and code required.' });

  if (!(await useCode(normalised, code))) return res.status(401).json({ error: 'Invalid or expired code.' });
  await startSession(res, normalised, null, cleanLang(req.body.lang));
  res.json({ success: true });
});

// ── Account: adding an address ──────────────────────────────────────────────
// A logged-in user proves a second address with a code, then it is added to their account (see addAddress).

const ADDRESS_REFUSALS = {
  has_email: 'You already have an email address.',
  has_phone: 'You already have a phone number.',
  merge_conflict: 'This address belongs to an account with a different email address and phone number.',
};

app.post('/api/account/address/code', async (req, res) => {
  const login = await getLogin(req);
  if (!login) return res.status(401).json({ error: 'Not logged in.' });
  const normalised = addressOf(req.body);
  if (!normalised) return res.status(400).json({ error: 'Address required.' });
  if (!isValidAddress(normalised)) return invalidAddress(res, normalised);
  if (hasAddress(login, normalised)) return res.json({ success: true, already: true });
  const kind = isEmail(normalised) ? 'email' : 'phone';
  if (login.addresses.some(a => isEmail(a) === (kind === 'email'))) {
    return res.status(409).json({ error: ADDRESS_REFUSALS[`has_${kind}`], code: `has_${kind}` });
  }
  // A code by SMS only where SMS is allowed: app admins, and numbers in a round that may send SMS.
  if (kind === 'phone' && !(smsEnabled() && (loginIsAdminCandidate(login) || (await inSmsRound(normalised))))) {
    return smsOff(res);
  }
  if (await sendCode(req, res, normalised, { lang: cleanLang(req.body.lang) })) res.json({ success: true });
});

app.post('/api/account/address/verify', async (req, res) => {
  const login = await getLogin(req);
  if (!login) return res.status(401).json({ error: 'Not logged in.' });
  const { code } = req.body;
  const normalised = addressOf(req.body);
  if (!normalised || typeof code !== 'string' || !code.trim()) return res.status(400).json({ error: 'Address and code required.' });
  if (!(await useCode(normalised, code))) return res.status(401).json({ error: 'Invalid or expired code.' });
  const result = await addAddress(login.userId, normalised);
  if (ADDRESS_REFUSALS[result]) return res.status(409).json({ error: ADDRESS_REFUSALS[result], code: result });
  const { rows: [user] } = await db.execute({ sql: 'SELECT email, phone FROM users WHERE id = ?', args: [login.userId] });
  res.json({ success: true, merged: result === 'merged', email: user.email, phone: user.phone });
});

// Removes one of the user's addresses (e.g. their phone number). Logins made with it end, this one too if it was.
app.post('/api/account/address/remove', async (req, res) => {
  const login = await getLogin(req);
  if (!login) return res.status(401).json({ error: 'Not logged in.' });
  const normalised = addressOf(req.body);
  if (!normalised) return res.status(400).json({ error: 'Address required.' });
  const result = await removeAddress(login.userId, normalised);
  if (result === 'not_yours') return res.status(404).json({ error: 'This address is not on your account.', code: result });
  if (result === 'last_address') {
    return res.status(409).json({ error: 'This is your only address. Delete your account instead.', code: result });
  }
  const loggedOut = login.address === normalised;
  if (loggedOut) {
    res.clearCookie(OWNER_COOKIE_NAME);
    res.clearCookie(HINT_COOKIE_NAME);
  }
  res.json({ success: true, loggedOut });
});

// ── Account: cleanup setting and deleting it ──────────────────────────────────

// How many days after the last login an account in no round is deleted (see src/cleanup.js). null keeps it.
export const DELETE_AFTER_DAYS = { min: 7, max: 730 };

app.post('/api/account/settings', async (req, res) => {
  const login = await getLogin(req);
  if (!login) return res.status(401).json({ error: 'Not logged in.' });
  const { deleteAfterDays: days } = req.body ?? {};
  if (days !== null && !(Number.isInteger(days) && days >= DELETE_AFTER_DAYS.min && days <= DELETE_AFTER_DAYS.max)) {
    return res.status(400).json({ error: `deleteAfterDays must be null or ${DELETE_AFTER_DAYS.min} to ${DELETE_AFTER_DAYS.max}.`, code: 'invalid_days' });
  }
  await db.execute({ sql: 'UPDATE users SET delete_after_days = ? WHERE id = ?', args: [days, login.userId] });
  res.json({ success: true, deleteAfterDays: days });
});

// Deletes the account and its logins at once. Someone who organises a round must first hand it over or delete it
// (not built yet): until then this is refused, with the rounds named.
app.post('/api/account/delete', async (req, res) => {
  const login = await getLogin(req);
  if (!login) return res.status(401).json({ error: 'Not logged in.' });
  if (req.body?.confirm !== true) return res.status(400).json({ error: 'Please confirm.', code: 'confirm' });
  const { rows: owned } = await db.execute({ sql: 'SELECT name, slug FROM draws WHERE owner_user_id = ? ORDER BY created_at', args: [login.userId] });
  if (owned.length) {
    return res.status(409).json({
      error: 'You organise rounds. Hand them over or delete them first.', code: 'owns_rounds',
      rounds: owned.map(d => ({ name: d.name, slug: d.slug })),
    });
  }
  await deleteUser(login.userId);
  res.clearCookie(OWNER_COOKIE_NAME);
  res.clearCookie(HINT_COOKIE_NAME);
  res.json({ success: true });
});

// ── Round pages (/r/:slug, /admin/:slug) ───────────────────────────────────

// Who the current session is within a round: its participant row (if any) and whether it owns the round.
async function roundAccess(req, slug) {
  const { rows } = await db.execute({ sql: 'SELECT * FROM draws WHERE slug = ?', args: [slug] });
  if (!rows.length) return { status: 404 };
  const draw = rows[0];
  const session = await getSession(req);
  if (!session) return { status: 401, draw };

  let participant = null;
  if (session.participantId !== null) {
    const { rows: p } = await db.execute({
      sql: 'SELECT * FROM participants WHERE id = ? AND draw_id = ? AND status <> \'declined\'', args: [session.participantId, draw.id],
    });
    participant = p[0] ?? null;
  } else {
    const { rows: p } = await db.execute({
      sql: `SELECT * FROM participants WHERE draw_id = ? AND phone IN (SELECT value FROM json_each(?)) AND status <> 'declined'
            ORDER BY CASE status WHEN 'confirmed' THEN 0 ELSE 1 END LIMIT 1`,
      args: [draw.id, JSON.stringify(session.addresses)],
    });
    participant = p[0] ?? null;
  }
  const isOwner = session.participantId === null && Number(draw.owner_user_id) === session.userId;
  if (!participant && !isOwner) return { status: 403, draw };
  return { status: 200, draw, participant, isOwner };
}

app.post('/api/r/:slug/session', async (req, res) => {
  const { token } = req.body;
  if (!token) return res.status(400).json({ error: 'Token required.' });
  const { rows } = await db.execute({
    sql: 'SELECT p.* FROM participants p JOIN draws d ON d.id = p.draw_id WHERE p.token = ? AND d.slug = ?',
    args: [token, req.params.slug],
  });
  if (!rows.length) return res.status(404).json({ error: 'This link is not valid.' });
  const p = rows[0];
  if (p.token_expires_at && new Date(p.token_expires_at) < new Date()) {
    return res.status(410).json({ error: 'This link has expired.' });
  }
  // Don't downgrade a full login for the same phone to a one-round login.
  const current = await getSession(req);
  if (current && current.participantId === null && current.addresses.includes(p.phone)) return res.json({ success: true });
  await startSession(res, p.phone, Number(p.id));
  res.json({ success: true });
});

app.get('/api/r/:slug', async (req, res) => {
  const a = await roundAccess(req, req.params.slug);
  if (a.status !== 200) return res.status(a.status).json({ error: 'No access.', name: a.draw?.name });
  const { draw, participant: p, isOwner } = a;

  let assignment = null;
  if (p && p.status === 'confirmed' && draw.drawn_at) {
    const { rows: aRows } = await db.execute({
      sql: 'SELECT r.name AS receiver_name FROM assignments a JOIN participants r ON r.id = a.receiver_id WHERE a.giver_id = ?',
      args: [p.id],
    });
    const { rows: members } = await db.execute({
      sql: "SELECT name FROM participants WHERE draw_id = ? AND status = 'confirmed' ORDER BY joined_at ASC",
      args: [draw.id],
    });
    if (aRows.length) assignment = { receiverName: aRows[0].receiver_name, members: members.map(m => m.name) };
  }

  res.json({
    name: draw.name,
    ownerName: draw.owner_name,
    drawnAt: draw.drawn_at,
    isOwner,
    endDate: draw.end_date,
    reminders: !!draw.reminders,
    reminderDays: p ? reminderDays(p.reminder_days) : null,
    adminUrl: isOwner ? adminUrl(draw.slug) : null,
    participant: p ? { name: p.name, status: p.status } : null,
    assignment,
  });
});

app.post('/api/r/:slug/accept', async (req, res) => {
  const a = await roundAccess(req, req.params.slug);
  if (a.status !== 200) return res.status(a.status).json({ error: 'No access.' });
  if (!a.participant) return res.status(403).json({ error: 'No access.' });
  if (a.draw.drawn_at) return res.status(410).json({ error: 'This draw has already happened.' });
  const { rowsAffected } = await db.execute({
    sql: "UPDATE participants SET status = 'confirmed', invite_token = NULL, lang = COALESCE(?, lang) WHERE id = ? AND status = 'pending'",
    args: [cleanLang(req.body?.lang), a.participant.id],
  });
  if (rowsAffected) await maybeAutoDraw(a.draw.id);
  res.json({ success: true });
});

// When this participant wants to be reminded, as days before the end date. An empty list: never.
app.post('/api/r/:slug/reminders', async (req, res) => {
  const a = await roundAccess(req, req.params.slug);
  if (a.status !== 200) return res.status(a.status).json({ error: 'No access.' });
  if (!a.participant) return res.status(403).json({ error: 'No access.' });
  const days = cleanReminderDays(req.body?.days);
  if (!days) return res.status(400).json({ error: 'Invalid reminders.' });
  await db.execute({ sql: 'UPDATE participants SET reminder_days = ? WHERE id = ?', args: [days.join(','), a.participant.id] });
  res.json({ success: true, days });
});

// "This isn't me": the invitation reached the wrong person. They lose access, and get no more SMS about the round.
app.post('/api/r/:slug/decline', async (req, res) => {
  const a = await roundAccess(req, req.params.slug);
  if (a.status !== 200) return res.status(a.status).json({ error: 'No access.' });
  if (!a.participant) return res.status(403).json({ error: 'No access.' });
  if (a.draw.drawn_at) return res.status(410).json({ error: 'This draw has already happened.' });
  const { rowsAffected } = await db.execute({
    sql: "UPDATE participants SET status = 'declined', invite_token = NULL, token = ? WHERE id = ? AND status = 'pending'",
    args: [nanoid(32), a.participant.id],
  });
  if (!rowsAffected) return res.status(409).json({ error: 'This invitation is no longer open.' });
  await db.batch([
    { sql: 'INSERT OR IGNORE INTO sms_blocks (draw_id, phone) VALUES (?, ?)', args: [a.draw.id, a.participant.phone] },
    { sql: 'DELETE FROM owner_sessions WHERE participant_id = ?', args: [a.participant.id] },
  ], 'write');
  res.json({ success: true });
});

// Organisers reach their admin page by round, through their full login.
app.get('/api/r/:slug/admin', async (req, res) => {
  const a = await roundAccess(req, req.params.slug);
  if (a.status === 404 || a.status === 401) return res.status(a.status).json({ error: 'No access.' });
  if (!a.isOwner) return res.status(403).json({ error: 'Only the organiser can manage this draw.' });
  res.json({ adminToken: a.draw.admin_token });
});

app.post('/api/owner/logout', async (req, res) => {
  const ownerToken = req.cookies?.[OWNER_COOKIE_NAME];
  if (ownerToken) await db.execute({ sql: 'DELETE FROM owner_sessions WHERE token = ?', args: [ownerToken] });
  res.clearCookie(OWNER_COOKIE_NAME);
  res.clearCookie(HINT_COOKIE_NAME);
  res.json({ success: true });
});

app.get('/api/my-draws', async (req, res) => {
  const session = await getLogin(req);
  if (!session) {
    if (req.cookies?.[HINT_COOKIE_NAME]) res.clearCookie(HINT_COOKIE_NAME);
    return res.status(401).json({ error: 'Not logged in.' });
  }

  const { rows: owned } = await db.execute({
    sql: `SELECT d.id, d.name, d.slug, d.admin_token, d.drawn_at, d.created_at, d.is_test, d.invite_mode,
                 (SELECT COUNT(*) FROM participants p WHERE p.draw_id = d.id) AS participant_count,
                 (SELECT COUNT(*) FROM participants p WHERE p.draw_id = d.id AND p.status = 'confirmed') AS confirmed_count,
                 -- Latest SMS failed, unless it was an invitation the person has since accepted anyway.
                 (SELECT COUNT(*) FROM participants p WHERE p.draw_id = d.id AND EXISTS (
                    SELECT 1 FROM sms_log s
                    WHERE s.id = (SELECT s2.id FROM sms_log s2 WHERE s2.participant_id = p.id AND s2.event <> 'otp_blocked' ORDER BY s2.sent_at DESC, s2.id DESC LIMIT 1)
                      AND s.status = 'failed'
                      AND NOT (p.status = 'confirmed' AND s.event IN ('invite', 'invite_resent', 'check_invite'))
                 )) AS failed_count
          FROM draws d WHERE d.owner_user_id = ?`,
    args: [session.userId],
  });
  // Confirmed rows first, so a duplicate pending row (test rounds allow duplicate phones) can't hide one.
  const { rows: joined } = await db.execute({
    sql: `SELECT p.status, d.id, d.name, d.slug, d.drawn_at, d.created_at, d.is_test, d.invite_mode
          FROM participants p JOIN draws d ON d.id = p.draw_id
          WHERE p.phone IN (SELECT value FROM json_each(?)) AND p.status <> 'declined'
          ORDER BY CASE p.status WHEN 'confirmed' THEN 0 ELSE 1 END`,
    args: [JSON.stringify(session.addresses)],
  });

  const byId = new Map();
  const base = (d) => ({
    name: d.name, slug: d.slug, drawnAt: d.drawn_at, createdAt: d.created_at,
    isTest: !!d.is_test, inviteMode: d.invite_mode, owner: null, participant: null,
  });
  for (const d of owned) {
    byId.set(d.id, { ...base(d), owner: {
      adminUrl: adminUrl(d.slug),
      participantCount: Number(d.participant_count),
      confirmedCount: Number(d.confirmed_count),
      failedCount: Number(d.failed_count),
    } });
  }
  for (const p of joined) {
    const entry = byId.get(p.id) ?? base(p);
    if (entry.participant) continue;
    entry.participant = {
      status: p.status,
      // Only a confirmed participant of a drawn round has an assignment to view.
      viewUrl: p.status === 'confirmed' && p.drawn_at ? roundUrl(p.slug) : null,
      acceptUrl: p.status === 'pending' && !p.drawn_at ? roundUrl(p.slug) : null,
    };
    byId.set(p.id, entry);
  }

  const draws = [...byId.values()].sort((a, b) => (b.createdAt > a.createdAt ? 1 : b.createdAt < a.createdAt ? -1 : 0));
  setHint(res, ['in', owned.length && 'owner', loginIsAdmin(session) && 'admin'], session.endsAt);
  // phone: the address they logged in with (the pages show it). email and userPhone: all of their addresses.
  res.json({
    phone: session.address, email: session.addresses.find(isEmail) ?? null, userPhone: session.addresses.find(a => !isEmail(a)) ?? null,
    draws, isAppAdmin: loginIsAdmin(session),
    // An admin by email who still has to add their phone.
    adminNeedsPhone: loginIsAdminCandidate(session) && !loginIsAdmin(session),
    // Days after the last login the account is deleted once it's in no round; null: kept.
    deleteAfterDays: session.deleteAfterDays,
  });
});

// ── SPA fallbacks ──────────────────────────────────────────────────────────

const page = (file) => (_, res) => res.sendFile(join(process.cwd(), 'public', file));
const query = (req) => (req.originalUrl.includes('?') ? req.originalUrl.slice(req.originalUrl.indexOf('?')) : '');

// ── Link previews ──────────────────────────────────────────────────────────
// WhatsApp, iMessage and co. don't run JS, so the round and invite pages are served with their
// preview tags filled in: the round's name and organiser, and a preview image. Each kind of
// link to a round always gets the same image, since apps cache a link's preview the first time they see it.

// Which pictures a link to join and a link to a round can show.
const PREVIEW_IMAGES = { 'join.html': [2, 5], 'round.html': [1, 3, 4] };
const templates = new Map();

async function pageTemplate(file) {
  if (!templates.has(file) || process.env.NODE_ENV !== 'production') { // re-read while developing
    let html;
    try {
      html = await readFile(join(process.cwd(), 'public', file), 'utf8');
    } catch {
      // In case the function bundle lacks the page: fetch the static copy the site serves anyway.
      html = await (await fetch(`${BASE_URL}/${file}`)).text();
    }
    templates.set(file, html);
  }
  return templates.get(file);
}

const attr = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function previewImage(slug, file) {
  const images = PREVIEW_IMAGES[file];
  let h = 0;
  for (const c of slug) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return `${BASE_URL}/og/${images[h % images.length]}.jpg`;
}

function withPreview(html, { title, description, image }) {
  const set = (re, value) => { html = html.replace(re, `$1${attr(value)}$2`); };
  set(/(<title>)[^<]*(<\/title>)/, `${title} · Secret Clause`);
  set(/(<meta name="description" content=")[^"]*(")/, description);
  set(/(<meta property="og:title" content=")[^"]*(")/, title);
  set(/(<meta property="og:description" content=")[^"]*(")/, description);
  set(/(<meta property="og:image" content=")[^"]*(")/, image);
  return html;
}

const previews = {
  'join.html': (d) => ({
    title: `${d.owner_name} lädt dich zum Wichteln ein 🎄`,
    description: `Wichtelrunde „${d.name}“. Trag dich ein, und nach der Auslosung erfährst du, wen du beschenkst.`,
  }),
  'round.html': (d) => ({
    title: `Wichtelrunde „${d.name}“ 🎁`,
    description: `Organisiert von ${d.owner_name}. Hier siehst du deine Einladung und nach der Auslosung, wen du beschenkst.`,
  }),
};

const roundPage = (file) => async (req, res) => {
  let html;
  try {
    html = await pageTemplate(file);
    const draw = file === 'join.html' ? await drawByJoinLink(req.params.slug)
      : (await db.execute({ sql: 'SELECT name, owner_name, slug FROM draws WHERE slug = ?', args: [req.params.slug] })).rows[0];
    if (draw?.owner_name) html = withPreview(html, { ...previews[file](draw), image: previewImage(draw.slug, file) });
  } catch (err) {
    console.error('preview error:', err.message);
    if (!html) return page(file)(req, res);
  }
  res.type('html').send(html);
};

// ── Release check ──────────────────────────────────────────────────────────
// scripts/check-sms.js sends one SMS through the live site. It always goes to the first app admin.
// Off unless RELEASE_CHECK_SECRET has at least 32 characters.

function mayCheckRelease(req, res, next) {
  const secret = process.env.RELEASE_CHECK_SECRET ?? '';
  const hash = (s) => createHash('sha256').update(s).digest();
  const given = (req.headers.authorization ?? '').replace(/^Bearer /, '');
  if (secret.length >= 32 && timingSafeEqual(hash(given), hash(secret))) return next();
  res.status(404).json({ error: 'Not found.' });
}

app.post('/api/release-check/sms', mayCheckRelease, async (req, res) => {
  if (!smsEnabled()) return res.status(409).json({ error: 'SMS is off (SMS_ENABLED).' });
  const phone = (await adminUsers())[0]?.phone;
  if (!phone) return res.status(409).json({ error: 'No app admin with a phone (ADMINS).' });
  try {
    await takeSmsSlot('release_check', { phone });
  } catch (err) {
    if (!(err instanceof SmsLimitError)) throw err;
    return res.status(429).json({ error: 'An SMS limit is used up.' });
  }
  try {
    const { sid } = await sendSms(phone, RELEASE_CHECK_MESSAGE);
    res.json({ id: sid });
  } catch (err) {
    res.status(502).json({ error: `Twilio refused the SMS${err.code ? ` (code ${err.code})` : ''}.` });
  }
});

// Twilio's messages may name people's numbers, so only codes are passed on.
app.get('/api/release-check/sms/:id', mayCheckRelease, async (req, res) => {
  if (!/^SM[0-9a-f]{32}$/.test(req.params.id)) return res.status(404).json({ error: 'Not found.' });
  try {
    const { status, errorCode, to } = await deliveryStatus(req.params.id);
    if (to !== (await adminUsers())[0]?.phone) return res.status(404).json({ error: 'Not found.' });
    res.json({ status, errorCode: errorCode ?? null });
  } catch (err) {
    res.status(502).json({ error: `Twilio did not give the status${err.code ? ` (code ${err.code})` : ''}. The key may not be allowed to read messages.` });
  }
});

app.get('/draws',              page('my-draws.html'));
app.get('/draws/:slug',        roundPage('round.html'));
app.get('/draws/:slug/admin',  page('admin.html'));
app.get('/join/:slug',         roundPage('join.html'));
// Pages linked in the footer. Netlify serves them at these addresses by itself.
for (const name of ['santas', 'pictures', 'impressum', 'privacy']) app.get(`/${name}`, page(`${name}.html`));

// Older addresses, kept working. Browsers carry the '#k=…' part of /r/ links through the redirect.
app.get('/r/:slug',            (req, res) => res.redirect(301, `/draws/${encodeURIComponent(req.params.slug)}`));
app.get(['/my-draws', '/check'], (req, res) => res.redirect(301, '/draws' + query(req)));
app.get('/admin/:token',       page('admin.html')); // old long-token admin links; short ones forward client-side
app.get('/view/:token',        page('view.html'));
app.get('/accept/:token',      page('accept.html'));

export default app;
