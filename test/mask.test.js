import { describe, it, expect } from 'vitest';
import { maskName, maskPhone } from '../src/mask.js';

describe('maskName', () => {
  it.each([
    ['Anna', 'A***'],
    ['  anna maria ', 'a***'],
    ['Al', 'A***'],
    ['Émile', 'É***'],
    ['Émile', 'É***'],
    ['𠮷田', '𠮷***'],
  ])('keeps only the first letter of %j', (name, masked) => expect(maskName(name)).toBe(masked));

  it.each(['A', 'É', '', '   ', undefined, null, '🎅 Santa', '+41791000001', '\u001b[31mAnna'])(
    'hides %j completely', (name) => expect(maskName(name)).toBe('***'),
  );
});

describe('maskPhone', () => {
  it.each([
    ['+41791000001', '+41 *** 01'],
    ['+491712345678', '+49 *** 78'],
    ['+12025550143', '+1 *** 43'],
    ['+79161234567', '+7 *** 67'],
    ['+423123456789', '+423 *** 89'],
  ])('keeps the country code and last two digits of %s', (phone, masked) => expect(maskPhone(phone)).toBe(masked));

  it.each(['0791000001', '017123456789', '+41', '+123456', '+1234567890123456', '+41 79 100 00 01', 'abc', '', undefined, null])(
    'hides %j completely', (phone) => expect(maskPhone(phone)).toBe('***'),
  );
});
