// Shared code login (email or SMS), shown inline wherever a full login is needed.
// renderLogin(el, { title, intro, footer, onDone }): title/intro/footer are HTML; onDone runs once logged in.
(function () {
  async function postJson(url, body) {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(errorText(data));
    return data;
  }

  let smsSite = null;
  const smsOnSite = () => (smsSite ??= fetch('/api/features').then(r => r.json()).then(d => !!d.sms).catch(() => false));

  window.renderLogin = function (el, { title = '', intro = '', footer = '', onDone }) {
    let address = '';
    const show = (kind, text) => {
      const m = el.querySelector('[data-login-msg]');
      m.className = `msg msg-${kind}`;
      m.textContent = text;
    };

    function phoneStep() {
      el.innerHTML = `
        ${title}
        ${intro ? `<p style="font-size:0.85rem;color:var(--muted);margin-bottom:1rem">${intro}</p>` : ''}
        <label for="loginPhone">${t('address_either')}</label>
        <input type="text" id="loginPhone" placeholder="${t('address_either_ph')}" autocomplete="email" inputmode="email" autocapitalize="off" spellcheck="false" value="${esc(address)}">
        <button class="btn btn-primary" id="loginSend">${t('check_send')}</button>
        <div data-login-msg></div>
        ${footer}
      `;
      const input = el.querySelector('#loginPhone');
      const btn = el.querySelector('#loginSend');
      const send = async () => {
        const value = input.value.trim();
        if (!value) return show('error', t('check_enter_phone'));
        const invalid = await addressError(value);
        if (invalid) return show('error', invalid);
        btn.disabled = true;
        btn.innerHTML = `<span class="spinner"></span> ${t('check_sending')}`;
        try {
          await postJson('/api/owner/otp/request', { ...addressBody(value), lang: getLang() });
          address = value;
          codeStep();
        } catch (err) {
          show('error', err.message);
          btn.disabled = false;
          btn.textContent = t('check_send');
        }
      };
      btn.onclick = send;
      input.addEventListener('keydown', e => { if (e.key === 'Enter') send(); });
      input.focus();
    }

    function codeStep() {
      el.innerHTML = `
        <div class="card-title" style="margin-bottom:0.5rem">${t('check_code_title')}</div>
        <p style="font-size:0.85rem;color:var(--muted);margin-bottom:1rem">${th('my_draws_code_sent', { phone: formatAddress(address) })}</p>
        <label for="loginCode">${t('check_code_label')}</label>
        <input type="text" id="loginCode" inputmode="numeric" autocomplete="one-time-code" maxlength="6">
        <button class="btn btn-primary" id="loginVerify">${t('my_draws_verify')}</button>
        <div data-login-msg></div>
        <p data-login-hint style="font-size:0.8rem;color:var(--muted);margin-top:0.75rem"></p>
        <div class="row-links">
          <button class="text-btn" id="loginBack">${t('check_back')}</button>
          <button class="text-btn" id="loginResend">${t('code_resend')}</button>
        </div>
      `;
      // Nothing says whether the address is known, so the hint only points to the other kind of address.
      const hint = el.querySelector('[data-login-hint]');
      if (isEmailAddress(address)) {
        smsOnSite().then(sms => { hint.textContent = t(sms ? 'login_hint_email_sms' : 'login_hint_email'); });
      } else hint.textContent = t('login_hint_phone');
      const input = el.querySelector('#loginCode');
      const btn = el.querySelector('#loginVerify');
      const verify = async () => {
        const code = input.value.trim();
        if (!code) return show('error', t('check_enter_code'));
        btn.disabled = true;
        btn.innerHTML = `<span class="spinner"></span> ${t('check_verifying')}`;
        try {
          await postJson('/api/owner/otp/verify', { ...addressBody(address), code, lang: getLang() });
          onDone();
        } catch (err) {
          show('error', err.message);
          btn.disabled = false;
          btn.textContent = t('my_draws_verify');
        }
      };
      btn.onclick = verify;
      el.querySelector('#loginBack').onclick = phoneStep;
      el.querySelector('#loginResend').onclick = async (e) => {
        e.currentTarget.disabled = true;
        const resend = e.currentTarget;
        try {
          await postJson('/api/owner/otp/request', { ...addressBody(address), lang: getLang() });
          show('success', t('code_resent'));
        } catch (err) {
          show('error', err.message);
        }
        setTimeout(() => { resend.disabled = false; }, 30000);
      };
      input.addEventListener('keydown', e => { if (e.key === 'Enter') verify(); });
      input.focus();
    }

    phoneStep();
  };
})();
