// Runs once a day on Netlify (a scheduled function), in the morning in Switzerland: sends the reminders due today.
import { initDb } from '../src/db.js';
import { sendReminders } from '../src/app.js';

export default async () => {
  await initDb();
  console.log(`Reminders: ${await sendReminders()} sent.`);
  return new Response(null, { status: 204 });
};

export const config = { schedule: '0 7 * * *' };
