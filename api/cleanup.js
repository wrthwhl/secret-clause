// Runs once a day on Netlify (a scheduled function), independent of visits: deletes old rounds.
import { initDb } from '../src/db.js';
import { deleteOldRounds } from '../src/cleanup.js';

export default async () => {
  await initDb();
  const deleted = await deleteOldRounds();
  console.log(`Cleanup: ${deleted} old round(s) deleted.`);
  return new Response(null, { status: 204 });
};

export const config = { schedule: '@daily' };
