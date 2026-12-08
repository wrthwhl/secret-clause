// Runs the real app with an empty database. Nothing is sent: SMS are written to a file the tests read.
import { register } from 'module';
import { mkdirSync, rmSync } from 'fs';
import { PORT, DIR, INBOX, RELEASE_SECRET } from './settings.js';

rmSync(DIR, { recursive: true, force: true });
mkdirSync(DIR, { recursive: true });

// Every setting is made here, so no real one from .env or the shell is used.
Object.assign(process.env, {
  DOTENV_CONFIG_PATH: '/dev/null', TURSO_DATABASE_URL: '', TURSO_AUTH_TOKEN: '', CREATION_SECRET: '', ADMIN_PHONES: '+41790000000', RELEASE_CHECK_SECRET: RELEASE_SECRET,
  DEV_LOG_OTP: '', SMS_DAILY_LIMIT: '', SMS_ENABLED: '1', EMAIL_DAILY_LIMIT: '', RESEND_API_KEY: '', EMAIL_FROM: '', NODE_ENV: 'test', DB_PATH: `${DIR}/e2e.db`, SMS_INBOX: INBOX,
  TWILIO_ACCOUNT_SID: 'ACfake', TWILIO_AUTH_TOKEN: 'fake', TWILIO_API_KEY_SID: '', TWILIO_API_KEY_SECRET: '',
  TWILIO_PHONE_NUMBER: '+15000000000', BASE_URL: `http://localhost:${PORT}`, PORT: String(PORT),
});

register('./replace-twilio.js', import.meta.url);
await import('../src/index.js');
