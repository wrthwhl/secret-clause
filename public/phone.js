// Used by the pages and by the server (src/).

// One spelling per phone: +41791234567, however it is typed (079 123 45 67, 0041 79…, +41 (0)79…).
// A national number without a country code counts as Swiss only if it has the Swiss length; anything else
// is left as typed, as guessing a country could text a stranger.
export function normalisePhone(phone) {
  const p = String(phone).replace(/[‎‏‪-‮⁦-⁩]/g, '').replace(/\(0\)/g, '').replace(/[\s().\/\-‐-―]/g, '');
  if (/^00[1-9]\d{6,13}$/.test(p)) return normalisePhone(`+${p.slice(2)}`);
  if (/^0[1-9]\d{8}$/.test(p)) return `+41${p.slice(1)}`;
  if (/^\+410\d{9}$/.test(p)) return `+41${p.slice(4)}`;
  if (/^\+[1-9]\d{6,14}$/.test(p)) return p;
  return String(phone).trim().replace(/\s+/g, '');
}

// Whether a number (already normalised) can be real. Swiss numbers have a fixed length; others are only roughly checked.
export function isValidPhone(phone) {
  const p = normalisePhone(phone);
  return p.startsWith('+41') ? /^\+41[1-9]\d{8}$/.test(p) : /^\+[1-9]\d{6,14}$/.test(p);
}
