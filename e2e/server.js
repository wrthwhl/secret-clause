// Runs the real app with an empty database. Nothing is sent: SMS and emails are written to a file the tests read.
import { register } from 'module';
import { mkdirSync, rmSync, appendFileSync } from 'fs';
import { PORT, DIR, INBOX, RELEASE_SECRET } from './settings.js';

rmSync(DIR, { recursive: true, force: true });
mkdirSync(DIR, { recursive: true });

// Every setting is made here, so no real one from .env or the shell is used.
Object.assign(process.env, {
  DOTENV_CONFIG_PATH: '/dev/null', TURSO_DATABASE_URL: '', TURSO_AUTH_TOKEN: '', CREATION_SECRET: '', ADMINS: 'admin@example.ch', RELEASE_CHECK_SECRET: RELEASE_SECRET,
  DEV_LOG_OTP: '', SMS_DAILY_LIMIT: '', SMS_ENABLED: '1', EMAIL_DAILY_LIMIT: '', RESEND_API_KEY: 'e2e', EMAIL_FROM: 'Secret Clause <test@example.ch>', NODE_ENV: 'test', DB_PATH: `${DIR}/e2e.db`, SMS_INBOX: INBOX,
  TWILIO_ACCOUNT_SID: 'ACfake', TWILIO_AUTH_TOKEN: 'fake', TWILIO_API_KEY_SID: '', TWILIO_API_KEY_SECRET: '',
  TWILIO_PHONE_NUMBER: '+15000000000', BASE_URL: `http://localhost:${PORT}`, PORT: String(PORT),
});

register('./replace-twilio.js', import.meta.url);

// Emails go to the same file as SMS: subject and text as one message to that address.
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, options) => {
  if (!String(url).startsWith('https://api.resend.com/')) return realFetch(url, options);
  const { to: [to], subject, text } = JSON.parse(options.body);
  appendFileSync(INBOX, `${JSON.stringify({ to, body: `${subject}\n${text}` })}\n`);
  return new Response(JSON.stringify({ id: 'e2e' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
};

await import('../src/index.js');

// The app admin (ADMINS above) with the phone the release check texts.
const { db } = await import('../src/db.js');
await db.execute("INSERT OR IGNORE INTO users (email, phone) VALUES ('admin@example.ch', '+41790000000')");
