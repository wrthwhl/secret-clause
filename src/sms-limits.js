import { BlockList, isIP } from 'net';
import { db } from './db.js';
import { normaliseAddress, isEmail } from '../public/address.js';

// Every SMS and every email asks for a slot here first. Slots live in the database, because serverless instances
// share no memory. The table is still called sms_slots; its phone column holds the address, phone or email.

const DEFAULT_DAILY_LIMIT = 300;

// The whole app's daily limit, a final safety net. SMS_DAILY_LIMIT=0 stops all SMS.
export function dailyLimit(env = process.env) {
  const n = Number.parseInt(env.SMS_DAILY_LIMIT, 10);
  return Number.isInteger(n) && n >= 0 ? n : DEFAULT_DAILY_LIMIT;
}

// The same for email, counted apart so emails never use up the SMS budget or the other way round.
// The default is Resend's free daily allowance. EMAIL_DAILY_LIMIT=0 stops all email.
const DEFAULT_EMAIL_DAILY_LIMIT = 100;
export function emailDailyLimit(env = process.env) {
  const n = Number.parseInt(env.EMAIL_DAILY_LIMIT, 10);
  return Number.isInteger(n) && n >= 0 ? n : DEFAULT_EMAIL_DAILY_LIMIT;
}

// SQL: whether a slot is for an email address. Phone keys hold digits only, so they never have an @.
const EMAIL_SLOT = "phone LIKE '%@%'";

// Anyone can trigger these without being signed in, so they also count per IP address.
const PUBLIC_EVENTS = ['otp', 'check_invite'];
const RESEND_EVENTS = ['invite_resent', 'assignment_resent', 'check_invite'];
// The draw's own messages aren't here: they must not run into the round's limit halfway through.
const ORGANISER_EVENTS = ['invite', 'added', 'invite_resent', 'assignment_resent'];

// A code refused by a limit, noted once per number and join link. It is no SMS, so no limit counts it.
const REFUSED = 'otp_refused';
const MAX_REFUSED = 100;

function noteRefused(key, linkId) {
  return db.execute({
    sql: `INSERT INTO sms_slots (event, phone, link_id) SELECT '${REFUSED}', ?, ?
          WHERE NOT EXISTS (SELECT 1 FROM sms_slots WHERE event = '${REFUSED}' AND phone = ? AND link_id = ?)
            AND (SELECT COUNT(*) FROM sms_slots WHERE event = '${REFUSED}' AND link_id = ?) < ?`,
    args: [key, linkId, key, linkId, linkId, MAX_REFUSED],
  });
}

// For a code that failed to send, so it doesn't count as received.
export const unlinkSmsSlot = (id) => db.execute({ sql: 'UPDATE sms_slots SET link_id = NULL WHERE id = ?', args: [id] });

// SQL: how many numbers got a code, or were refused one, through the link. Slots live as long as a link does: a day.
export const linkCounts = `
  (SELECT COUNT(DISTINCT phone) FROM sms_slots WHERE link_id = join_links.id AND event = 'otp') AS codes,
  (SELECT COUNT(*) FROM sms_slots WHERE link_id = join_links.id AND event = '${REFUSED}') AS refused`;

export class SmsLimitError extends Error {
  // daily: waiting a few minutes won't help
  // codes: this phone has used up its login codes for the day
  constructor({ daily = false, codes = false } = {}) { super('Could not send SMS.'); Object.assign(this, { daily, codes }); }
}

// One key per address, so spelling can't get around a limit: digits only for a phone, the tidied-up email address.
export function phoneKey(address) {
  const a = normaliseAddress(address);
  return isEmail(a) ? a : a.replace(/\D/g, '');
}

// https://www.cloudflare.com/ips/
const cloudflare = new BlockList();
for (const range of [
  '173.245.48.0/20', '103.21.244.0/22', '103.22.200.0/22', '103.31.4.0/22', '141.101.64.0/18', '108.162.192.0/18',
  '190.93.240.0/20', '188.114.96.0/20', '197.234.240.0/22', '198.41.128.0/17', '162.158.0.0/15', '104.16.0.0/13',
  '104.24.0.0/14', '172.64.0.0/13', '131.0.72.0/22',
  '2400:cb00::/32', '2606:4700::/32', '2803:f800::/32', '2405:b500::/32', '2405:8100::/32', '2a06:98c0::/29', '2c0f:f248::/32',
]) {
  const [net, bits] = range.split('/');
  cloudflare.addSubnet(net, Number(bits), net.includes(':') ? 'ipv6' : 'ipv4');
}

