import { db } from './db.js';
import { adminEmails } from './admins.js';

// How long a round is kept: 13 months after its end date; without one, after its draw, or after it was made if it
// was never drawn.
// Long enough to make next Christmas's round this Christmas and still look up who you gave to last year.
export const KEEP_ROUNDS = '-13 months';

// Deletes old rounds with everything in them: people, results, SMS log, links. Run once a day (api/cleanup.js).
// Returns how many rounds were deleted.
export async function deleteOldRounds() {
  const old = `SELECT id FROM draws WHERE COALESCE(end_date, drawn_at, created_at) < datetime('now', '${KEEP_ROUNDS}')`;
  const people = `SELECT id FROM participants WHERE draw_id IN (${old})`;
  const { rows: [n] } = await db.execute(`SELECT COUNT(*) AS n FROM (${old})`);
  if (!Number(n.n)) return 0;
  await db.batch([
    `DELETE FROM owner_sessions WHERE participant_id IN (${people})`,
    `DELETE FROM otps WHERE participant_id IN (${people})`,
    `DELETE FROM sms_log WHERE participant_id IN (${people})`,
    `DELETE FROM reminders_sent WHERE participant_id IN (${people})`,
    `DELETE FROM assignments WHERE draw_id IN (${old})`,
    `DELETE FROM participants WHERE draw_id IN (${old})`,
    `DELETE FROM sms_blocks WHERE draw_id IN (${old})`,
    `DELETE FROM join_links WHERE draw_id IN (${old})`,
    `DELETE FROM join_issues WHERE draw_id IN (${old})`,
    `DELETE FROM draws WHERE id IN (${old})`,
  ], 'write');
  return Number(n.n);
}

// Deletes accounts their owners let go: their setting (delete_after_days) has passed since the last login, and they
// are in no round any more, neither as organiser nor with one of their addresses. Admins are kept.
// Their logins go with them. Run once a day, after deleteOldRounds. Returns how many accounts were deleted.
export async function deleteUnusedAccounts() {
  const unused = `SELECT u.id FROM users u
    WHERE u.delete_after_days IS NOT NULL
      AND COALESCE(u.last_login_at, u.created_at) < datetime('now', '-' || u.delete_after_days || ' days')
      AND NOT EXISTS (SELECT 1 FROM draws d WHERE d.owner_user_id = u.id)
      AND NOT EXISTS (SELECT 1 FROM participants p WHERE p.phone IN (u.email, u.phone))
      AND (u.email IS NULL OR u.email NOT IN (SELECT value FROM json_each(?)))`;
  const admins = JSON.stringify(adminEmails());
  const { rows } = await db.execute({ sql: unused, args: [admins] });
  if (!rows.length) return 0;
  const ids = JSON.stringify(rows.map(r => Number(r.id)));
  await db.batch([
    { sql: 'DELETE FROM owner_sessions WHERE user_id IN (SELECT value FROM json_each(?))', args: [ids] },
    { sql: 'DELETE FROM users WHERE id IN (SELECT value FROM json_each(?))', args: [ids] },
  ], 'write');
  return rows.length;
}
