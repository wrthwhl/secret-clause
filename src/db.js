import { createClient } from '@libsql/client';
import { mkdirSync } from 'fs';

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

    -- One row per SMS of the last 24 hours, for the limits in sms-limits.js.
    CREATE TABLE IF NOT EXISTS sms_slots (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      event      TEXT NOT NULL,
      phone      TEXT NOT NULL,
      draw_id    INTEGER DEFAULT NULL,
      ip         TEXT DEFAULT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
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
  ];
  for (const sql of migrations) {
    try { await db.execute(sql); } catch {}
  }

  // Housekeeping: login codes are useless after 10 minutes, owner sessions after 28 days.
  try {
    await db.batch([
      "DELETE FROM owner_otps WHERE created_at < datetime('now', '-1 day')",
      "DELETE FROM otps WHERE created_at < datetime('now', '-1 day')",
      "DELETE FROM owner_sessions WHERE created_at < datetime('now', '-28 days')",
    ], 'write');
  } catch {}
}

export function tokenExpiry() {
  const d = new Date();
  d.setFullYear(d.getFullYear() + 1);
  return d.toISOString();
}
