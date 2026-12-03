// Shows who someone gives to. Santa hides the name until he is tapped, on every visit.
(function () {
  window.renderReveal = function (card, { round, me, receiver, members }) {
    const touch = matchMedia('(pointer: coarse)').matches;
    const others = members.some(m => m !== me);
    card.innerHTML = `
      <div class="reveal-card">
        <p class="reveal-label" style="color:var(--gold)">${esc(round)}</p>
        <p class="reveal-label" style="margin-top:0.75rem">${th('view_giving_to', { name: me })}</p>
        <button class="reveal-santa" id="revealBtn">
          <span class="reveal-stage">
            <img src="/santa-lowered.webp" alt="" width="633" height="720">
            <span class="reveal-wrap"><img src="/santa-wrap.webp" alt="" width="414" height="110"></span>
            <img class="reveal-lid" src="/santa-lid.webp" alt="" width="414" height="62">
          </span>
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
    // Shown only when complete, so Santa never appears with the gift half drawn.
    Promise.allSettled([...stage.children].map(el => (el.matches('img') ? el : el.firstElementChild).decode()))
      .then(() => stage.classList.add('ready'));
    btn.onclick = () => {
      btn.disabled = true;
      btn.classList.add('open');
      // The name is added only now, so nothing on the page gives it away before.
      card.querySelector('#revealed').innerHTML = `
        <div class="reveal-name">${esc(receiver)}</div>
        <p class="reveal-label">${t('view_keep_secret')}</p>`;
    };
  };
})();
