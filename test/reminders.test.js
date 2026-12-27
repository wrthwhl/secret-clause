import { describe, it, expect } from 'vitest';
import { dueReminder, isValidEndDate, cleanReminderDays, reminderDays, DEFAULT_REMINDER_DAYS } from '../src/reminders.js';

const now = new Date('2027-03-10T08:00:00Z');

describe('end date', () => {
  it('is a real day after today, at most 13 months ahead', () => {
    for (const ok of ['2027-03-11', '2027-12-24', '2028-04-10']) expect(isValidEndDate(ok, now), ok).toBe(true);
    for (const bad of ['2027-03-10', '2026-12-24', '2028-04-11', '2027-02-30', '24.12.2027', '', null, 5]) {
      expect(isValidEndDate(bad, now), String(bad)).toBe(false);
    }
  });
});

describe('a participant\'s reminders', () => {
  it('are the defaults until chosen, and can be none', () => {
    expect(reminderDays(null)).toEqual(DEFAULT_REMINDER_DAYS);
    expect(reminderDays('')).toEqual([]);
    expect(reminderDays('30,1')).toEqual([30, 1]);
  });

  it('are up to five different whole days within a year', () => {
    expect(cleanReminderDays([3, 90, 3])).toEqual([90, 3]);
    expect(cleanReminderDays([])).toEqual([]);
    for (const bad of [null, '3', [0], [366], [1.5], [1, 2, 3, 4, 5, 6]]) expect(cleanReminderDays(bad), String(bad)).toBeNull();
  });
});

describe('which reminder is due', () => {
  const due = (endDate, { drawnAt = '2027-01-01 12:00:00', days = DEFAULT_REMINDER_DAYS } = {}) =>
    dueReminder({ endDate, drawnAt, days, now });

  it('is the one whose day it is, or was up to two days ago', () => {
    expect(due('2027-03-13')).toBe(3);
    expect(due('2027-03-31')).toBe(21);
    expect(due('2027-06-08')).toBe(90);
    expect(due('2027-03-11')).toBe(3); // two days late
    expect(due('2027-03-31', { days: [24] })).toBe(null); // three days late
    expect(due('2027-03-14')).toBe(null); // tomorrow
  });

  it('is never sent without a date or a draw, on or after the end date, or for a day up to the draw', () => {
    expect(due(null)).toBe(null);
    expect(due('2027-03-13', { drawnAt: null })).toBe(null);
    expect(due('2027-03-10', { days: [1] })).toBe(null);
    expect(due('2027-03-31', { drawnAt: '2027-03-10 07:00:00' })).toBe(null);
    expect(due('2027-03-13', { days: [] })).toBe(null);
  });

  it('is only the nearer one when two are waiting', () => {
    expect(due('2027-03-13', { days: [4, 3] })).toBe(3);
  });
});
