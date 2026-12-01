// Derangement shuffle with exclusions — retries up to 500 times
export function drawAssignments(participants, exclusions = [], maxTries = 500) {
  const ids = participants.map(p => p.id);

  for (let t = 0; t < maxTries; t++) {
    const shuffled = [...ids].sort(() => Math.random() - 0.5);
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
