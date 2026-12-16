import { it, expect, vi, beforeAll, afterAll } from 'vitest';
import { mkdtempSync, readFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { createClient } from '@libsql/client';
import { createHash } from 'crypto';
import request from 'supertest';

// Starts this version on a database of the one that is live, with a finished and an open round in it.
// CI first rebuilds the schema from the commit that is live (scripts/live-schema.js). The committed file is from
// before email login; the tests for that one-time change run only on such a database.
const SCHEMA = readFileSync('test/fixtures/live-2026-12.sql', 'utf8');
const beforeEmail = !SCHEMA.includes('sms_allowed');
const dir = mkdtempSync(`${tmpdir()}/secret-clause-upgrade-`);
const oldPath = process.env.DB_PATH;
let app, db, initDb;
const linkHash = (code) => createHash('sha256').update(code).digest('hex');

beforeAll(async () => {
  const old = createClient({ url: `file:${dir}/live.db` });
  await old.executeMultiple(SCHEMA);
  await old.executeMultiple(`
    INSERT INTO draws (id, name, slug, admin_token, owner_name, owner_phone, drawn_at)
      VALUES (1, 'Finished', 'finished', 'admintoken', 'Olivia', '079 100 00 09', '2026-12-01 10:00:00');
    INSERT INTO participants (id, draw_id, name, phone, token, token_expires_at) VALUES
      (1, 1, 'Anna', '079 100 00 01', 'token-anna', '2099-01-01T00:00:00Z'),
      (2, 1, 'Bea', '0041 79 100 00 02', 'token-bea', '2099-01-01T00:00:00Z'),
      (3, 1, 'Carl', '+41791000003', 'token-carl', '2099-01-01T00:00:00Z');
    INSERT INTO assignments (draw_id, giver_id, receiver_id) VALUES (1, 1, 2), (1, 2, 3), (1, 3, 1);
    INSERT INTO owner_otps (phone, code, expires_at) VALUES ('+41791000002', '123456', '2099-01-01T00:00:00Z');
    INSERT INTO owner_sessions (phone, token) VALUES ('+41791000009', 'olivias-login');
    INSERT INTO draws (id, name, slug, admin_token, owner_name, owner_phone, has_join_links)
      VALUES (3, 'Open', 'open', 'admin3', 'Olivia', '+41791000009', 1);
    INSERT INTO join_links (draw_id, number, hash, expires_at) VALUES (3, 1, '${linkHash('joinkey')}', '2099-01-01T00:00:00Z');
  `);
  old.close();

  process.env.DB_PATH = `${dir}/live.db`;
  vi.resetModules();
  ({ db, initDb } = await import('../src/db.js'));
  ({ default: app } = await import('../src/app.js'));
  await initDb();
});

afterAll(() => {
  db.close();
  process.env.DB_PATH = oldPath;
  vi.resetModules();
  rmSync(dir, { recursive: true });
});

const result = async (token) => {
  const agent = request.agent(app);
  expect((await agent.post('/api/r/finished/session').send({ token })).status).toBe(200);
  return (await agent.get('/api/r/finished')).body.assignment.receiverName;
};

it('people of a finished round still see their result through their SMS link', async () => {
  expect(await result('token-anna')).toBe('Bea');
  expect(await result('token-bea')).toBe('Carl');
  expect(await result('token-carl')).toBe('Anna');
});

it('and through their number, however it was saved', async () => {
  const agent = request.agent(app);
  await agent.post('/api/owner/otp/verify').send({ phone: '079 100 00 02', code: '123456' });
  expect((await agent.get('/api/r/finished')).body.assignment.receiverName).toBe('Carl');
});

it('changes the numbers and nothing else, however often it starts', async () => {
  for (let i = 0; i < 2; i++) await initDb();
  const { rows } = await db.execute('SELECT name, phone FROM participants ORDER BY id');
  expect(rows.map(r => [r.name, r.phone])).toEqual([['Anna', '+41791000001'], ['Bea', '+41791000002'], ['Carl', '+41791000003']]);
  expect((await db.execute('SELECT giver_id, receiver_id FROM assignments ORDER BY id')).rows.map(r => [r.giver_id, r.receiver_id]))
    .toEqual([[1, 2], [2, 3], [3, 1]]);
  expect((await db.execute('SELECT drawn_at FROM draws WHERE id = 1')).rows[0].drawn_at).toBe('2026-12-01 10:00:00');
});

it.runIf(beforeEmail)('rounds from before keep their SMS; rounds made later start without, also after a restart', async () => {
  expect((await db.execute('SELECT sms_allowed FROM draws WHERE id = 1')).rows[0].sms_allowed).toBe(1);
  await db.execute("INSERT INTO draws (id, name, slug, admin_token, owner_name) VALUES (2, 'New', 'new', 'admin2', 'O')");
  for (let i = 0; i < 2; i++) await initDb();
  expect((await db.execute('SELECT id, sms_allowed FROM draws ORDER BY id')).rows.map(r => [r.id, r.sms_allowed])).toEqual([[1, 1], [2, 0], [3, 1]]);
});

it('the organiser stays logged in and sees their rounds', async () => {
  const r = await request(app).get('/api/my-draws').set('Cookie', 'sc_owner=olivias-login');
  expect(r.status).toBe(200);
  expect(JSON.stringify(r.body)).toContain('Finished');
  expect(JSON.stringify(r.body)).toContain('Open');
});

it('a join link given out before still works', async () => {
  const r = await request(app).get('/api/draws/joinkey');
  expect([r.status, r.body.name]).toEqual([200, 'Open']);
});

// Last: it takes the column away again. A trigger stands in for a start that is cut off before the update.
it.runIf(beforeEmail)('a start that fails halfway adds no SMS column, so the next one does both', async () => {
  await db.execute('ALTER TABLE draws DROP COLUMN sms_allowed');
  await db.execute("CREATE TRIGGER cut BEFORE UPDATE ON draws BEGIN SELECT RAISE(ABORT, 'cut off'); END");
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  await initDb();
  log.mockRestore();
  await expect(db.execute('SELECT sms_allowed FROM draws')).rejects.toThrow('no such column');
  await db.execute('DROP TRIGGER cut');
  await initDb();
  expect((await db.execute('SELECT DISTINCT sms_allowed FROM draws')).rows.map(r => r.sms_allowed)).toEqual([1]);
});
