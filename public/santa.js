// Short Santa animations: <santa-film name="wink" play></santa-film>. Without "play" it shows a still picture.
// Each round has its Santa, a man or a woman. santaFilm() picks her film when there is one.
(function () {
  const FRAME_MS = 1000 / 24;
  const range = (from, to) => Array.from({ length: Math.abs(to - from) + 1 }, (_, i) => from + Math.sign(to - from) * i);

  // Each film is one file with all its pictures, "columns" in a row. "order" says which picture follows which.
  const FILMS = {
    // Lowers the sunglasses, looks at you, winks, and puts them back on.
    // Pictures 0-30 lower the glasses, 31-34 both eyes open, 35-38 the wink, 39 eyes open again.
    wink: { w: 422, h: 480, columns: 8, order: [...range(0, 34), ...Array(8).fill(34), ...range(35, 38), ...Array(10).fill(38), ...Array(8).fill(39), ...range(34, 31), ...range(30, 0)], still: 0 },
    // Her video: lowers the sunglasses, looks at you, winks, and puts them back on.
    // Pictures 0-30 lower the glasses, 31-40 the wink.
    'wink-woman': { w: 422, h: 480, columns: 8, order: [...range(0, 30), ...Array(8).fill(30), ...range(31, 40), ...Array(10).fill(40), ...range(39, 0)], still: 0 },
    // Shuffles the gifts twice. Backwards looks like another swap, because the gifts are all the same.
    draw: { w: 480, h: 470, columns: 6, order: [...range(0, 11), ...range(11, 0), ...range(0, 11), ...range(11, 0), ...range(12, 34)], still: 34 },
    // Her video, repaired the same way: pictures 0-9 shuffle, 10-44 hands up.
    'draw-woman': { w: 480, h: 450, columns: 6, order: [...range(0, 9), ...range(9, 0), ...range(0, 9), ...range(9, 0), ...range(10, 44)], still: 44 },
  };
  const sheets = {};
  function load(name) {
    if (!sheets[name]) {
      const img = new Image();
      img.src = `/santa-${name}.webp`;
      sheets[name] = img.decode().then(() => img);
    }
    return sheets[name];
  }

  customElements.define('santa-film', class extends HTMLElement {
    async connectedCallback() {
      const name = this.getAttribute('name');
      const film = FILMS[name];
      this.setAttribute('aria-hidden', 'true');
      this.innerHTML = `<canvas width="${film.w}" height="${film.h}"></canvas>`;
      const ctx = this.firstChild.getContext('2d');
      const sheet = await load(name).catch(() => null);
      if (!sheet) return;
      const draw = n => {
        ctx.clearRect(0, 0, film.w, film.h);
        ctx.drawImage(sheet, (n % film.columns) * film.w, Math.floor(n / film.columns) * film.h, film.w, film.h, 0, 0, film.w, film.h);
      };
      const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (still || !this.hasAttribute('play')) return draw(film.still);
      draw(film.order[0]);
      const start = performance.now() + 400; // after the page has faded in
      const step = now => {
        if (!this.isConnected) return;
        const i = Math.max(0, Math.min(film.order.length - 1, Math.floor((now - start) / FRAME_MS)));
        draw(film.order[i]);
        if (i < film.order.length - 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }
  });

  // Everyone in a round sees the same Santa on every page. Taken from the round's name, so it stays the same on every visit.
  window.santaOf = round => {
    let sum = 0;
    for (const c of String(round || '')) sum = (sum * 31 + c.codePointAt(0)) % 9973;
    return sum % 2 ? 'woman' : 'man';
  };

  window.santaFilm = (name, play, round) => {
    if (round !== undefined && santaOf(round) === 'woman' && FILMS[`${name}-woman`]) name = `${name}-woman`;
    return `<santa-film class="santa-pic" name="${name}"${play ? ' play' : ''}></santa-film>`;
  };
})();
