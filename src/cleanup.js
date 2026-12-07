import { db } from './db.js';

// How long a round is kept: 13 months after its draw, or after it was made if it was never drawn.
// Long enough to make next Christmas's round this Christmas and still look up who you gave to last year.
export const KEEP_ROUNDS = '-13 months';

// Deletes old rounds with everything in them: people, results, SMS log, links. Run once a day (api/cleanup.js).
// Returns how many rounds were deleted.
export async function deleteOldRounds() {
  const old = `SELECT id FROM draws WHERE COALESCE(drawn_at, created_at) < datetime('now', '${KEEP_ROUNDS}')`;
  const people = `SELECT id FROM participants WHERE draw_id IN (${old})`;
  const { rows: [n] } = await db.execute(`SELECT COUNT(*) AS n FROM (${old})`);
  if (!Number(n.n)) return 0;
  await db.batch([
    `DELETE FROM owner_sessions WHERE participant_id IN (${people})`,
    `DELETE FROM otps WHERE participant_id IN (${people})`,
    `DELETE FROM sms_log WHERE participant_id IN (${people})`,
    `DELETE FROM assignments WHERE draw_id IN (${old})`,
    `DELETE FROM participants WHERE draw_id IN (${old})`,
    `DELETE FROM sms_blocks WHERE draw_id IN (${old})`,
    `DELETE FROM join_links WHERE draw_id IN (${old})`,
    `DELETE FROM join_issues WHERE draw_id IN (${old})`,
    `DELETE FROM draws WHERE id IN (${old})`,
  ], 'write');
  return Number(n.n);
}
