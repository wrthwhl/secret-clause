// Short Santa animations. Each is an animated picture (WebP) that plays once, plus a still picture.
// santaFilm('wink', { play: true, round: 'Family 2026' }) gives the HTML: the round decides between the man and the woman.
// Without "play", or for people who prefer less motion, it shows the still picture.
(function () {
  const SIZES = { wink: [352, 400], 'wink-woman': [352, 400], draw: [458, 448], 'draw-woman': [560, 336] };

  // Everyone in a round sees the same Santa on every page. Taken from the round's name, so it stays the same on every visit.
  window.santaOf = round => {
    let sum = 0;
    for (const c of String(round || '')) sum = (sum * 31 + c.codePointAt(0)) % 9973;
    return sum % 2 ? 'woman' : 'man';
  };

  window.santaFilm = (name, { play = false, round, santa = santaOf(round) } = {}) => {
    const file = santa === 'woman' ? `${name}-woman` : name;
    const still = !play || matchMedia('(prefers-reduced-motion: reduce)').matches;
    const [w, h] = SIZES[file];
    return `<img class="santa-pic" data-film="${name}" src="/santa-${file}${still ? '-still' : ''}.webp" width="${w}" height="${h}" alt="">`;
  };
})();
