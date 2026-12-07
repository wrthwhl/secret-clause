// Shows who someone gives to. Santa keeps the name hidden until he is tapped, on every visit:
// Mr or Mrs Clause lifts a card from the quantum computer's stack, and the name is on the card.
(function () {
  // The pictures of the movement, side by side in one file: 6 in a row, 48 pictures at the clip's speed.
  const COLUMNS = 6, W = 640, H = 456, FRAMES = 48, FRAME_MS = 2500 / 24, CLOSE_SPEED = 3;
  const OPEN_FOR = 3000; // after the movement, time to read; the first time the card then goes down by itself
  // cards: where the card's front is in each picture, once it faces the camera: [centre x, centre y, width, height, angle].
  // Made by graphics/work/build-card-sheet.py. sizes: the biggest and smallest letters for the name.
  // closeSoundAt: where in the sound putting the card down starts.
  // shh: Santa then puts a finger to the lips. Only the part around Santa moves, so those pictures are just that part
  // (rect: x, y, width, height), played over the last picture. from: the picture after which the shh starts, once the card is still. They replace the words "Keep it secret!".
  const FILMS = {
    man: { sizes: [34, 14], closeSoundAt: 3.0, cards: [null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,[250.7,288.6,45.6,98.9,-0.418],[251.0,286.5,74.9,100.4,-0.363],[252.5,285.3,113.1,94.1,-0.3],[260.7,283.8,124.9,94.5,-0.155],[267.4,285.7,129.1,95.2,-0.053],[270.1,287.8,129.1,94.8,0.009],[270.5,287.0,129.0,94.0,0.0],[270.5,288.0,129.0,94.0,0.0],[270.0,289.0,128.0,94.0,0.0],[270.5,291.0,129.0,94.0,0.0],[270.5,293.0,129.0,94.0,0.0],[270.5,295.0,129.0,94.0,0.0],[270.5,295.0,129.0,94.0,0.0],[270.5,295.0,129.0,94.0,-0.0],[270.5,295.0,129.0,94.0,0.0],[270.5,295.0,129.0,94.0,0.0],[270.5,295.0,129.0,94.0,0.0],[270.5,295.0,129.0,94.0,0.0]],
      shh: { from: 41, rect: [100, 0, 370, 360], frames: 32, cards: [[270.5,294.0,129.0,94.0,0.0],[270.5,293.0,129.0,94.0,0.0],[270.5,292.0,129.0,94.0,0.0],[270.5,291.0,129.0,94.0,0.0],[271.0,290.5,128.0,95.0,0.0],[272.0,290.5,128.0,95.0,0.0],[272.5,290.5,129.0,95.0,0.0],[272.5,290.5,129.0,95.0,0.0],[272.5,290.5,129.0,95.0,0.0],[272.5,290.0,129.0,94.0,0.0],[272.1,289.8,129.1,94.9,0.009],[272.0,289.5,128.0,95.0,0.0],[272.0,289.0,128.0,94.0,0.0],[272.0,289.5,128.0,95.0,0.0],[272.5,291.0,129.0,94.0,0.0],[272.5,292.5,129.0,95.0,0.0],[272.5,294.0,129.0,94.0,0.0],[273.0,295.0,128.0,94.0,0.0],[273.0,296.0,128.0,94.0,0.0],[273.5,296.5,129.0,95.0,0.0],[273.5,297.5,129.0,95.0,0.0],[273.5,298.0,129.0,94.0,0.0],[273.5,298.0,129.0,94.0,0.0],[273.5,298.0,129.0,94.0,0.0],[273.5,298.0,129.0,94.0,0.0],[273.5,298.0,129.0,94.0,0.0],[273.5,297.5,129.0,95.0,-0.0],[273.5,296.5,129.0,95.0,0.0],[272.5,295.0,129.0,94.0,0.0],[272.0,293.5,128.0,95.0,0.0],[271.5,292.5,129.0,95.0,-0.0],[270.5,293.5,129.0,95.0,0.0]] } },
    woman: { sizes: [28, 12], closeSoundAt: 3.2, cards: [null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,[287.0,259.0,31.3,79.6,0.463],[280.4,261.0,81.7,76.5,0.13],[280.2,260.4,92.7,77.4,0.053],[279.1,259.7,103.2,77.4,0.023],[279.6,259.5,112.3,77.0,0.015],[280.5,259.5,113.0,77.0,0.0],[280.5,260.0,113.0,76.0,-0.0],[281.0,260.5,112.0,77.0,0.0],[281.0,260.5,112.0,77.0,0.0],[281.0,260.5,112.0,77.0,0.0],[281.0,260.5,112.0,77.0,0.0],[281.0,260.5,112.0,77.0,0.0],[281.0,260.5,112.0,77.0,0.0],[281.0,260.5,112.0,77.0,0.0],[281.0,260.5,112.0,77.0,0.0],[281.0,260.5,112.0,77.0,0.0],[281.0,260.5,112.0,77.0,0.0]],
      shh: { from: 38, rect: [110, 0, 370, 360], frames: 25, cards: [[281.0,260.5,112.0,77.0,0.0],[280.5,260.5,113.0,77.0,0.0],[279.5,260.5,113.0,77.0,0.0],[278.0,259.5,112.0,77.0,0.0],[277.1,259.4,113.1,77.3,-0.02],[276.4,263.0,112.5,77.3,-0.018],[277.0,266.5,112.0,77.0,0.0],[278.0,270.0,112.0,76.0,0.0],[278.0,271.0,112.0,76.0,0.0],[278.0,272.0,112.0,76.0,0.0],[278.5,272.5,113.0,77.0,0.0],[279.0,273.5,112.0,77.0,0.0],[279.0,273.5,112.0,77.0,0.0],[279.0,273.5,112.0,77.0,0.0],[279.0,273.5,112.0,77.0,0.0],[279.0,273.5,112.0,77.0,0.0],[279.0,273.5,112.0,77.0,0.0],[279.0,273.5,112.0,77.0,0.0],[279.0,273.5,112.0,77.0,0.0],[279.0,272.5,112.0,77.0,0.0],[279.0,269.5,112.0,77.0,0.0],[279.0,267.5,112.0,77.0,0.0],[280.0,264.5,112.0,77.0,-0.0],[280.5,263.0,113.0,76.0,-0.0],[280.5,261.0,113.0,76.0,0.0]] } },
  };
  const INK = [0.72, 0.78, 0.85]; // how much darker the name makes the gold: a dark brown

  // The sound of the card. Web Audio, because it stays quiet when an iPhone is set to silent.
  // Set up during a tap, so the browser also lets it play later, when the card goes down by itself.
  function cardSound(file, closeAt) {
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
  function fitName(ctx, name, { sizes: [biggest, smallest] }, area) {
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

  // The name on the card, for every picture: it turns, tilts and narrows with the card.
  // Null if the name doesn't fit on the card.
  function nameOnCards(name, film) {
    const flat = film.cards[FRAMES - 1]; // the card held still, facing the camera
    const area = { w: flat[2] * 0.84, h: flat[3] * 0.78 };
    const fit = fitName(document.createElement('canvas').getContext('2d'), name, film, area);
    if (!fit) return null;
    return [...film.cards, ...(film.shh?.cards || [])].map(card => {
      if (!card) return null;
      const [cx, cy, w, h, angle] = card;
      const r = Math.ceil(Math.hypot(w, h) / 2) + 2;
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 2 * r;
      const ctx = canvas.getContext('2d');
      ctx.translate(r, r);
      ctx.rotate(angle);
      ctx.scale(w / flat[2], h / flat[3]);
      ctx.font = `700 ${fit.size}px 'Playfair Display', Georgia, serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const top = -(fit.lines.length - 1) * fit.size * 1.1 / 2;
      fit.lines.forEach((line, i) => ctx.fillText(line, 0, top + i * fit.size * 1.1));
      return { x: Math.round(cx) - r, y: Math.round(cy) - r, size: 2 * r, data: ctx.getImageData(0, 0, 2 * r, 2 * r).data };
    });
  }

  const lastFrame = film => FRAMES + (film.shh?.frames || 0) - 1;

  function draw(ctx, { sheet, shh, film }, frame, names) {
    ctx.clearRect(0, 0, W, H);
    const pic = Math.min(frame, FRAMES - 1);
    ctx.drawImage(sheet, (pic % COLUMNS) * W, Math.floor(pic / COLUMNS) * H, W, H, 0, 0, W, H);
    if (frame >= FRAMES) {
      const [x, y, w, h] = film.shh.rect, i = frame - FRAMES;
      ctx.clearRect(x, y, w, h);
      ctx.drawImage(shh, (i % COLUMNS) * w, Math.floor(i / COLUMNS) * h, w, h, x, y, w, h);
    }
    const name = names?.[frame];
    if (!name) return;
    const image = ctx.getImageData(name.x, name.y, name.size, name.size);
    const px = image.data;
    // Every gold point of the card, so the fingers stay on top.
    const onCard = i => px[i] > 150 && px[i + 1] > 110 && px[i + 2] < 150 && px[i] - px[i + 2] > 50;
    for (let i = 0; i < px.length; i += 4) {
      const a = name.data[i + 3] / 255;
      if (!a || !onCard(i)) continue;
      px[i] *= 1 - a * INK[0];
      px[i + 1] *= 1 - a * INK[1];
      px[i + 2] *= 1 - a * INK[2];
    }
    ctx.putImageData(image, name.x, name.y);
  }

  // On the organiser's page right after the draw, the draw clip plays first and the camera then zooms in on Santa,
  // whose card clip starts exactly where the draw clip ends.
  // The zoom starts while the draw clip still runs (the cards are out by then) and ends a little after it.
  const DRAW_MS = 96 * 83, ZOOM_MS = 2600, ZOOM_EARLY = 2000;

  window.renderReveal = function (card, { round, me, receiver, members, santa: who, afterDraw = false }) {
    const touch = matchMedia('(pointer: coarse)').matches;
    const others = members.some(m => m !== me);
    card.innerHTML = `
      <div class="reveal-card">
        <p class="reveal-label" style="color:var(--gold)">${esc(round)}</p>
        <p class="reveal-label" style="margin-top:0.75rem">${th('view_giving_to', { name: me })}</p>
        <button class="reveal-santa${afterDraw ? ' after-draw' : ''}" id="revealBtn" aria-expanded="false" aria-controls="revealed">
          ${afterDraw ? `<div class="reveal-intro" aria-hidden="true"><img alt=""></div>` : ''}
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
    sheet.src = `/santa-reveal-${santa}.webp`;
    const shh = film.shh && new Image();
    if (shh) shh.src = `/santa-reveal-${santa}-shh.webp`;
    const pics = { sheet, shh, film }, last = lastFrame(film);
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const soundFile = still ? null : fetch(`/santa-reveal-${santa}.mp3`).then(r => r.ok ? r.arrayBuffer() : Promise.reject(new Error('no sound')));
    soundFile?.catch(() => {});
    const loaded = Promise.all([sheet.decode(), shh?.decode(), document.fonts.load("700 40px 'Playfair Display'").catch(() => {})]);
    // Shown only when complete, so Santa never appears half drawn.
    let ready = false, names = null, complete = false, open = false;
    let frame = 0, lastTime = 0, running = false, first = true, timer, sound;
    loaded.then(() => {
      ready = true;
      // The name, ready for when the card turns to the camera.
      names = nameOnCards(receiver, film);
      complete = !!names;
      // A very long name: the first name goes on the card, and the whole name below Santa.
      names ||= nameOnCards(receiver.trim().split(/\s+/)[0], film);
      frame = open ? last : 0; // open if it was tapped while loading
      draw(ctx, pics, frame, names);
      if (!afterDraw) stage.classList.add('ready');
    }, () => {});
    if (afterDraw) {
      const intro = card.querySelector('.reveal-intro');
      const film = intro.querySelector('img');
      const played = new Promise(done => film.onload = () => setTimeout(done, DRAW_MS - ZOOM_EARLY));
      // Pictures with the same address share one animation, so a second play would go on from where the first stopped.
      // A copy of its own (from the cache) starts at the button press every time.
      fetch(`/santa-draw${santa === 'woman' ? '-woman' : ''}.webp`).then(r => r.blob())
        .then(b => { film.src = URL.createObjectURL(b); }, () => {});
      Promise.all([played, loaded]).then(() => {
        intro.classList.add('zoom');
        setTimeout(() => {
          stage.classList.add('ready');
          btn.classList.remove('after-draw');
          intro.classList.add('done');
          if (!open && btn.isConnected) toggle();
        }, ZOOM_MS);
      }, () => {});
    }
    // Moves from wherever the card is now, so a tap in the middle of the movement turns it around.
    const step = now => {
      if (!open) frame = Math.min(frame, FRAMES - 1); // down again without the shh backwards
      frame += (open ? 1 : -CLOSE_SPEED) * Math.max(0, now - lastTime) / FRAME_MS;
      if (open && film.shh && frame > film.shh.from + 1 && frame < FRAMES) frame += FRAMES - film.shh.from - 1; // skip the rest of the wait
      frame = Math.max(0, Math.min(last, frame));
      lastTime = now;
      draw(ctx, pics, Math.floor(frame), names);
      running = open ? frame < last : frame > 0;
      if (running) requestAnimationFrame(step);
    };
    // A tap lifts the card. The next one puts it down. The first time it also goes down by itself.
    const toggle = () => {
      open = !open;
      btn.classList.toggle('open', open);
      btn.setAttribute('aria-expanded', open);
      btn.querySelector('.reveal-tap').textContent = t(open ? (touch ? 'view_tap_hide' : 'view_click_hide') : (touch ? 'view_tap' : 'view_click'));
      // The whole name is on the page only while the card is up.
      // Below Santa it is for screen readers, and for names that don't fit on the card.
      card.querySelector('#revealed').innerHTML = open ? `
        <div class="reveal-name${complete ? ' on-card' : ''}">${esc(receiver)}</div>
        ${film.shh ? '' : `<p class="reveal-label">${t('view_keep_secret')}</p>`}` : '';
      if (!ready) return;
      if (still) {
        frame = open ? last : 0;
        return draw(ctx, pics, frame, names);
      }
      sound ||= cardSound(soundFile, film.closeSoundAt);
      Promise.resolve(sound(open)).catch(() => {});
      clearTimeout(timer);
      // Not when the name is below Santa, because long names take longer to read.
      if (open && first && complete) timer = setTimeout(() => { if (open && btn.isConnected) toggle(); }, (last + 1 - (film.shh ? FRAMES - 1 - film.shh.from : 0)) * FRAME_MS + OPEN_FOR);
      first = false;
      if (running) return;
      running = true;
      lastTime = performance.now();
      requestAnimationFrame(step);
    };
    btn.onclick = toggle;
  };
})();
