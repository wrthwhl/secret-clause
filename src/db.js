import { createClient } from '@libsql/client';
import { mkdirSync } from 'fs';
import { createHash } from 'crypto';
import { normalisePhone } from '../public/phone.js';
import { isEmail } from '../public/address.js';

const TURSO_URL = process.env.TURSO_DATABASE_URL;
const DB_PATH = process.env.DB_PATH || './data/secret-clause.db';

if (!TURSO_URL) {
  mkdirSync(DB_PATH.replace(/\/[^/]+$/, ''), { recursive: true });
}

export const db = createClient({
  url: TURSO_URL || `file:${DB_PATH}`,
  authToken: process.env.TURSO_AUTH_TOKEN,
});

export async function initDb() {
  try { await db.execute('PRAGMA journal_mode = WAL'); } catch {}
  try { await db.execute('PRAGMA foreign_keys = ON'); } catch {}

  await db.executeMultiple(`
    CREATE TABLE IF NOT EXISTS draws (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      name         TEXT    NOT NULL,
      slug         TEXT    NOT NULL UNIQUE,
      admin_token  TEXT    NOT NULL UNIQUE,
      owner_name   TEXT    NOT NULL,
      is_test      INTEGER NOT NULL DEFAULT 0,
      invite_mode  TEXT    NOT NULL DEFAULT 'relaxed',
      drawn_at     TEXT    DEFAULT NULL,
      created_at   TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS participants (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      draw_id          INTEGER NOT NULL REFERENCES draws(id),
      name             TEXT    NOT NULL,
      phone            TEXT    NOT NULL,
      token            TEXT    NOT NULL UNIQUE,
      invite_token     TEXT    UNIQUE,
      status           TEXT    NOT NULL DEFAULT 'confirmed',
      token_expires_at TEXT    NOT NULL,
      joined_at        TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS assignments (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      draw_id     INTEGER NOT NULL REFERENCES draws(id),
      giver_id    INTEGER NOT NULL REFERENCES participants(id),
      receiver_id INTEGER NOT NULL REFERENCES participants(id)
    );

    CREATE TABLE IF NOT EXISTS otps (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      participant_id INTEGER NOT NULL REFERENCES participants(id),
      code           TEXT    NOT NULL,
      expires_at     TEXT    NOT NULL,
      used_at        TEXT    DEFAULT NULL,
      created_at     TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sms_log (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      participant_id INTEGER NOT NULL REFERENCES participants(id),
      event          TEXT    NOT NULL,
      status         TEXT    NOT NULL DEFAULT 'sent',
      error          TEXT    DEFAULT NULL,
      sent_at       TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    -- Phones whose holder said "This isn't me": no more SMS about that round, even if they are added again.
    CREATE TABLE IF NOT EXISTS sms_blocks (
      draw_id INTEGER NOT NULL REFERENCES draws(id),
      phone   TEXT NOT NULL,
      PRIMARY KEY (draw_id, phone)
    );

    -- Join links. Only a hash is kept, so a link can't be read back from here.
    CREATE TABLE IF NOT EXISTS join_links (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      draw_id    INTEGER NOT NULL REFERENCES draws(id),
      number     INTEGER NOT NULL,
      name       TEXT NOT NULL DEFAULT '',
      hash       TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      stopped    INTEGER NOT NULL DEFAULT 0,
      joins      INTEGER NOT NULL DEFAULT 0,
      visits     INTEGER NOT NULL DEFAULT 0,
      removed    INTEGER NOT NULL DEFAULT 0,
      UNIQUE (draw_id, number)
    );

    -- People who tried to join by link but got stuck. Their numbers are not confirmed. Deleted once the round is drawn.
    CREATE TABLE IF NOT EXISTS join_issues (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      draw_id    INTEGER NOT NULL REFERENCES draws(id),
      phone      TEXT NOT NULL,
      name       TEXT NOT NULL,
      reason     TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (draw_id, phone)
    );

    -- One row per SMS of the last 24 hours, for the limits in sms-limits.js.
    CREATE TABLE IF NOT EXISTS sms_slots (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      event      TEXT NOT NULL,
      phone      TEXT NOT NULL,
      draw_id    INTEGER DEFAULT NULL,
      ip         TEXT DEFAULT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- One row per wrong passphrase of the last 24 hours, to limit guessing (see passphraseCheck in app.js).
    CREATE TABLE IF NOT EXISTS passphrase_tries (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      ip         TEXT DEFAULT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Warnings that emails run low, one per period ('day:2026-12-08', 'month:2026-12'), so each goes out once.
    CREATE TABLE IF NOT EXISTS email_alerts (
      period     TEXT PRIMARY KEY,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Reminders that went out, so each goes once. A changed end date starts them afresh.
    CREATE TABLE IF NOT EXISTS reminders_sent (
      participant_id INTEGER NOT NULL,
      end_date       TEXT NOT NULL,
      days           INTEGER NOT NULL,
      PRIMARY KEY (participant_id, end_date, days)
    );

    CREATE TABLE IF NOT EXISTS owner_otps (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      phone      TEXT NOT NULL,
      code       TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      attempts   INTEGER NOT NULL DEFAULT 0,
      used_at    TEXT DEFAULT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- A person: their verified addresses, at most one email and one phone (see docs/users-plan.md).
    -- delete_after_days: the cleanup deletes the user that long after their last login, once they are in no round.
    -- Empty: keep the account.
    CREATE TABLE IF NOT EXISTS users (
      id                INTEGER PRIMARY KEY AUTOINCREMENT,
      email             TEXT UNIQUE,
      phone             TEXT UNIQUE,
      lang              TEXT DEFAULT NULL,
      delete_after_days INTEGER DEFAULT 28,
      last_login_at     TEXT DEFAULT NULL,
      created_at        TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS owner_sessions (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      phone          TEXT NOT NULL,
      token          TEXT NOT NULL UNIQUE,
      participant_id INTEGER DEFAULT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  // Migrations for existing databases
  const migrations = [
    `ALTER TABLE draws ADD COLUMN invite_mode TEXT NOT NULL DEFAULT 'relaxed'`,
    `ALTER TABLE draws ADD COLUMN owner_phone TEXT DEFAULT NULL`,
    `ALTER TABLE participants ADD COLUMN invite_token TEXT`,
    `ALTER TABLE participants ADD COLUMN status TEXT NOT NULL DEFAULT 'confirmed'`,
    `ALTER TABLE participants ADD COLUMN token_expires_at TEXT NOT NULL DEFAULT (datetime('now', '+1 year'))`,
    `ALTER TABLE sms_log ADD COLUMN status TEXT NOT NULL DEFAULT 'sent'`,
    `ALTER TABLE sms_log ADD COLUMN error TEXT DEFAULT NULL`,
    // NULL = full session from the SMS code; set = session from an SMS link, limited to that participant.
    `ALTER TABLE owner_sessions ADD COLUMN participant_id INTEGER DEFAULT NULL`,
    // Invite-only rounds: draw by itself once everyone has confirmed (opt-in).
    `ALTER TABLE draws ADD COLUMN auto_draw INTEGER NOT NULL DEFAULT 0`,
    // 1 = the round uses join_links (below); 0 = it is from before and its link was the slug.
    `ALTER TABLE draws ADD COLUMN has_join_links INTEGER NOT NULL DEFAULT 0`,
    // Which join link someone joined with; empty if the organiser added them and they accepted.
    `ALTER TABLE participants ADD COLUMN link_id INTEGER DEFAULT NULL`,
    // Which join link a code was asked for with.
    `ALTER TABLE sms_slots ADD COLUMN link_id INTEGER DEFAULT NULL`,
    // The language someone used on the site ('de' or 'en'), for their emails. NULL: not known yet.
    `ALTER TABLE participants ADD COLUMN lang TEXT DEFAULT NULL`,
    // The organiser's user. owner_phone stays as the address they made the round with.
    `ALTER TABLE draws ADD COLUMN owner_user_id INTEGER DEFAULT NULL`,
    // The user of a full login; empty for a link login (participant_id set). phone: the address they logged in with.
    `ALTER TABLE owner_sessions ADD COLUMN user_id INTEGER DEFAULT NULL`,
    // 1 = copied from an earlier round: their invitation says "again".
    `ALTER TABLE participants ADD COLUMN invited_again INTEGER NOT NULL DEFAULT 0`,
    // The date all giving should be done, 'YYYY-MM-DD'. NULL: none set.
    `ALTER TABLE draws ADD COLUMN end_date TEXT DEFAULT NULL`,
    // Days before the end date to be reminded, as '90,21,3'. NULL: the defaults; '': none.
    `ALTER TABLE participants ADD COLUMN reminder_days TEXT DEFAULT NULL`,
    `ALTER TABLE draws ADD COLUMN reminders INTEGER NOT NULL DEFAULT 1`,
  ];
  for (const sql of migrations) {
    try { await db.execute(sql); } catch {}
  }

  // Whether a round may send SMS (see smsOn in app.js). Off for new rounds. Rounds from before this column have
  // only phone numbers, so they keep their SMS: the UPDATE runs only in the start that adds the column.
  // Both in one transaction: a start cut off in between would otherwise leave those rounds without SMS for good.
  try {
    await db.batch([
      'ALTER TABLE draws ADD COLUMN sms_allowed INTEGER NOT NULL DEFAULT 0',
      'UPDATE draws SET sms_allowed = 1',
    ], 'write');
  } catch (err) {
    if (!String(err.message).includes('duplicate column')) console.error('SMS column error:', err.message);
  }

  try { await keepOldJoinLinks(); } catch (err) { console.error('join link conversion error:', err.message); }

  // A failure here must not take the app down: the numbers are tried again at the next start.
  try { await unifyPhones(); } catch (err) { console.error('phone conversion error:', err.message); }

  try { await linkUsers(); } catch (err) { console.error('user conversion error:', err.message); }

  // Housekeeping: login codes are useless after 10 minutes, owner sessions after 28 days.
  try {
    await db.batch([
      "DELETE FROM owner_otps WHERE created_at < datetime('now', '-1 day')",
      "DELETE FROM otps WHERE created_at < datetime('now', '-1 day')",
    ], 'write');
  } catch {}
}

export const linkHash = (code) => createHash('sha256').update(String(code)).digest('hex');

// Links from before join_links get one more day, once.
async function keepOldJoinLinks() {
  const { rows } = await db.execute("SELECT id, slug FROM draws WHERE has_join_links = 0 AND invite_mode <> 'strict' AND drawn_at IS NULL");
  for (const { id, slug } of rows) {
    await db.batch([
      { sql: 'INSERT OR IGNORE INTO join_links (draw_id, number, hash, expires_at) VALUES (?, 1, ?, ?)',
        args: [id, linkHash(slug), new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()] },
      { sql: 'UPDATE draws SET has_join_links = 1 WHERE id = ?', args: [id] },
    ], 'write');
  }
}

// Rewrites numbers saved before they were unified. A round may already hold the same phone in two spellings,
// i.e. twice as two people: those rows stay as they are, since merging them could change who gives to whom.
export async function unifyPhones() {
  const odd = (col) => `(${col} NOT LIKE '+%' OR ${col} GLOB '*[^+0-9]*' OR ${col} LIKE '+410%')`;

  for (const [table, col] of [['draws', 'owner_phone'], ['owner_sessions', 'phone']]) {
    const { rows } = await db.execute(`SELECT DISTINCT ${col} AS phone FROM ${table} WHERE ${odd(col)}`);
    for (const { phone } of rows) {
      const unified = normalisePhone(phone);
      if (unified !== phone) await db.execute({ sql: `UPDATE ${table} SET ${col} = ? WHERE ${col} = ?`, args: [unified, phone] });
    }
  }

  const { rows } = await db.execute(`
    SELECT p.id, p.phone, p.draw_id, d.is_test FROM participants p JOIN draws d ON d.id = p.draw_id WHERE ${odd('p.phone')}`);
  let skipped = 0;
  for (const p of rows) {
    const unified = normalisePhone(p.phone);
    if (unified === p.phone) continue;
    if (!p.is_test) {
      const { rows: others } = await db.execute({
        sql: 'SELECT phone FROM participants WHERE draw_id = ? AND id <> ?', args: [p.draw_id, p.id],
      });
      if (others.some(o => normalisePhone(o.phone) === unified)) { skipped++; continue; }
    }
    await db.execute({ sql: 'UPDATE participants SET phone = ? WHERE id = ? AND phone = ?', args: [unified, p.id, p.phone] });
  }
  if (skipped) console.warn(`${skipped} participant(s) share a phone with someone in their round; left unchanged.`);
}

// The user with this address (email or phone, normalised), or null.
export async function findUser(address) {
  const col = isEmail(address) ? 'email' : 'phone';
  const { rows } = await db.execute({ sql: `SELECT * FROM users WHERE ${col} = ?`, args: [address] });
  return rows[0] ?? null;
}

// The user with this address, made if there is none yet.
export async function userFor(address, lang = null) {
  const col = isEmail(address) ? 'email' : 'phone';
  await db.execute({ sql: `INSERT OR IGNORE INTO users (${col}, lang) VALUES (?, ?)`, args: [address, lang] });
  return findUser(address);
}

// Adds a verified address to a user. If another user has it, both are the same person: that user is merged into
// this one (rounds, logins and the other address move over). Returns 'added', 'merged', 'already', or a refusal:
// 'has_email' / 'has_phone' (this user has one of that kind already) or 'merge_conflict' (the merge would leave
// two emails or two phones).
export async function addAddress(userId, address) {
  const col = isEmail(address) ? 'email' : 'phone';
  const otherCol = col === 'email' ? 'phone' : 'email';
  const { rows: [me] } = await db.execute({ sql: 'SELECT * FROM users WHERE id = ?', args: [userId] });
  if (!me) throw new Error('No such user.');
  if (me[col] === address) return 'already';
  if (me[col]) return `has_${col}`;

  const other = await findUser(address);
  if (!other) {
    try {
      const { rowsAffected } = await db.execute({ sql: `UPDATE users SET ${col} = ? WHERE id = ? AND ${col} IS NULL`, args: [address, userId] });
      if (rowsAffected) return 'added';
    } catch (err) {
      if (!String(err.message).includes('UNIQUE')) throw err;
    }
    return addAddress(userId, address); // someone else just took it, or this user changed meanwhile: look again
  }
  if (other[otherCol] && me[otherCol] && other[otherCol] !== me[otherCol]) return 'merge_conflict';

  // Keeping the account wins over deleting it; otherwise the longer time.
  const keep = me.delete_after_days == null || other.delete_after_days == null
    ? null : Math.max(Number(me.delete_after_days), Number(other.delete_after_days));
  await db.batch([
    { sql: 'UPDATE draws SET owner_user_id = ? WHERE owner_user_id = ?', args: [userId, other.id] },
    { sql: 'UPDATE owner_sessions SET user_id = ? WHERE user_id = ?', args: [userId, other.id] },
    { sql: 'DELETE FROM users WHERE id = ?', args: [other.id] },
    { sql: `UPDATE users SET ${col} = ?, ${otherCol} = COALESCE(${otherCol}, ?), lang = COALESCE(lang, ?),
              delete_after_days = ?, last_login_at = MAX(COALESCE(last_login_at, ''), COALESCE(?, '')) WHERE id = ?`,
      args: [address, other[otherCol], other.lang, keep, other.last_login_at, userId] },
  ], 'write');
  return 'merged';
}

// Removes one address from a user, and ends the logins made with it. The last address can't go: that is deleting
// the account. Rounds the address takes part in keep it (it's round data, deleted with the round).
// Returns 'removed', 'not_yours' or 'last_address'.
export async function removeAddress(userId, address) {
  const col = isEmail(address) ? 'email' : 'phone';
  const otherCol = col === 'email' ? 'phone' : 'email';
  const { rows: [me] } = await db.execute({ sql: 'SELECT * FROM users WHERE id = ?', args: [userId] });
  if (!me || me[col] !== address) return 'not_yours';
  if (!me[otherCol]) return 'last_address';
  await db.batch([
    { sql: `UPDATE users SET ${col} = NULL WHERE id = ? AND ${otherCol} IS NOT NULL`, args: [userId] },
    { sql: 'DELETE FROM owner_sessions WHERE user_id = ? AND phone = ?', args: [userId, address] },
  ], 'write');
  return 'removed';
}

// Deletes a user and their logins. Rounds they take part in keep their address as round data.
export async function deleteUser(userId) {
  await db.batch([
    { sql: 'DELETE FROM owner_sessions WHERE user_id = ?', args: [userId] },
    { sql: 'DELETE FROM users WHERE id = ?', args: [userId] },
  ], 'write');
}

// Makes users for organisers and logins from before users existed, and links their rounds and logins to them.
// Safe to run again: it only looks at rounds and logins without a user.
export async function linkUsers() {
  const { rows } = await db.execute(`
    SELECT owner_phone AS address FROM draws WHERE owner_user_id IS NULL AND owner_phone IS NOT NULL
    UNION SELECT phone FROM owner_sessions WHERE user_id IS NULL AND participant_id IS NULL`);
  for (const { address } of rows) {
    const user = await userFor(address);
    await db.batch([
      { sql: 'UPDATE draws SET owner_user_id = ? WHERE owner_phone = ? AND owner_user_id IS NULL', args: [user.id, address] },
      { sql: 'UPDATE owner_sessions SET user_id = ? WHERE phone = ? AND user_id IS NULL AND participant_id IS NULL', args: [user.id, address] },
    ], 'write');
  }
}

export function tokenExpiry() {
  const d = new Date();
  d.setFullYear(d.getFullYear() + 1);
  return d.toISOString();
}