// Netlify sets x-nf-client-connection-ip. Cloudflare's own header counts only if Cloudflare really made the
// request, as anyone calling Netlify directly could make it up.
export function clientIp(req) {
  const ip = req.headers['x-nf-client-connection-ip'] || req.socket?.remoteAddress || null;
  const version = isIP(ip ?? '');
  const visitor = req.headers['cf-connecting-ip'];
  if (version && isIP(visitor ?? '') && cloudflare.check(ip, version === 6 ? 'ipv6' : 'ipv4')) return visitor;
  return ip;
}

// Takes a slot for one SMS, or throws SmsLimitError. Checking and taking is one statement, so requests arriving
// at the same moment can't slip past a limit together. A failed SMS keeps its slot. Returns the slot's id.
export async function takeSmsSlot(event, { phone, drawId = null, ip = null, linkId = null }) {
  await db.execute("DELETE FROM sms_slots WHERE created_at < datetime('now', '-1 day')");

  const key = phoneKey(phone);
  const where = [];
  const args = [event, key, drawId, ip, linkId];
  const limit = (max, age, condition, ...values) => {
    where.push(`(SELECT COUNT(*) FROM sms_slots WHERE created_at > datetime('now', '${age}') AND ${condition}) < ?`);
    args.push(...values, max);
  };
  const oneOf = (events) => `event IN (${events.map(e => `'${e}'`).join(', ')})`;

  const email = isEmail(key);
  const channel = email ? EMAIL_SLOT : `NOT ${EMAIL_SLOT}`;
  const appLimit = email ? emailDailyLimit() : dailyLimit();
  limit(appLimit, '-1 day', `event <> '${REFUSED}' AND ${channel}`);
  if (event === 'otp') {
    limit(3, '-10 minutes', "event = 'otp' AND phone = ?", key);
    limit(10, '-1 day', "event = 'otp' AND phone = ?", key);
  }
  if (event === 'release_check') limit(3, '-1 day', "event = 'release_check'");
  if (PUBLIC_EVENTS.includes(event) && ip) limit(20, '-1 hour', `${oneOf(PUBLIC_EVENTS)} AND ip = ?`, ip);
  if (RESEND_EVENTS.includes(event)) {
    limit(1, '-10 minutes', `${oneOf(RESEND_EVENTS)} AND draw_id = ? AND phone = ?`, drawId, key);
    limit(3, '-1 day', `${oneOf(RESEND_EVENTS)} AND draw_id = ? AND phone = ?`, drawId, key);
  }
  if (ORGANISER_EVENTS.includes(event)) limit(100, '-1 day', `${oneOf(ORGANISER_EVENTS)} AND draw_id = ?`, drawId);

  const { rowsAffected, lastInsertRowid } = await db.execute({
    sql: `INSERT INTO sms_slots (event, phone, draw_id, ip, link_id) SELECT ?, ?, ?, ?, ? WHERE ${where.join(' AND ')}`,
    args,
  });
  if (!rowsAffected) {
    const { rows: [n] } = await db.execute({
      sql: `SELECT COALESCE(SUM(event <> '${REFUSED}' AND ${channel}), 0) AS total, COALESCE(SUM(event = 'otp' AND phone = ?), 0) AS codes
            FROM sms_slots WHERE created_at > datetime('now', '-1 day')`,
      args: [key],
    });
    const codes = event === 'otp' && Number(n.codes) >= 10;
    const daily = codes || Number(n.total) >= appLimit;
    // Only the number's and the address's own limits say something about the link, not the app's.
    if (linkId && (codes || !daily)) await noteRefused(key, linkId);
    throw new SmsLimitError({ daily, codes });
  }
  return Number(lastInsertRowid);
}
