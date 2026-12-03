import { randomInt } from 'crypto';

// Fisher–Yates with a secure random generator: every order is equally likely.
function shuffle(items) {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Derangement shuffle with exclusions — retries up to 500 times
export function drawAssignments(participants, exclusions = [], maxTries = 500) {
  const ids = participants.map(p => p.id);

  for (let t = 0; t < maxTries; t++) {
    const shuffled = shuffle(ids);
    let valid = true;

    for (let i = 0; i < ids.length; i++) {
      const giverId = ids[i];
      const receiverId = shuffled[i];

      if (giverId === receiverId) { valid = false; break; }

      const blocked = exclusions.some(ex =>
        (ex.a === giverId && ex.b === receiverId) ||
        (ex.a === receiverId && ex.b === giverId)
      );
      if (blocked) { valid = false; break; }
    }

    if (valid) {
      return ids.map((giverId, i) => ({ giverId, receiverId: shuffled[i] }));
    }
  }

  return null;
}

// Last check before a draw is saved, independent of how it was made: everyone gives once, everyone receives
// once, and nobody has themselves.
export function isValidDraw(participants, result) {
  const ids = new Set(participants.map(p => p.id));
  const coversAll = (key) => {
    const seen = new Set(result.map(r => r[key]));
    return seen.size === ids.size && [...ids].every(id => seen.has(id));
  };
  return result.length === ids.size && coversAll('giverId') && coversAll('receiverId')
    && result.every(r => r.giverId !== r.receiverId);
}
