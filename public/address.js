// Used by the pages and by the server (src/).
// A person's address is a phone number or an email address: who they are, and where their messages go.
import { normalisePhone, isValidPhone } from './phone.js';

// An address with an @ is an email address; anything else is a phone number.
export const isEmail = (address) => String(address).includes('@');

// One spelling per address: email addresses trimmed and in lower case, phone numbers as normalisePhone writes them.
export function normaliseAddress(address) {
  const a = String(address).trim();
  return isEmail(a) ? a.replace(/\s+/g, '').toLowerCase() : normalisePhone(a);
}

// Deliberately simple: one @, something before it, a dot in the domain, no spaces, and not longer than email allows.
// The real check is whether the code arrives.
export function isValidEmail(email) {
  const e = normaliseAddress(email);
  return e.length <= 254 && /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(e);
}

export function isValidAddress(address) {
  return isEmail(address) ? isValidEmail(address) : isValidPhone(address);
}
