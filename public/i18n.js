(function () {
  const T = {
    en: {
      tagline: 'Secret Santa, done right',
      loading: 'Loading…',
      draw_not_found: 'Draw not found.',

      // index
      home_title: 'Start a new draw',
      home_draw_name: 'Draw name',
      home_draw_name_ph: 'e.g. Kunz Family Christmas 2025',
      home_your_name: 'Your name',
      home_your_name_ph: 'e.g. Marco',
      home_who_joins: 'Who can join?',
      home_mode_open: 'Open link',
      home_mode_open_desc: 'Anyone with the link can join',
      home_mode_strict: 'Invite only',
      home_mode_strict_desc: 'You add each person by hand',
      home_passphrase: 'Passphrase',
      home_passphrase_ph: 'Required to create a draw',
      home_test: 'Test draw — no real SMS, duplicate phones OK',
      home_create: 'Create draw',
      home_participant_link: 'Already a participant? Check your assignment →',
      home_fill_both: 'Please fill in both fields.',
      home_creating: 'Creating…',

      // admin
      admin_invite_link_label: 'Invite link — share with your group',
      admin_copy: 'Copy',
      admin_participants: 'Participants',
      admin_confirmed: 'confirmed',
      admin_pending_count: 'pending',
      admin_refresh: '↺ Refresh',
      admin_no_one_strict: 'Add participants below.',
      admin_no_one_relaxed: 'No one has joined yet. Share the invite link!',
      admin_pending_badge: 'pending',
      admin_name_ph: 'Name',
      admin_invite_btn: '+ Invite',
      admin_add_btn: '+ Add',
      admin_name_phone_req: 'Name and phone required.',
      admin_invite_sent: 'Invite sent to {name}.',
      admin_added: '{name} added.',
      admin_draw_test: '🎁 Draw (test — no SMS sent)',
      admin_draw_sms: '🎁 Draw & send SMS',
      admin_min_people: 'Need at least {n} confirmed participants',
      admin_cant_undo: 'This cannot be undone. Each person will receive an SMS.',
      admin_done_test: '🎉 Draw complete! (test — no SMS sent)',
      admin_done_sms: '🎉 Draw complete! Everyone has been notified by SMS.',
      admin_private: "Assignments are private — even you can't see them.",
      admin_test_banner: '🧪 Test draw — duplicate phones allowed, SMS logged to console',
      admin_test_assignments: 'Test assignments:',
      admin_sms_failed: 'SMS failed for: {names}',
      admin_drawing: 'Drawing…',
      admin_badge_invite: 'Invite only',
      admin_badge_drawn: '✓ Drawn',
      admin_badge_open: 'Open',
      admin_view: 'View →',

      // join
      join_strict: 'This draw is by invitation only. Ask {owner} to add you.',
      join_already_drawn: '{name} has already been drawn.',
      join_check: 'Check your assignment →',
      join_title: 'Join {name}',
      join_desc: "Organised by {owner}. Enter your name and phone to join — you'll get an SMS when the draw happens.",
      join_whos_in: "Who's in so far ({n})",
      join_your_name: 'Your name',
      join_name_ph: 'e.g. Anna',
      join_phone: 'Phone number (with country code)',
      join_phone_ph: 'e.g. +41 79 123 45 67',
      join_btn: 'Join draw',
      join_fill_both: 'Please fill in both fields.',
      join_joining: 'Joining…',
      join_success: "You're in, {name}!",
      join_sms_notice: "You'll get an SMS at {phone} when the draw happens.",
      join_check_later: 'Check assignment later →',

      // check
      check_title: 'Check your assignment',
      check_desc: "Enter the phone number you used to join. We'll send you a one-time code.",
      check_phone: 'Phone number',
      check_phone_ph: 'e.g. +41 79 123 45 67',
      check_send: 'Send code',
      check_code_title: 'Enter your code',
      check_code_sent_a: 'We sent a 6-digit code to ',
      check_code_sent_b: '. It expires in 10 minutes.',
      check_code_label: 'One-time code',
      check_verify: 'View my assignment',
      check_back: '← Try a different number',
      check_enter_phone: 'Please enter your phone number.',
      check_sending: 'Sending…',
      check_enter_code: 'Please enter the code.',
      check_verifying: 'Verifying…',

      // view
      view_giving_to: "Hey {name}, you're giving to…",
      view_keep_secret: 'Keep it secret! 🤫',
      view_everyone: 'Everyone in this draw',
      view_new_link: 'Get a new access link →',

      // accept
      accept_already_in: "You're already in!",
      accept_check: 'Check your assignment →',
      accept_invited_by: '{owner} invited you to join',
      accept_desc: 'Hi {name}! Click below to confirm your spot in the draw.',
      accept_btn: '🎁 Accept invitation',
      accept_joining: 'Joining…',
      accept_success: "You're in!",
      accept_sms: "You'll receive an SMS with your assignment when the draw happens.",
      accept_check_later: 'Check assignment later →',
    },

    de: {
      tagline: 'Wichteln, richtig gemacht',
      loading: 'Wird geladen…',
      draw_not_found: 'Verlosung nicht gefunden.',

      // index
      home_title: 'Neue Verlosung starten',
      home_draw_name: 'Name der Verlosung',
      home_draw_name_ph: 'z.B. Familie Kunz Weihnachten 2025',
      home_your_name: 'Dein Name',
      home_your_name_ph: 'z.B. Marco',
      home_who_joins: 'Wer kann mitmachen?',
      home_mode_open: 'Offener Link',
      home_mode_open_desc: 'Alle mit dem Link können mitmachen',
      home_mode_strict: 'Nur auf Einladung',
      home_mode_strict_desc: 'Du fügst jede Person manuell hinzu',
      home_passphrase: 'Passphrase',
      home_passphrase_ph: 'Zum Erstellen einer Verlosung benötigt',
      home_test: 'Testverlosung — keine echten SMS, Duplikate erlaubt',
      home_create: 'Verlosung erstellen',
      home_participant_link: 'Schon dabei? Zuteilung prüfen →',
      home_fill_both: 'Bitte beide Felder ausfüllen.',
      home_creating: 'Wird erstellt…',

      // admin
      admin_invite_link_label: 'Einladungslink — mit deiner Gruppe teilen',
      admin_copy: 'Kopieren',
      admin_participants: 'Teilnehmer',
      admin_confirmed: 'bestätigt',
      admin_pending_count: 'ausstehend',
      admin_refresh: '↺ Aktualisieren',
      admin_no_one_strict: 'Füge Teilnehmer unten hinzu.',
      admin_no_one_relaxed: 'Noch niemand dabei. Teile den Einladungslink!',
      admin_pending_badge: 'ausstehend',
      admin_name_ph: 'Name',
      admin_invite_btn: '+ Einladen',
      admin_add_btn: '+ Hinzufügen',
      admin_name_phone_req: 'Name und Telefon erforderlich.',
      admin_invite_sent: 'Einladung an {name} gesendet.',
      admin_added: '{name} hinzugefügt.',
      admin_draw_test: '🎁 Auslosen (Test — keine SMS)',
      admin_draw_sms: '🎁 Auslosen & SMS senden',
      admin_min_people: 'Mindestens {n} bestätigte Teilnehmer benötigt',
      admin_cant_undo: 'Dies kann nicht rückgängig gemacht werden. Jede Person erhält eine SMS.',
      admin_done_test: '🎉 Verlosung abgeschlossen! (Test — keine SMS gesendet)',
      admin_done_sms: '🎉 Verlosung abgeschlossen! Alle wurden per SMS benachrichtigt.',
      admin_private: 'Zuteilungen sind privat — du kannst sie ebenfalls nicht sehen.',
      admin_test_banner: '🧪 Testverlosung — Duplikate erlaubt, SMS in der Konsole',
      admin_test_assignments: 'Testzuteilungen:',
      admin_sms_failed: 'SMS fehlgeschlagen für: {names}',
      admin_drawing: 'Wird ausgelost…',
      admin_badge_invite: 'Nur Einladung',
      admin_badge_drawn: '✓ Ausgelost',
      admin_badge_open: 'Offen',
      admin_view: 'Anzeigen →',

      // join
      join_strict: 'Diese Verlosung ist nur auf Einladung. Bitte {owner}, dich hinzuzufügen.',
      join_already_drawn: '{name} wurde bereits ausgelost.',
      join_check: 'Zuteilung prüfen →',
      join_title: '{name} beitreten',
      join_desc: 'Organisiert von {owner}. Gib deinen Namen und deine Telefonnummer ein — du erhältst eine SMS wenn die Verlosung stattfindet.',
      join_whos_in: 'Bereits dabei ({n})',
      join_your_name: 'Dein Name',
      join_name_ph: 'z.B. Anna',
      join_phone: 'Telefonnummer (mit Ländervorwahl)',
      join_phone_ph: 'z.B. +41 79 123 45 67',
      join_btn: 'Mitmachen',
      join_fill_both: 'Bitte beide Felder ausfüllen.',
      join_joining: 'Wird beigetreten…',
      join_success: '{name}, du bist dabei!',
      join_sms_notice: 'Du erhältst eine SMS an {phone} wenn die Verlosung stattfindet.',
      join_check_later: 'Zuteilung später prüfen →',

      // check
      check_title: 'Zuteilung prüfen',
      check_desc: 'Gib die Telefonnummer ein, mit der du beigetreten bist. Wir senden dir einen Einmalcode.',
      check_phone: 'Telefonnummer',
      check_phone_ph: 'z.B. +41 79 123 45 67',
      check_send: 'Code senden',
      check_code_title: 'Code eingeben',
      check_code_sent_a: 'Wir haben einen 6-stelligen Code an ',
      check_code_sent_b: ' gesendet. Er läuft in 10 Minuten ab.',
      check_code_label: 'Einmalcode',
      check_verify: 'Meine Zuteilung anzeigen',
      check_back: '← Andere Nummer versuchen',
      check_enter_phone: 'Bitte gib deine Telefonnummer ein.',
      check_sending: 'Wird gesendet…',
      check_enter_code: 'Bitte gib den Code ein.',
      check_verifying: 'Wird überprüft…',

      // view
      view_giving_to: 'Hey {name}, du schenkst…',
      view_keep_secret: 'Pst, Geheimnis! 🤫',
      view_everyone: 'Alle in dieser Verlosung',
      view_new_link: 'Neuen Zugangscode anfordern →',

      // accept
      accept_already_in: 'Du bist bereits dabei!',
      accept_check: 'Zuteilung prüfen →',
      accept_invited_by: '{owner} hat dich eingeladen',
      accept_desc: 'Hallo {name}! Klicke unten, um deinen Platz zu bestätigen.',
      accept_btn: '🎁 Einladung annehmen',
      accept_joining: 'Wird beigetreten…',
      accept_success: 'Du bist dabei!',
      accept_sms: 'Du erhältst eine SMS mit deiner Zuteilung, wenn die Verlosung stattfindet.',
      accept_check_later: 'Zuteilung später prüfen →',
    },
  };

  window.getLang = () => {
    const stored = localStorage.getItem('sc_lang');
    if (stored) return stored;
    const browser = (navigator.language || 'de').split('-')[0].toLowerCase();
    return browser === 'en' ? 'en' : 'de';
  };
  window.setLang = (lang) => { localStorage.setItem('sc_lang', lang); location.reload(); };

  window.t = (key) => {
    const lang = getLang();
    return T[lang]?.[key] ?? T.en[key] ?? key;
  };

  // esc shared across all pages
  window.esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  // t with HTML-escaped variable substitution — use in innerHTML contexts
  window.th = (key, vars = {}) => {
    let str = t(key);
    for (const [k, v] of Object.entries(vars)) str = str.replace(`{${k}}`, esc(v));
    return str;
  };

  window.applyLang = () => {
    document.documentElement.lang = getLang();
    document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
    document.querySelectorAll('[data-i18n-ph]').forEach(el => { el.placeholder = t(el.dataset.i18nPh); });
  };

  document.addEventListener('DOMContentLoaded', () => {
    applyLang();
    const lang = getLang();
    const btn = document.createElement('button');
    btn.textContent = lang === 'de' ? 'EN' : 'DE';
    btn.title = lang === 'de' ? 'Switch to English' : 'Auf Deutsch wechseln';
    btn.onclick = () => setLang(lang === 'de' ? 'en' : 'de');
    btn.style.cssText = 'position:fixed;top:0.75rem;right:1rem;z-index:100;background:var(--surface);border:1px solid var(--border);border-radius:20px;padding:0.25rem 0.65rem;font-size:0.75rem;font-weight:600;cursor:pointer;color:var(--muted);font-family:Inter,sans-serif;transition:color 0.15s,border-color 0.15s';
    document.body.appendChild(btn);
  });
})();
