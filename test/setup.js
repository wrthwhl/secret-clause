import { rmSync } from 'fs';

// Use a dedicated temp DB for tests; wipe any leftover from a prior run.
const TEST_DB = '/tmp/test-secret-clause.db';
try { rmSync(TEST_DB); } catch {}

// Tests never read the local .env (src/app.js loads it with dotenv): its values, such as DEV_LOG_OTP=1,
// would change what the tests see. Every setting a test needs is set here or in the test itself.
process.env.DOTENV_CONFIG_PATH = '/nonexistent/secret-clause-test.env';

// Nor anything from the shell or the Netlify build: with the site's settings, tests would use (and empty) the live
// database, send real emails, or fail on its limits.
const APP_SETTING = /^(TURSO_|TWILIO_|RESEND_|EMAIL_|SMS_|ADMIN|ALERT_EMAIL|CREATION_SECRET|RELEASE_CHECK_SECRET|DEV_LOG_OTP|NODE_ENV$|HOST$|PORT$)/;
for (const name of Object.keys(process.env)) if (APP_SETTING.test(name)) delete process.env[name];
process.env.NODE_ENV = 'test';

process.env.DB_PATH = TEST_DB;
process.env.BASE_URL = 'http://localhost:3000';
process.env.TWILIO_ACCOUNT_SID = 'ACtest';
process.env.TWILIO_AUTH_TOKEN = 'testtoken';
process.env.TWILIO_PHONE_NUMBER = '+15000000000';
// SMS on for the app; rounds still need their own switch (sms_allowed), off for new ones.
process.env.SMS_ENABLED = '1';
// The app admin: their email is in ADMINS; tests add their account with the phone (test/admin.js).
// Test rounds are for app admins only.
process.env.ADMINS = 'admin@example.ch';
