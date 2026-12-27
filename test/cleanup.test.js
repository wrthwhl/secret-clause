import { describe, it, expect, beforeAll } from 'vitest';
import { db, initDb } from '../src/db.js';
import { deleteOldRounds } from '../src/cleanup.js';

// Old rounds are deleted once a day: 13 months after the draw, or after they were made if never drawn.
describe('deleting old rounds', () => {
  beforeAll(() => initDb());

  async function round(name, { created, drawn = null }) {
    const { lastInsertRowid } = await db.execute({
      sql: `INSERT INTO draws (name, slug, admin_token, owner_name, created_at, drawn_at) VALUES (?, ?, ?, 'M', datetime('now', ?), ${drawn ? "datetime('now', ?)" : 'NULL'})`,
      args: [name, `s-${name}`, `t-${name}`, created, ...(drawn ? [drawn] : [])],
    });
    const id = Number(lastInsertRowid);
    const a = Number((await db.execute({ sql: "INSERT INTO participants (draw_id, name, phone, token, token_expires_at) VALUES (?, 'A', '+41791000001', ?, datetime('now'))", args: [id, `pa-${name}`] })).lastInsertRowid);
    const b = Number((await db.execute({ sql: "INSERT INTO participants (draw_id, name, phone, token, token_expires_at) VALUES (?, 'B', '+41791000002', ?, datetime('now'))", args: [id, `pb-${name}`] })).lastInsertRowid);
    await db.execute({ sql: 'INSERT INTO assignments (draw_id, giver_id, receiver_id) VALUES (?, ?, ?)', args: [id, a, b] });
    await db.execute({ sql: "INSERT INTO sms_log (participant_id, event) VALUES (?, 'assignment')", args: [a] });
    return id;
  }
  const exists = async (id) => (await db.execute({ sql: 'SELECT 1 FROM draws WHERE id = ?', args: [id] })).rows.length > 0;

  it('keeps rounds for 13 months after the draw, then deletes them with everything in them', async () => {
    const drawnLongAgo = await round('old', { created: '-15 months', drawn: '-14 months' });
    const drawnLastYear = await round('last-year', { created: '-14 months', drawn: '-12 months' });
    const madeForNextYear = await round('next-year', { created: '-12 months' });
    const neverDrawn = await round('forgotten', { created: '-14 months' });

    expect(await deleteOldRounds()).toBe(2);
    expect(await exists(drawnLongAgo)).toBe(false);
    expect(await exists(neverDrawn)).toBe(false);
    expect(await exists(drawnLastYear)).toBe(true);
    expect(await exists(madeForNextYear)).toBe(true);
    for (const table of ['participants', 'assignments']) {
      const { rows } = await db.execute({ sql: `SELECT COUNT(*) AS n FROM ${table} WHERE draw_id IN (?, ?)`, args: [drawnLongAgo, neverDrawn] });
      expect(Number(rows[0].n)).toBe(0);
    }
    const { rows: [log] } = await db.execute('SELECT COUNT(*) AS n FROM sms_log WHERE participant_id NOT IN (SELECT id FROM participants)');
    expect(Number(log.n)).toBe(0);
    expect(await deleteOldRounds()).toBe(0);
  });

  it('counts the 13 months from the end date, where there is one', async () => {
    const endedLately = await round('ended-lately', { created: '-20 months', drawn: '-20 months' });
    const endedLongAgo = await round('ended-long-ago', { created: '-20 months', drawn: '-20 months' });
    await db.execute({ sql: "UPDATE draws SET end_date = date('now', '-12 months') WHERE id = ?", args: [endedLately] });
    await db.execute({ sql: "UPDATE draws SET end_date = date('now', '-14 months') WHERE id = ?", args: [endedLongAgo] });
    expect(await deleteOldRounds()).toBe(1);
    expect(await exists(endedLately)).toBe(true);
    expect(await exists(endedLongAgo)).toBe(false);
  });
});
