// Writes the database schema that a commit's code creates, for the upgrade test.
// Usage: node scripts/live-schema.js <commit> (the one that is live; needs the git history)
import { execFileSync } from 'child_process';
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { resolve } from 'path';
import { pathToFileURL } from 'url';

const OUT = 'test/fixtures/live-2026-12.sql';
const commit = process.argv[2];
if (!/^[0-9a-f]{7,40}$/.test(commit ?? '')) {
  console.error('Which commit is live? For example: node scripts/live-schema.js 8dd5cb4');
  process.exit(2);
}

const dir = mkdtempSync(`${tmpdir()}/secret-clause-live-`);
try {
  const tar = execFileSync('git', ['archive', commit, 'src', 'public', 'package.json'], { maxBuffer: 256 * 1024 * 1024 });
  execFileSync('tar', ['-x', '-C', dir], { input: tar });
  symlinkSync(resolve('node_modules'), `${dir}/node_modules`);

  delete process.env.TURSO_DATABASE_URL; // only ever a new local file
  process.env.DB_PATH = `${dir}/live.db`;
  const { db, initDb } = await import(pathToFileURL(`${dir}/src/db.js`));
  await initDb();
  const { rows } = await db.execute("SELECT sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' ORDER BY rootpage");
  db.close();
  writeFileSync(OUT, `-- Database of the version that is live (commit ${commit.slice(0, 7)}).\n${rows.map(r => `${r.sql};`).join('\n')}\n`);
  console.log(`Wrote ${OUT} from ${commit.slice(0, 7)}.`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
