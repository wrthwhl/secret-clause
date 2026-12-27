// Reminders of a draw before the round's end date, the date all giving should be done. Dates are 'YYYY-MM-DD', UTC.

// Days before the end date: 3 months, 3 weeks and 3 days, unless a participant chooses their own.
export const DEFAULT_REMINDER_DAYS = [90, 21, 3];
export const MAX_REMINDERS = 5;
const MAX_DAYS_BEFORE = 365;
// A reminder that couldn't go out on its day is still sent this many days later, then dropped.
const LATE_DAYS = 2;
const DAY = 24 * 60 * 60 * 1000;

const toDay = (date) => Date.parse(`${date.slice(0, 10)}T00:00:00Z`) / DAY;

export const today = (now = new Date()) => now.toISOString().slice(0, 10);

// An end date must be a real date after today and at most 13 months ahead.
export function isValidEndDate(value, now = new Date()) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || today(date) !== value) return false; // e.g. 30 February
  const latest = new Date(now);
  latest.setUTCMonth(latest.getUTCMonth() + 13);
  return value > today(now) && value <= today(latest);
}

// A participant's choice as sent by the page: whole days, at most MAX_REMINDERS, none twice. null if it isn't one.
export function cleanReminderDays(days) {
  if (!Array.isArray(days) || !days.every(d => Number.isInteger(d) && d >= 1 && d <= MAX_DAYS_BEFORE)) return null;
  const unique = [...new Set(days)].sort((a, b) => b - a);
  return unique.length <= MAX_REMINDERS ? unique : null;
}

// Stored as '90,21,3'; NULL means the defaults, '' means none.
export const reminderDays = (stored) =>
  (stored == null ? DEFAULT_REMINDER_DAYS : String(stored).split(',').filter(Boolean).map(Number));

// Which reminder to send today, as its number of days before the end date, or null. None for a day on or before
// the draw (they've only just heard), and none from the end date on. If two are waiting, only the nearer one.
export function dueReminder({ endDate, drawnAt, days, now = new Date() }) {
  if (!endDate || !drawnAt) return null;
  const end = toDay(endDate), at = toDay(today(now)), drawn = toDay(drawnAt);
  if (at >= end) return null;
  const due = days.filter(d => end - d <= at && at <= end - d + LATE_DAYS && end - d > drawn);
  return due.length ? Math.min(...due) : null;
}
