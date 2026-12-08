import { normaliseAddress, isEmail } from '../public/address.js';

// The app admins' email addresses, from ADMINS (comma-separated). Empty if it isn't set.
export const adminEmails = () => (process.env.ADMINS ?? '').split(',').map(a => normaliseAddress(a)).filter(a => a && isEmail(a));
