import { rmSync } from 'fs';

// Use a dedicated temp DB for tests; wipe any leftover from a prior run.
const TEST_DB = '/tmp/test-secret-clause.db';
try { rmSync(TEST_DB); } catch {}

// Tests never read the local .env (src/app.js loads it with dotenv): its values, such as DEV_LOG_OTP=1,
// would change what the tests see. Every setting a test needs is set here or in the test itself.
process.env.DOTENV_CONFIG_PATH = '/nonexistent/secret-clause-test.env';

// Nor anything from the shell: with these set, tests would use (and empty) a real database or send real emails.
for (const name of ['TURSO_DATABASE_URL', 'TURSO_AUTH_TOKEN', 'RESEND_API_KEY', 'EMAIL_FROM',
  'TWILIO_API_KEY_SID', 'TWILIO_API_KEY_SECRET', 'DEV_LOG_OTP', 'ALERT_EMAIL']) delete process.env[name];

process.env.DB_PATH = TEST_DB;
process.env.BASE_URL = 'http://localhost:3000';
process.env.TWILIO_ACCOUNT_SID = 'ACtest';
process.env.TWILIO_AUTH_TOKEN = 'testtoken';
process.env.TWILIO_PHONE_NUMBER = '+15000000000';
// SMS on for the app; rounds still need their own switch (sms_allowed), off for new ones.
process.env.SMS_ENABLED = '1';
// Disable creation secret by default
delete process.env.CREATION_SECRET;

// The app admin: their email is in ADMINS; tests add their account with the phone (test/admin.js).
// Test rounds are for app admins only.
process.env.ADMINS = 'admin@example.ch';
delete process.env.ADMIN_PHONES;
