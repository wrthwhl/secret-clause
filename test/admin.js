import { db } from '../src/db.js';

// The app admin of the tests: email in ADMINS (test/setup.js) and this phone, on one account.
export const ADMIN_EMAIL = 'admin@example.ch';
export const ADMIN = '+41700000000';

// Adds the admin's account. Call it after a test file empties the users table.
export const seedAdmin = () => db.execute({
  sql: 'INSERT OR IGNORE INTO users (email, phone) VALUES (?, ?)', args: [ADMIN_EMAIL, ADMIN],
});
