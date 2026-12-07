// Saves a full copy of the database as SQL, to a file outside this folder.
//   node --env-file=.env scripts/backup-db.js ~/Backups/secret-clause
// Uses TURSO_DATABASE_URL and TURSO_AUTH_TOKEN (or DB_PATH for a local file), like the app.
// The copy holds names, phone numbers and who gives to whom: it is written readable only by you,
// and never inside the project, so it can't end up in git.
import { createClient } from '@libsql/client';
import { mkdirSync, writeFileSync } from 'fs';
import { resolve, join, relative } from 'path';

const dir = resolve(process.argv[2] || '');
if (!process.argv[2]) { console.error('Say where to save it, e.g. ~/Backups/secret-clause'); process.exit(1); }
if (!relative(process.cwd(), dir).startsWith('..')) { console.error('Save it outside the project folder, so it never ends up in git.'); process.exit(1); }

const url = process.env.TURSO_DATABASE_URL || `file:${process.env.DB_PATH || './data/secret-clause.db'}`;
// Only the region part of the address is shown, e.g. aws-eu-central-1 (Frankfurt).
const region = url.match(/\.((?:aws|gcp|fly)-[a-z0-9-]+)\.turso\.io/)?.[1];
console.log(url.startsWith('file:') ? 'Database: local file' : `Database: Turso, region ${region || 'not in the address'}`);

const db = createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN });
const { rows: tables } = await db.execute(
  "SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_litestream%' ORDER BY name");
const quote = v => v === null ? 'NULL'
  : typeof v === 'number' || typeof v === 'bigint' ? String(v)
  : v instanceof ArrayBuffer ? `X'${Buffer.from(v).toString('hex')}'`
  : `'${String(v).replace(/'/g, "''")}'`;

const out = ['PRAGMA foreign_keys=OFF;', 'BEGIN;'];
for (const { name, sql } of tables) {
  out.push(`${sql};`);
  const { rows, columns } = await db.execute(`SELECT * FROM "${name}"`);
  for (const row of rows) out.push(`INSERT INTO "${name}" (${columns.map(c => `"${c}"`).join(', ')}) VALUES (${columns.map(c => quote(row[c])).join(', ')});`);
  console.log(`  ${name}: ${rows.length} rows`);
}
out.push('COMMIT;');

mkdirSync(dir, { recursive: true, mode: 0o700 });
const file = join(dir, `secret-clause-${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}.sql`);
writeFileSync(file, out.join('\n') + '\n', { mode: 0o600 });
console.log(`Saved: ${file}`);
console.log('To check it: sqlite3 /tmp/restore-test.db < that file');
