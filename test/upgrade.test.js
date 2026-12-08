import { it, expect, vi, beforeAll, afterAll } from 'vitest';
import { mkdtempSync, readFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { createClient } from '@libsql/client';
import request from 'supertest';

// Starts this version on a database of the one that is live now, with a finished round in it.
const dir = mkdtempSync(`${tmpdir()}/secret-clause-upgrade-`);
const oldPath = process.env.DB_PATH;
let app, db, initDb;

beforeAll(async () => {
  const old = createClient({ url: `file:${dir}/live.db` });
  await old.executeMultiple(readFileSync('test/fixtures/live-2026-12.sql', 'utf8'));
  await old.executeMultiple(`
    INSERT INTO draws (id, name, slug, admin_token, owner_name, owner_phone, drawn_at)
      VALUES (1, 'Finished', 'finished', 'admintoken', 'Olivia', '079 100 00 09', '2026-12-01 10:00:00');
    INSERT INTO participants (id, draw_id, name, phone, token, token_expires_at) VALUES
      (1, 1, 'Anna', '079 100 00 01', 'token-anna', '2099-01-01T00:00:00Z'),
      (2, 1, 'Bea', '0041 79 100 00 02', 'token-bea', '2099-01-01T00:00:00Z'),
      (3, 1, 'Carl', '+41791000003', 'token-carl', '2099-01-01T00:00:00Z');
    INSERT INTO assignments (draw_id, giver_id, receiver_id) VALUES (1, 1, 2), (1, 2, 3), (1, 3, 1);
    INSERT INTO owner_otps (phone, code, expires_at) VALUES ('+41791000002', '123456', '2099-01-01T00:00:00Z');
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
  expect((await db.execute('SELECT drawn_at FROM draws')).rows[0].drawn_at).toBe('2026-12-01 10:00:00');
});

it('rounds from before keep their SMS; rounds made later start without, also after a restart', async () => {
  expect((await db.execute('SELECT sms_allowed FROM draws WHERE id = 1')).rows[0].sms_allowed).toBe(1);
  await db.execute("INSERT INTO draws (id, name, slug, admin_token, owner_name) VALUES (2, 'New', 'new', 'admin2', 'O')");
  for (let i = 0; i < 2; i++) await initDb();
  expect((await db.execute('SELECT id, sms_allowed FROM draws ORDER BY id')).rows.map(r => [r.id, r.sms_allowed])).toEqual([[1, 1], [2, 0]]);
});
