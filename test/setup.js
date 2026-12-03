import { rmSync } from 'fs';

// Use a dedicated temp DB for tests; wipe any leftover from a prior run.
const TEST_DB = '/tmp/test-secret-clause.db';
try { rmSync(TEST_DB); } catch {}

process.env.DB_PATH = TEST_DB;
process.env.BASE_URL = 'http://localhost:3000';
process.env.TWILIO_ACCOUNT_SID = 'ACtest';
process.env.TWILIO_AUTH_TOKEN = 'testtoken';
process.env.TWILIO_PHONE_NUMBER = '+15000000000';
// Disable creation secret by default
delete process.env.CREATION_SECRET;

// The phone the tests' organiser logs in with; test rounds are for app admins only.
process.env.ADMIN_PHONES = '+41 70 000 00 00';
