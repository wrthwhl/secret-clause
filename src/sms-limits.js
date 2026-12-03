import { BlockList, isIP } from 'net';
import { db } from './db.js';
import { normalisePhone } from '../public/phone.js';

// Every SMS asks for a slot here first. Slots live in the database, because serverless instances share no memory.

const DEFAULT_DAILY_LIMIT = 300;

// The whole app's daily limit, a final safety net. SMS_DAILY_LIMIT=0 stops all SMS.
export function dailyLimit(env = process.env) {
  const n = Number.parseInt(env.SMS_DAILY_LIMIT, 10);
  return Number.isInteger(n) && n >= 0 ? n : DEFAULT_DAILY_LIMIT;
}

// Anyone can trigger these without being signed in, so they also count per IP address.
const PUBLIC_EVENTS = ['otp', 'check_invite'];
const RESEND_EVENTS = ['invite_resent', 'assignment_resent', 'check_invite'];
// The draw's own messages aren't here: they must not run into the round's limit halfway through.
const ORGANISER_EVENTS = ['invite', 'added', 'invite_resent', 'assignment_resent'];

export class SmsLimitError extends Error {
  // daily: waiting a few minutes won't help
  // codes: this phone has used up its login codes for the day
  constructor({ daily = false, codes = false } = {}) { super('Could not send SMS.'); Object.assign(this, { daily, codes }); }
}

// One key per phone, so spelling can't get around a limit.
export function phoneKey(phone) {
  return normalisePhone(phone).replace(/\D/g, '');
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
// at the same moment can't slip past a limit together. A failed SMS keeps its slot.
export async function takeSmsSlot(event, { phone, drawId = null, ip = null }) {
  await db.execute("DELETE FROM sms_slots WHERE created_at < datetime('now', '-1 day')");

  const key = phoneKey(phone);
  const where = [];
  const args = [event, key, drawId, ip];
  const limit = (max, age, condition, ...values) => {
    where.push(`(SELECT COUNT(*) FROM sms_slots WHERE created_at > datetime('now', '${age}') AND ${condition}) < ?`);
    args.push(...values, max);
  };
  const oneOf = (events) => `event IN (${events.map(e => `'${e}'`).join(', ')})`;

  limit(dailyLimit(), '-1 day', '1 = 1');
  if (event === 'otp') {
    limit(3, '-10 minutes', "event = 'otp' AND phone = ?", key);
    limit(10, '-1 day', "event = 'otp' AND phone = ?", key);
  }
  if (PUBLIC_EVENTS.includes(event) && ip) limit(20, '-1 hour', `${oneOf(PUBLIC_EVENTS)} AND ip = ?`, ip);
  if (RESEND_EVENTS.includes(event)) {
    limit(1, '-10 minutes', `${oneOf(RESEND_EVENTS)} AND draw_id = ? AND phone = ?`, drawId, key);
    limit(3, '-1 day', `${oneOf(RESEND_EVENTS)} AND draw_id = ? AND phone = ?`, drawId, key);
  }
  if (ORGANISER_EVENTS.includes(event)) limit(100, '-1 day', `${oneOf(ORGANISER_EVENTS)} AND draw_id = ?`, drawId);

  const { rowsAffected } = await db.execute({
    sql: `INSERT INTO sms_slots (event, phone, draw_id, ip) SELECT ?, ?, ?, ? WHERE ${where.join(' AND ')}`,
    args,
  });
  if (!rowsAffected) {
    const { rows: [n] } = await db.execute({
      sql: `SELECT COUNT(*) AS total, COALESCE(SUM(event = 'otp' AND phone = ?), 0) AS codes
            FROM sms_slots WHERE created_at > datetime('now', '-1 day')`,
      args: [key],
    });
    const codes = event === 'otp' && Number(n.codes) >= 10;
    throw new SmsLimitError({ daily: codes || Number(n.total) >= dailyLimit(), codes });
  }
}
