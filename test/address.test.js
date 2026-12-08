import { describe, it, expect } from 'vitest';
import { isEmail, normaliseAddress, isValidEmail, isValidAddress } from '../public/address.js';

describe('address', () => {
  it('tells email addresses from phone numbers', () => {
    expect(isEmail('anna@example.ch')).toBe(true);
    expect(isEmail('079 123 45 67')).toBe(false);
  });

  it('writes email addresses one way', () => {
    expect(normaliseAddress('  Anna.Muster@Example.CH ')).toBe('anna.muster@example.ch');
    expect(normaliseAddress('anna @example.ch')).toBe('anna@example.ch');
  });

  it('leaves phone numbers to normalisePhone', () => {
    expect(normaliseAddress('079 123 45 67')).toBe('+41791234567');
  });

  it('accepts ordinary email addresses', () => {
    for (const e of ['anna@example.ch', 'a.b+wichteln@mail.example.co.uk', 'ANNA@EXAMPLE.CH']) {
      expect(isValidEmail(e)).toBe(true);
    }
  });

  it('refuses what cannot be an email address', () => {
    for (const e of ['anna@', '@example.ch', 'anna@example', 'anna@@example.ch', 'anna@example..ch', `${'a'.repeat(250)}@example.ch`]) {
      expect(isValidEmail(e)).toBe(false);
    }
  });

  it('checks either kind', () => {
    expect(isValidAddress('anna@example.ch')).toBe(true);
    expect(isValidAddress('079 123 45 67')).toBe(true);
    expect(isValidAddress('079 123')).toBe(false);
    expect(isValidAddress('anna@example')).toBe(false);
  });
});
