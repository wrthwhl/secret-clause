// Partly hides personal data for the live log. Anything unexpected is hidden completely.

const HIDDEN = '***';

// "Anna" → "A***". A one-letter name would be shown whole, so it is hidden, as is one not starting with a letter.
export function maskName(name) {
  const chars = [...String(name ?? '').trim().normalize('NFC')];
  return chars.length > 1 && /^\p{L}$/u.test(chars[0]) ? `${chars[0]}${HIDDEN}` : HIDDEN;
}

// Country codes are 1 digit (1, 7), one of these 2 digits, or else 3.
const TWO_DIGIT_CODES = new Set(('20 27 30 31 32 33 34 36 39 40 41 43 44 45 46 47 48 49 51 52 53 54 55 56 57 58 '
  + '60 61 62 63 64 65 66 81 82 84 86 90 91 92 93 94 95 98').split(' '));

// "+41791000001" → "+41 *** 01". Only for numbers in the normalised form (see public/phone.js).
export function maskPhone(phone) {
  const p = String(phone ?? '');
  if (!/^\+[1-9]\d{6,14}$/.test(p)) return HIDDEN;
  const digits = p.slice(1);
  const length = /^[17]/.test(digits) ? 1 : TWO_DIGIT_CODES.has(digits.slice(0, 2)) ? 2 : 3;
  return `+${digits.slice(0, length)} ${HIDDEN} ${digits.slice(-2)}`;
}

// "anna@example.ch" → "a***@***": the domain can name a person or a family too. Phone numbers as maskPhone.
export function maskAddress(address) {
  const a = String(address ?? '');
  if (!a.includes('@')) return maskPhone(a);
  return /^\p{L}/u.test(a) ? `${[...a][0]}${HIDDEN}@${HIDDEN}` : `${HIDDEN}@${HIDDEN}`;
}
