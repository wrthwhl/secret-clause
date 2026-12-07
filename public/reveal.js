// Shows who someone gives to. Santa keeps the name hidden until he is tapped, on every visit:
// Mr Clause opens his coat and the name is on his shirt, Mrs Clause lifts a card from the quantum computer's stack and the name is on the card.
(function () {
  // The pictures of the movement, side by side in one file: 6 in a row.
  const COLUMNS = 6, W = 640, H = 456, CLOSE_SPEED = 3;
  // area: where the name fits. printFrom: the first picture with the name (the card has to stop moving first).
  // ink: how much darker the name makes the shirt or card. closeSoundAt: where in the sound closing starts.
  const FILMS = {
    man: { frames: 36, frameMs: 1000 / 24, area: { x: 225, y: 222, w: 190, h: 104 }, sizes: [54, 24], printFrom: 0, ink: [0.9, 0.68, 0.76], closeSoundAt: 0.3 },
    woman: { frames: 48, frameMs: 2500 / 24, area: { x: 232, y: 228, w: 98, h: 66 }, sizes: [30, 12], printFrom: 42, ink: [0.72, 0.78, 0.85], closeSoundAt: 3.2 },
  };

  // The sound of the coat. Web Audio, because it stays quiet when an iPhone is set to silent.
  // Set up during a tap, so the browser also lets it play later, when the coat closes by itself.
  function coatSound(file, closeAt) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return () => {};
    const audio = new AudioCtx();
    const buffer = file.then(data => audio.decodeAudioData(data));
    return async opening => {
      const source = audio.createBufferSource();
      const volume = audio.createGain();
      source.buffer = await buffer;
      source.playbackRate.value = opening ? 1 : 1.4;
      volume.gain.value = opening ? 1 : 0.6;
      source.connect(volume).connect(audio.destination);
      source.start(0, opening ? 0 : closeAt);
    };
  }

  // Splits a name at spaces and hyphens into lines that fit, as large as possible. Null if it would get too small.
  function fitName(ctx, name, { area, sizes: [biggest, smallest] }) {
    const words = name.match(/[^\s-]+-?/g) || [name];
    for (let size = biggest; size >= smallest; size -= 2) {
      ctx.font = `700 ${size}px 'Playfair Display', Georgia, serif`;
      const lines = [];
      for (const word of words) {
        const last = lines[lines.length - 1];
        const joined = last && (last.endsWith('-') ? last + word : `${last} ${word}`);
        if (joined && ctx.measureText(joined).width <= area.w) lines[lines.length - 1] = joined;
        else lines.push(word);
      }
      const fits = lines.every(line => ctx.measureText(line).width <= area.w);
      if (fits && lines.length * size * 1.1 <= area.h) return { lines, size };
    }
    return null;
  }

  // How strongly the name covers each point of the shirt or card.
  function nameMask(name, film) {
    const { area } = film;
    const canvas = document.createElement('canvas');
    canvas.width = area.w;
    canvas.height = area.h;
    const ctx = canvas.getContext('2d');
    const fit = fitName(ctx, name, film);
    if (!fit) return null;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const top = (area.h - (fit.lines.length - 1) * fit.size * 1.1) / 2;
    fit.lines.forEach((line, i) => ctx.fillText(line, area.w / 2, top + i * fit.size * 1.1));
    return ctx.getImageData(0, 0, area.w, area.h).data;
  }

  function draw(ctx, sheet, frame, mask, film) {
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(sheet, (frame % COLUMNS) * W, Math.floor(frame / COLUMNS) * H, W, H, 0, 0, W, H);
    if (!mask || frame < film.printFrom) return;
    const { area, ink } = film;
    // On the card the name fades in over the first pictures after it stops.
    const strength = film.printFrom ? Math.min(1, (frame - film.printFrom + 1) / 4) : 1;
    const image = ctx.getImageData(area.x, area.y, area.w, area.h);
    const px = image.data;
    const print = i => {
      const a = mask[i + 3] / 255 * strength;
      px[i] *= 1 - a * ink[0];
      px[i + 1] *= 1 - a * ink[1];
      px[i + 2] *= 1 - a * ink[2];
    };
    if (film === FILMS.woman) {
      // Every gold point of the card, so her fingers stay on top.
      const onCard = i => px[i] > 150 && px[i + 1] > 110 && px[i + 2] < 150 && px[i] - px[i + 2] > 50;
      for (let i = 0; i < px.length; i += 4) if (onCard(i)) print(i);
    } else {
      // From the middle of each row outwards, up to the coat or the dark outline of a hand.
      const onShirt = i => px[i + 1] > 105 && px[i] - px[i + 1] < 60 && px[i] - px[i + 2] > 8;
      const middle = Math.round(W / 2) - area.x;
      for (let y = 0; y < area.h; y++) {
        const at = x => (y * area.w + x) * 4;
        for (let x = middle; x < area.w && onShirt(at(x)); x++) print(at(x));
        for (let x = middle - 1; x >= 0 && onShirt(at(x)); x--) print(at(x));
      }
    }
    ctx.putImageData(image, area.x, area.y);
  }

  window.renderReveal = function (card, { round, me, receiver, members, santa: who }) {
    const touch = matchMedia('(pointer: coarse)').matches;
    const others = members.some(m => m !== me);
    card.innerHTML = `
      <div class="reveal-card">
        <p class="reveal-label" style="color:var(--gold)">${esc(round)}</p>
        <p class="reveal-label" style="margin-top:0.75rem">${th('view_giving_to', { name: me })}</p>
        <button class="reveal-santa" id="revealBtn" aria-expanded="false" aria-controls="revealed">
          <canvas class="reveal-stage" width="${W}" height="${H}" aria-hidden="true"></canvas>
          <span class="reveal-tap">${t(touch ? 'view_tap' : 'view_click')}</span>
        </button>
        <div class="reveal-result" aria-live="polite" id="revealed"></div>
      </div>
      ${others ? `
        <div class="divider"></div>
        <div style="padding:0.75rem 0 0.25rem">
          <label>${t('view_everyone')}</label>
          <div class="members-row">
            ${members.map(m => `<span class="badge ${m === me ? 'badge-green' : ''}" style="${m === me ? '' : 'background:var(--bg);border:1px solid var(--border);color:var(--muted)'}">${esc(m)}</span>`).join('')}
          </div>
        </div>` : ''}
    `;
    const btn = card.querySelector('#revealBtn');
    const stage = card.querySelector('.reveal-stage');
    const ctx = stage.getContext('2d', { willReadFrequently: true });
    const sheet = new Image();
    const santa = who || santaOf(round); // the same Santa as on the round's other pages (santa.js)
    const film = FILMS[santa];
    const FRAMES = film.frames, FRAME_MS = film.frameMs;
    const OPEN_FOR = FRAMES * FRAME_MS + 3000; // the movement, then time to read; the first time it then closes by itself
    sheet.src = `/santa-reveal-${santa}.webp`;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const soundFile = still ? null : fetch(`/santa-reveal-${santa}.mp3`).then(r => r.ok ? r.arrayBuffer() : Promise.reject(new Error('no sound')));
    soundFile?.catch(() => {});
    const loaded = Promise.all([sheet.decode(), document.fonts.load("700 40px 'Playfair Display'").catch(() => {})]);
    // Shown only when complete, so Santa never appears half drawn.
    let ready = false, mask = null, complete = false, open = false;
    let frame = 0, last = 0, running = false, first = true, timer, sound;
    loaded.then(() => {
      ready = true;
      // Part of the name already shows where the coat is open.
      mask = nameMask(receiver, film);
      complete = !!mask;
      // A very long name: the first name goes on the shirt, and the whole name below Santa.
      mask ||= nameMask(receiver.trim().split(/\s+/)[0], film);
      frame = open ? FRAMES - 1 : 0; // open if it was tapped while loading
      draw(ctx, sheet, frame, mask, film);
      stage.classList.add('ready');
    }, () => {});
    // Moves from wherever the coat is now, so a tap in the middle of the movement turns it around.
    const step = now => {
      frame += (open ? 1 : -CLOSE_SPEED) * Math.max(0, now - last) / FRAME_MS;
      frame = Math.max(0, Math.min(FRAMES - 1, frame));
      last = now;
      draw(ctx, sheet, Math.floor(frame), mask, film);
      running = open ? frame < FRAMES - 1 : frame > 0;
      if (running) requestAnimationFrame(step);
    };
    // A tap opens the coat. The next one closes it. The first time it also closes by itself.
    const toggle = () => {
      open = !open;
      btn.classList.toggle('open', open);
      btn.setAttribute('aria-expanded', open);
      // The whole name is on the page only while the coat is open.
      // Below Santa it is for screen readers, and for names that don't fit on the shirt.
      card.querySelector('#revealed').innerHTML = open ? `
        <div class="reveal-name${complete ? ' on-shirt' : ''}">${esc(receiver)}</div>
        <p class="reveal-label">${t('view_keep_secret')}</p>` : '';
      if (!ready) return;
      if (still) {
        frame = open ? FRAMES - 1 : 0;
        return draw(ctx, sheet, frame, mask, film);
      }
      sound ||= coatSound(soundFile, film.closeSoundAt);
      Promise.resolve(sound(open)).catch(() => {});
      clearTimeout(timer);
      // Not when the name is below Santa, because long names take longer to read.
      if (open && first && complete) timer = setTimeout(() => { if (open && btn.isConnected) toggle(); }, OPEN_FOR);
      first = false;
      if (running) return;
      running = true;
      last = performance.now();
      requestAnimationFrame(step);
    };
    btn.onclick = toggle;
  };
})();
