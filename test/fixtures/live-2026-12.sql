-- Database of the version that is live in December 2026 (commit d130a46).
CREATE TABLE draws (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      name         TEXT    NOT NULL,
      slug         TEXT    NOT NULL UNIQUE,
      admin_token  TEXT    NOT NULL UNIQUE,
      owner_name   TEXT    NOT NULL,
      is_test      INTEGER NOT NULL DEFAULT 0,
      invite_mode  TEXT    NOT NULL DEFAULT 'relaxed',
      drawn_at     TEXT    DEFAULT NULL,
      created_at   TEXT    NOT NULL DEFAULT (datetime('now'))
    , owner_phone TEXT DEFAULT NULL, auto_draw INTEGER NOT NULL DEFAULT 0);
CREATE TABLE participants (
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
CREATE TABLE assignments (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      draw_id     INTEGER NOT NULL REFERENCES draws(id),
      giver_id    INTEGER NOT NULL REFERENCES participants(id),
      receiver_id INTEGER NOT NULL REFERENCES participants(id)
    );
CREATE TABLE otps (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      participant_id INTEGER NOT NULL REFERENCES participants(id),
      code           TEXT    NOT NULL,
      expires_at     TEXT    NOT NULL,
      used_at        TEXT    DEFAULT NULL,
      created_at     TEXT    NOT NULL DEFAULT (datetime('now'))
    );
CREATE TABLE sms_log (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      participant_id INTEGER NOT NULL REFERENCES participants(id),
      event          TEXT    NOT NULL,
      status         TEXT    NOT NULL DEFAULT 'sent',
      error          TEXT    DEFAULT NULL,
      sent_at       TEXT    NOT NULL DEFAULT (datetime('now'))
    );
CREATE TABLE owner_otps (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      phone      TEXT NOT NULL,
      code       TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      attempts   INTEGER NOT NULL DEFAULT 0,
      used_at    TEXT DEFAULT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
CREATE TABLE owner_sessions (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      phone          TEXT NOT NULL,
      token          TEXT NOT NULL UNIQUE,
      participant_id INTEGER DEFAULT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
