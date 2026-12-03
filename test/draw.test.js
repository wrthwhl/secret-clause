import { describe, it, expect } from 'vitest';
import { drawAssignments, isValidDraw } from '../src/draw.js';

const p = (n) => Array.from({ length: n }, (_, i) => ({ id: i + 1 }));

describe('drawAssignments', () => {
  it('no participant gives to themselves (100 runs)', () => {
    for (let i = 0; i < 100; i++) {
      const result = drawAssignments(p(5));
      expect(result).not.toBeNull();
      for (const { giverId, receiverId } of result) {
        expect(giverId).not.toBe(receiverId);
      }
    }
  });

  it('every id appears exactly once as giver and once as receiver', () => {
    const participants = p(6);
    const result = drawAssignments(participants);
    expect(result).not.toBeNull();
    expect(result.map(r => r.giverId).sort((a, b) => a - b))
      .toEqual(participants.map(p => p.id).sort((a, b) => a - b));
    expect(result.map(r => r.receiverId).sort((a, b) => a - b))
      .toEqual(participants.map(p => p.id).sort((a, b) => a - b));
  });

  it('works with the minimum of 2 participants', () => {
    const result = drawAssignments(p(2));
    expect(result).not.toBeNull();
    expect(result[0].giverId).not.toBe(result[0].receiverId);
  });

  it('works with 10 participants', () => {
    const result = drawAssignments(p(10));
    expect(result).not.toBeNull();
    expect(result).toHaveLength(10);
  });

  it('respects exclusions (50 runs)', () => {
    for (let i = 0; i < 50; i++) {
      const result = drawAssignments(p(5), [{ a: 1, b: 2 }]);
      expect(result).not.toBeNull();
      for (const { giverId, receiverId } of result) {
        expect(giverId === 1 && receiverId === 2).toBe(false);
        expect(giverId === 2 && receiverId === 1).toBe(false);
      }
    }
  });

  it('returns null when no valid draw exists (2 participants, mutually excluded)', () => {
    // With 2 people and both directions blocked, it's impossible
    const result = drawAssignments(p(2), [{ a: 1, b: 2 }]);
    expect(result).toBeNull();
  });

  it('returns null when every possible assignment is excluded', () => {
    // 3 participants, block everything → impossible
    const exclusions = [
      { a: 1, b: 2 }, { a: 1, b: 3 },
      { a: 2, b: 1 }, { a: 2, b: 3 },
      { a: 3, b: 1 }, { a: 3, b: 2 },
    ];
    const result = drawAssignments(p(3), exclusions);
    expect(result).toBeNull();
  });
});

describe('fairness', () => {
  it('makes all 9 possible draws of 4 people about equally likely', () => {
    const people = [1, 2, 3, 4].map(id => ({ id }));
    const counts = {};
    const runs = 18000;
    for (let i = 0; i < runs; i++) {
      const key = drawAssignments(people).map(a => a.receiverId).join('');
      counts[key] = (counts[key] ?? 0) + 1;
    }
    expect(Object.keys(counts)).toHaveLength(9);
    // 2000 expected each, standard deviation about 42: 300 is over 7 of them, so chance alone won't fail this.
    for (const n of Object.values(counts)) expect(Math.abs(n - runs / 9)).toBeLessThan(300);
  });
});

describe('isValidDraw', () => {
  const people = [1, 2, 3].map(id => ({ id }));
  const draw = (...receivers) => receivers.map((receiverId, i) => ({ giverId: i + 1, receiverId }));
  it('accepts a proper draw', () => expect(isValidDraw(people, draw(2, 3, 1))).toBe(true));
  it('rejects someone having themselves', () => expect(isValidDraw(people, draw(1, 3, 2))).toBe(false));
  it('rejects someone receiving twice', () => expect(isValidDraw(people, draw(2, 3, 2))).toBe(false));
  it('rejects someone missing', () => expect(isValidDraw(people, draw(2, 1))).toBe(false));
  it('rejects someone giving twice', () => {
    expect(isValidDraw(people, [...draw(2, 3).slice(0, 2), { giverId: 1, receiverId: 1 }])).toBe(false);
  });

  it('accepts every draw the app makes', () => {
    for (let n = 2; n <= 30; n++) {
      const group = Array.from({ length: n }, (_, i) => ({ id: i + 1 }));
      for (let i = 0; i < 200; i++) expect(isValidDraw(group, drawAssignments(group))).toBe(true);
    }
  });
});
