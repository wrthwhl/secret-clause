// Sends one real SMS through a running site, to its first app admin, and waits until Twilio says it arrived.
// Usage: npm run check:sms -- https://example.com (RELEASE_CHECK_SECRET must be set, as on the site)
import 'dotenv/config';

const WAIT_MS = 3000;
const GIVE_UP_MS = 2 * 60 * 1000;

const site = process.argv[2]?.replace(/\/$/, '');
const secret = process.env.RELEASE_CHECK_SECRET;
const stop = (text, code = 1) => { console.error(text); process.exit(code); };

if (!site) stop('Which site? For example: npm run check:sms -- https://example.com', 2);
if (!secret) stop('RELEASE_CHECK_SECRET is not set.', 2);
if (!site.startsWith('https://') && new URL(site).hostname !== 'localhost') stop('The secret is only sent over https.', 2);

async function call(path, method = 'GET') {
  const r = await fetch(`${site}/api/release-check/sms${path}`, {
    method, headers: { authorization: `Bearer ${secret}` }, redirect: 'error', signal: AbortSignal.timeout(20000),
  }).catch(err => stop(`The site did not answer: ${err.message}`));
  const data = await r.json().catch(() => ({}));
  if (r.status === 404) stop('The site refused: the secret differs, or it is not set there.');
  if (!r.ok) stop(data.error ?? `Status ${r.status}`);
  return data;
}

const { id } = await call('', 'POST');
console.log('Sent. Waiting for delivery …');
let status;
for (const start = Date.now(); Date.now() - start < GIVE_UP_MS;) {
  const now = await call(`/${id}`);
  status = now.status;
  if (status === 'delivered') {
    console.log('The SMS arrived.');
    process.exit(0);
  }
  if (['failed', 'undelivered', 'canceled'].includes(status)) stop(`The SMS did not arrive: ${status}${now.errorCode ? ` (code ${now.errorCode})` : ''}.`);
  await new Promise(done => setTimeout(done, WAIT_MS));
}
stop(`No word of delivery after ${GIVE_UP_MS / 60000} minutes. Last status: ${status}.`);
