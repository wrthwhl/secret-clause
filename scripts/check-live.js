// Checks a running site after a release. It only reads: it sends no SMS and saves nothing.
// Usage: npm run check:live -- https://example.com
const site = process.argv[2]?.replace(/\/$/, '');
if (!site) {
  console.error('Which site? For example: npm run check:live -- https://example.com');
  process.exit(2);
}

const checks = [
  ['start page', '/', 200, /Secret Clause/],
  ['list of rounds', '/draws', 200, /login\.js/],
  ['organiser page', '/draws/check-live/admin', 200, /mainCard/],
  ['texts', '/i18n.js', 200, /admin_link_create/],
  ['phone numbers', '/phone.js', 200, /normalisePhone/],
  ['unknown round (reads the database)', '/api/r/check-live', 404],
  ['unknown join link (reads the database)', '/api/draws/check-live', 404, /link_expired/],
  ['rounds need a login', '/api/my-draws', 401],
  ['unknown organiser', '/api/admin/check-live', 404],
  ['result page', '/reveal.js', 200, /renderReveal/],
  ...['reveal-man', 'reveal-woman', 'reveal-man-shh', 'reveal-woman-shh', 'wink', 'wink-still', 'wink-woman', 'wink-woman-still',
    'draw', 'draw-still', 'draw-woman', 'draw-woman-still', 'start'].map(n => [`Santa: ${n}`, `/santa-${n}.webp`, 200]),
  ['logo', '/santa.png', 200],
  ...['inter', 'playfair-display'].map(n => [`font: ${n}`, `/fonts/${n}-latin-wght-normal.woff2`, 200]),
  ...[['Mr and Mrs Clause', 'santas'], ['pictures', 'pictures'], ['legal notice', 'impressum'], ['privacy', 'privacy']]
    .map(([what, page]) => [`page: ${what}`, `/${page}`, 200, /Secret Clause/]),
  ...['man', 'woman'].map(n => [`Santa's sound: ${n}`, `/santa-reveal-${n}.mp3`, 200]),
  ...[1, 2, 3, 4, 5].map(n => [`English picture ${n}`, `/og/en/${n}.jpg`, 200]),
  ...[1, 2, 3, 4, 5].map(n => [`preview image ${n}`, `/og/${n}.jpg`, 200]),
];

let failed = 0;
for (const [what, path, status, text] of checks) {
  let problem;
  try {
    const r = await fetch(site + path, { signal: AbortSignal.timeout(20000) });
    const body = await r.text();
    if (r.status !== status) problem = `status ${r.status} instead of ${status}`;
    else if (text && !text.test(body)) problem = 'unexpected content';
  } catch (err) {
    problem = err.message;
  }
  if (problem) failed++;
  console.log(`${problem ? 'FAIL' : 'ok  '} ${what}${problem ? `: ${problem}` : ''}`);
}
console.log(failed ? `${failed} of ${checks.length} checks failed.` : `All ${checks.length} checks passed.`);
process.exit(failed ? 1 : 0);
