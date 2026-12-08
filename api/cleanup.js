// Runs once a day on Netlify (a scheduled function), independent of visits: deletes old rounds, then unused accounts.
import { initDb } from '../src/db.js';
import { deleteOldRounds, deleteUnusedAccounts } from '../src/cleanup.js';

export default async () => {
  await initDb();
  const deleted = await deleteOldRounds();
  const accounts = await deleteUnusedAccounts();
  console.log(`Cleanup: ${deleted} old round(s) and ${accounts} unused account(s) deleted.`);
  return new Response(null, { status: 204 });
};

export const config = { schedule: '@daily' };
