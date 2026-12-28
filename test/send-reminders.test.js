// Sending the reminders that are due, and the organiser's switch for them.
import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import request from 'supertest';
import { db, initDb } from '../src/db.js';
import app, { sendReminders } from '../src/app.js';
import { deleteOldRounds } from '../src/cleanup.js';

vi.mock('../src/sms.js', async (importOriginal) => ({ ...(await importOriginal()), sendSms: vi.fn().mockResolvedValue({}) }));
vi.mock('../src/email.js', async (importOriginal) => ({ ...(await importOriginal()), sendEmail: vi.fn().mockResolvedValue({}) }));
const { sendSms } = await import('../src/sms.js');
const { sendEmail } = await import('../src/email.js');

const NOW = new Date('2026-12-03T07:00:00Z'); // 3 weeks before 24 December
const TABLES = ['reminders_sent', 'sms_log', 'sms_slots', 'sms_blocks', 'assignments', 'participants', 'draws'];
const count = async (sql) => Number((await db.execute(`SELECT COUNT(*) AS n FROM ${sql}`)).rows[0].n);

async function round({ reminders = 1, test = 0, endDate = '2026-12-24', drawnAt = '2026-11-01 10:00:00', sms = 0 } = {}) {
  await db.execute({
    sql: `INSERT INTO draws (id, name, slug, admin_token, owner_name, is_test, drawn_at, end_date, reminders, sms_allowed)
          VALUES (1, 'Family', 'fam', 'admintoken', 'Marco', ?, ?, ?, ?, ?)`,
    args: [test, drawnAt, endDate, reminders, sms],
  });
}
const person = (name, address, { status = 'confirmed', lang = 'en', days = null, expires = '2030-01-01T00:00:00.000Z' } = {}) =>
  db.execute({
    sql: `INSERT INTO participants (draw_id, name, phone, token, status, token_expires_at, lang, reminder_days)
          VALUES (1, ?, ?, ?, ?, ?, ?, ?)`,
    args: [name, address, `token-${name}`, status, expires, lang, days],
  });

beforeAll(() => initDb());
beforeEach(async () => { await db.batch(TABLES.map(t => `DELETE FROM ${t}`), 'write'); vi.clearAllMocks(); });

describe('sendReminders', () => {
  it('emails everyone taking part, once, in their language', async () => {
    await round();
    await person('Anna', 'anna@example.ch');
    await person('Bert', 'bert@example.ch', { lang: 'de' });
    await person('Cara', 'cara@example.ch', { days: '' }); // opted out
    await person('Dora', 'dora@example.ch', { days: '30' });
    await person('Emil', 'emil@example.ch', { status: 'declined' });
    expect(await sendReminders(NOW)).toBe(2);
    expect(await sendReminders(NOW)).toBe(0);
    const mails = Object.fromEntries(sendEmail.mock.calls.map(([to, m]) => [to, m]));
    expect(Object.keys(mails).sort()).toEqual(['anna@example.ch', 'bert@example.ch']);
    expect(mails['anna@example.ch'].subject).toBe('Reminder: your gift for "Family"');
    expect(mails['anna@example.ch'].text).toContain('ends on 24 December 2026');
    expect(mails['anna@example.ch'].text).toContain('/r/fam#k=token-Anna');
    expect(mails['bert@example.ch'].text).toContain('endet am 24. Dezember 2026');
    expect(await count("sms_log WHERE event = 'reminder' AND status = 'sent'")).toBe(2);
  });

  it('sends nothing when switched off, for a test round, or before the draw', async () => {
    for (const options of [{ reminders: 0 }, { test: 1 }, { drawnAt: null }, { endDate: null }]) {
      await db.batch(TABLES.map(t => `DELETE FROM ${t}`), 'write');
      await round(options);
      await person('Anna', 'anna@example.ch');
      expect(await sendReminders(NOW)).toBe(0);
    }
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it('sends SMS only where SMS is on', async () => {
    await round();
    await person('Anna', '+41791111111');
    expect(await sendReminders(NOW)).toBe(0);
    expect(await count('sms_log')).toBe(0);
    await db.execute('UPDATE draws SET sms_allowed = 1');
    expect(await sendReminders(NOW)).toBe(1);
    expect(sendSms.mock.calls[0][1]).toContain('Ende der Runde: 24. Dezember 2026');
  });

  it('tries again the next day if sending failed, and keeps the link working', async () => {
    await round();
    await person('Anna', 'anna@example.ch', { expires: '2026-12-10T00:00:00.000Z' });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    sendEmail.mockRejectedValueOnce(new Error('down'));
    expect(await sendReminders(NOW)).toBe(0);
    expect(await sendReminders(new Date('2026-12-04T07:00:00Z'))).toBe(1);
    const { rows: [p] } = await db.execute('SELECT token_expires_at FROM participants');
    expect(p.token_expires_at).toBe('2027-01-23T00:00:00.000Z');
    console.error.mockRestore();
  });

  it('forgets what was sent when the round is deleted', async () => {
    await round();
    await person('Anna', 'anna@example.ch');
    await sendReminders(NOW);
    await db.execute("UPDATE draws SET end_date = '2024-01-01'");
    await deleteOldRounds();
    expect(await count('reminders_sent')).toBe(0);
  });

  it('can be switched off by the organiser', async () => {
    await round();
    expect((await request(app).post('/api/admin/admintoken/reminders').send({ enabled: 'no' })).status).toBe(400);
    expect((await request(app).post('/api/admin/admintoken/reminders').send({ enabled: false })).status).toBe(200);
    expect((await request(app).get('/api/admin/admintoken')).body.reminders).toBe(false);
  });
});
