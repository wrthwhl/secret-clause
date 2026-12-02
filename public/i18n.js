(function () {
  const T = {
    en: {
      tagline: 'Secret Santa, done right.',
      loading: 'Loading…',
      draw_not_found: 'Draw not found.',

      // index
      home_title: 'Start a new draw',
      home_draw_name: 'Draw name',
      home_draw_name_ph: 'e.g. Kunz Family Christmas {year}',
      home_your_name: 'Your name',
      home_your_name_ph: 'e.g. Marco',
      home_who_joins: 'Who can join?',
      home_mode_open: 'Open link',
      home_mode_open_desc: 'Share a link, or add people yourself',
      home_mode_strict: 'Invite only',
      home_mode_strict_desc: 'Only people you add. They confirm with a link we text them',
      home_passphrase: 'Passphrase',
      home_passphrase_ph: 'Needed for your first draw',
      home_test: 'Test draw — no real SMS, duplicate phones OK',
      home_create: 'Create draw',
      home_fill_both: 'Please fill in both fields.',
      home_creating: 'Creating…',
      home_your_phone: 'Your phone',
      home_your_phone_hint: "We text you a code once. That's your login for managing your draws, on any device.",
      home_phone_required: 'Please enter your phone number.',
      home_code_title: 'Check your phone',
      home_code_hint: 'Enter the 6-digit code we sent to {phone}.',
      home_code_back: '← Edit details',
      home_passphrase_hint: "Not needed if you've organised a draw before — just add your phone above.",
      home_verify_create: 'Verify & create draw',
      home_linked_to: '✓ This draw will be linked to {phone}',
      home_my_draws_link: 'Already in a draw? Open my draws →',

      // admin
      admin_invite_link_label: 'Invite link – for people who want to join',
      admin_round_link_label: 'Link for participants – if someone missed the SMS',
      admin_round_link_hint: "Everyone logs in with a code sent to their own phone, so this link never shows anyone else's assignment.",
      admin_copied: 'Copied ✓',
      admin_share: 'Share',
      admin_copy: 'Copy',
      admin_participants: 'Participants',
      admin_confirmed: 'confirmed',
      admin_pending_count: 'pending',
      admin_refresh: '↺ Refresh',
      admin_no_one_strict: 'Add participants below.',
      admin_no_one_relaxed: 'No one has joined yet. Share the invite link!',
      admin_pending_badge: 'pending',
      admin_name_ph: 'Name',
      admin_resend_btn: 'Resend',
      admin_remove_confirm: 'Remove {name} from the draw?',
      admin_removed: '{name} removed.',
      admin_draw_confirm: 'Start the draw? This will send SMS to all confirmed participants and cannot be undone.',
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
      admin_drawing: 'Drawing…',
      admin_badge_invite: 'Invite only',
      admin_badge_drawn: '✓ Drawn',
      admin_badge_open: 'Open',
      admin_view: 'View →',
      admin_sms_history: 'SMS history',
      admin_sms_history_n: 'SMS history: {n}',
      admin_remove_label: 'Remove {name}',
      admin_back_my_draws: '← My draws',
      admin_alert_title: "These SMS couldn't be delivered:",
      admin_alert_hint: "Check the number. If it's wrong, remove the person and add them again.",
      admin_alert_hint_drawn: 'Try again in a moment. If it keeps failing, the number is probably wrong.',
      admin_alert_hint_account: "This is a problem with the SMS account (Twilio), not the number. Fix it there, then resend.",
      admin_resend_assignment_btn: 'Resend assignment',
      admin_resend_invite_btn: 'Resend invite',
      admin_assignment_resent: 'Assignment resent to {name}.',
      badge_test: 'Test',
      code_resend: 'Send code again',
      code_resent: 'New code sent.',

      sms_event_invite: 'Invitation sent',
      sms_event_invite_resent: 'Invitation resent',
      sms_event_check_invite: 'Asked for the invite again',
      sms_event_added: 'Told they were added',
      sms_event_assignment: 'Assignment sent',
      sms_event_assignment_resent: 'Assignment resent',
      sms_event_otp: 'Requested a code to view their assignment',
      sms_failed_suffix: 'failed',
      sms_err_21608: 'The SMS account is in trial mode and can only text verified numbers.',
      sms_err_21408: "Sending SMS to this country isn't enabled for the SMS account.",
      sms_err_21211: "This doesn't look like a valid phone number.",
      sms_err_21614: "This number can't receive SMS.",
      sms_err_21610: 'This number has unsubscribed from SMS (replied STOP).',
      sms_err_20003: "The SMS service rejected the app's credentials.",
      sms_err_70051: "The SMS service rejected the app's API key.",

      // my draws
      my_draws_title: 'My draws',
      my_draws_login_desc: "Enter your phone number to see every draw you organise or take part in. We'll text you a one-time code.",
      my_draws_code_sent: 'If {phone} is part of a draw here, a 6-digit code is on its way. It expires in 10 minutes.',
      my_draws_failed: '{n} not delivered',
      my_draws_back_home: '← Home',
      my_draws_verify: 'Log in',
      my_draws_logout: 'Log out',
      my_draws_logged_in_as: 'Logged in as {phone}',
      my_draws_empty: "This number isn't part of any draw yet.",
      my_draws_count: '{n} confirmed',
      my_draws_new: '+ New draw',
      my_draws_role_owner: 'You organise this',
      my_draws_role_both: 'You organise and take part',
      my_draws_p_waiting: "You're in – waiting for the draw",
      my_draws_p_invited: "You're invited – please accept",
      my_draws_p_drawn: "Names drawn – see who you're giving to",
      my_draws_p_missed: "Drawn without you – the invitation wasn't accepted",
      my_draws_manage: 'Manage',
      my_draws_view: 'See my assignment',
      my_draws_accept: 'Accept invitation',
      admin_my_assignment: 'My assignment →',
      admin_login_title: 'Log in to manage this draw',
      admin_login_desc: "We'll text a one-time code to the organiser's phone.",
      admin_not_owner: 'Only the organiser can manage this draw.',
      round_login_title: 'Log in to see this draw',
      round_login_desc: 'Use the link from your SMS, or get a one-time code.',
      round_no_access: "You're not part of this draw.",
      round_other_number: 'Log in with a different number →',
      round_manage: 'Manage this draw →',
      round_link_expired: 'This link has expired. Get a one-time code instead.',
      round_link_invalid: "This link doesn't work. Get a one-time code instead.",

      // join
      join_strict: 'This draw is by invitation only. Ask {owner} to add you.',
      join_check_invite_heading: "Already invited? We'll text you your link again.",
      join_check_invite_btn: 'Resend link',
      join_start_own: 'Start your own draw →',
      join_check_invite_sent: 'Invite link resent to {phone}. Check your SMS!',
      join_check_invite_confirmed: "You're already confirmed! You'll receive your assignment by SMS when the draw happens.",
      join_check_invite_drawn: 'Names have already been drawn. Open “My draws” to see your assignment.',
      join_check_invite_not_found: "This number isn't on the guest list yet.",
      join_already_drawn: 'Names for “{name}” have already been drawn.',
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
      view_new_link: 'All my draws →',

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
      tagline: 'Wichteln, aber richtig.',
      loading: 'Wird geladen…',
      draw_not_found: 'Wichtelrunde nicht gefunden.',

      // index
      home_title: 'Neue Wichtelrunde starten',
      home_draw_name: 'Name der Wichtelrunde',
      home_draw_name_ph: 'z.B. Familie Kunz Weihnachten {year}',
      home_your_name: 'Dein Name',
      home_your_name_ph: 'z.B. Marco',
      home_who_joins: 'Wer kann mitmachen?',
      home_mode_open: 'Offener Link',
      home_mode_open_desc: 'Teile einen Link oder füge Personen selbst hinzu',
      home_mode_strict: 'Nur auf Einladung',
      home_mode_strict_desc: 'Nur Personen, die du hinzufügst. Sie bestätigen per Link in der SMS',
      home_passphrase: 'Passphrase',
      home_passphrase_ph: 'Für deine erste Wichtelrunde',
      home_test: 'Testrunde — keine echten SMS, Duplikate erlaubt',
      home_create: 'Wichtelrunde erstellen',
      home_fill_both: 'Bitte beide Felder ausfüllen.',
      home_creating: 'Wird erstellt…',
      home_your_phone: 'Deine Telefonnummer',
      home_your_phone_hint: 'Wir senden dir einmal einen Code per SMS. Damit verwaltest du deine Wichtelrunden – auf jedem Gerät.',
      home_phone_required: 'Bitte gib deine Telefonnummer ein.',
      home_code_title: 'Schau auf dein Handy',
      home_code_hint: 'Gib den 6-stelligen Code ein, den wir an {phone} gesendet haben.',
      home_code_back: '← Angaben ändern',
      home_passphrase_hint: 'Nicht nötig, wenn du schon eine Wichtelrunde organisiert hast – gib einfach oben deine Nummer ein.',
      home_verify_create: 'Bestätigen & Wichtelrunde erstellen',
      home_linked_to: '✓ Diese Wichtelrunde wird mit {phone} verknüpft',
      home_my_draws_link: 'Schon dabei? Meine Wichtelrunden öffnen →',

      // admin
      admin_invite_link_label: 'Einladungslink – für alle, die mitmachen wollen',
      admin_round_link_label: 'Link für Teilnehmende – falls jemand die SMS verpasst hat',
      admin_round_link_hint: 'Alle melden sich mit einem Code an, der an ihr eigenes Handy geht – so zeigt dieser Link nie eine fremde Zuteilung.',
      admin_copied: 'Kopiert ✓',
      admin_share: 'Teilen',
      admin_copy: 'Kopieren',
      admin_participants: 'Teilnehmer',
      admin_confirmed: 'bestätigt',
      admin_pending_count: 'ausstehend',
      admin_refresh: '↺ Aktualisieren',
      admin_no_one_strict: 'Füge Teilnehmer unten hinzu.',
      admin_no_one_relaxed: 'Noch niemand dabei. Teile den Einladungslink!',
      admin_pending_badge: 'ausstehend',
      admin_name_ph: 'Name',
      admin_resend_btn: 'Erneut senden',
      admin_remove_confirm: '{name} aus der Wichtelrunde entfernen?',
      admin_removed: '{name} entfernt.',
      admin_draw_confirm: 'Jetzt auslosen? Alle bestätigten Teilnehmer erhalten eine SMS. Dies kann nicht rückgängig gemacht werden.',
      admin_invite_btn: '+ Einladen',
      admin_add_btn: '+ Hinzufügen',
      admin_name_phone_req: 'Name und Telefon erforderlich.',
      admin_invite_sent: 'Einladung an {name} gesendet.',
      admin_added: '{name} hinzugefügt.',
      admin_draw_test: '🎁 Auslosen (Test — keine SMS)',
      admin_draw_sms: '🎁 Auslosen & SMS senden',
      admin_min_people: 'Mindestens {n} bestätigte Teilnehmer benötigt',
      admin_cant_undo: 'Dies kann nicht rückgängig gemacht werden. Jede Person erhält eine SMS.',
      admin_done_test: '🎉 Ausgelost! (Test — keine SMS gesendet)',
      admin_done_sms: '🎉 Ausgelost! Alle wurden per SMS benachrichtigt.',
      admin_private: 'Zuteilungen sind privat — du kannst sie ebenfalls nicht sehen.',
      admin_test_banner: '🧪 Testrunde — Duplikate erlaubt, SMS in der Konsole',
      admin_test_assignments: 'Testzuteilungen:',
      admin_drawing: 'Wird ausgelost…',
      admin_badge_invite: 'Nur Einladung',
      admin_badge_drawn: '✓ Ausgelost',
      admin_badge_open: 'Offen',
      admin_view: 'Anzeigen →',
      admin_sms_history: 'SMS-Verlauf',
      admin_sms_history_n: 'SMS-Verlauf: {n}',
      admin_remove_label: '{name} entfernen',
      admin_back_my_draws: '← Meine Wichtelrunden',
      admin_alert_title: 'Diese SMS konnten nicht zugestellt werden:',
      admin_alert_hint: 'Prüfe die Nummer. Ist sie falsch, entferne die Person und füge sie neu hinzu.',
      admin_alert_hint_drawn: 'Versuche es gleich nochmals. Schlägt es wieder fehl, ist die Nummer wahrscheinlich falsch.',
      admin_alert_hint_account: 'Das liegt am SMS-Konto (Twilio), nicht an der Nummer. Behebe es dort und sende dann erneut.',
      admin_resend_assignment_btn: 'Zuteilung erneut senden',
      admin_resend_invite_btn: 'Einladung erneut senden',
      admin_assignment_resent: 'Zuteilung erneut an {name} gesendet.',
      badge_test: 'Test',
      code_resend: 'Code erneut senden',
      code_resent: 'Neuer Code gesendet.',

      sms_event_invite: 'Einladung gesendet',
      sms_event_invite_resent: 'Einladung erneut gesendet',
      sms_event_check_invite: 'Einladung nochmals angefordert',
      sms_event_added: 'Über Teilnahme informiert',
      sms_event_assignment: 'Zuteilung gesendet',
      sms_event_assignment_resent: 'Zuteilung erneut gesendet',
      sms_event_otp: 'Code zum Ansehen der Zuteilung angefordert',
      sms_failed_suffix: 'fehlgeschlagen',
      sms_err_21608: 'Das SMS-Konto ist im Testmodus und kann nur verifizierte Nummern anschreiben.',
      sms_err_21408: 'SMS in dieses Land sind für das SMS-Konto nicht freigeschaltet.',
      sms_err_21211: 'Das scheint keine gültige Telefonnummer zu sein.',
      sms_err_21614: 'Diese Nummer kann keine SMS empfangen.',
      sms_err_21610: 'Diese Nummer hat SMS abbestellt (mit STOP geantwortet).',
      sms_err_20003: 'Der SMS-Dienst hat die Zugangsdaten der App abgelehnt.',
      sms_err_70051: 'Der SMS-Dienst hat den API-Schlüssel der App abgelehnt.',

      // my draws
      my_draws_title: 'Meine Wichtelrunden',
      my_draws_login_desc: 'Gib deine Telefonnummer ein, um alle Wichtelrunden zu sehen, die du organisierst oder bei denen du mitmachst. Wir senden dir einen Einmalcode.',
      my_draws_code_sent: 'Falls {phone} bei einer Wichtelrunde dabei ist, ist ein 6-stelliger Code unterwegs. Er läuft in 10 Minuten ab.',
      my_draws_failed: '{n} nicht zugestellt',
      my_draws_back_home: '← Startseite',
      my_draws_verify: 'Anmelden',
      my_draws_logout: 'Abmelden',
      my_draws_logged_in_as: 'Angemeldet als {phone}',
      my_draws_empty: 'Diese Nummer ist noch bei keiner Wichtelrunde dabei.',
      my_draws_count: '{n} bestätigt',
      my_draws_new: '+ Neue Wichtelrunde',
      my_draws_role_owner: 'Du organisierst',
      my_draws_role_both: 'Du organisierst und machst mit',
      my_draws_p_waiting: 'Du bist dabei – wartet auf Auslosung',
      my_draws_p_invited: 'Du bist eingeladen – bitte annehmen',
      my_draws_p_drawn: 'Ausgelost – schau, wen du beschenkst',
      my_draws_p_missed: 'Ohne dich ausgelost – Einladung nicht angenommen',
      my_draws_manage: 'Verwalten',
      my_draws_view: 'Zuteilung ansehen',
      my_draws_accept: 'Einladung annehmen',
      admin_my_assignment: 'Meine Zuteilung →',
      admin_login_title: 'Melde dich an, um diese Wichtelrunde zu verwalten',
      admin_login_desc: 'Wir senden einen Einmalcode an die Nummer der Organisatorin oder des Organisators.',
      admin_not_owner: 'Nur wer die Wichtelrunde organisiert, kann sie verwalten.',
      round_login_title: 'Melde dich an, um diese Wichtelrunde zu sehen',
      round_login_desc: 'Nutze den Link aus deiner SMS oder lass dir einen Einmalcode senden.',
      round_no_access: 'Du bist bei dieser Wichtelrunde nicht dabei.',
      round_other_number: 'Mit anderer Nummer anmelden →',
      round_manage: 'Wichtelrunde verwalten →',
      round_link_expired: 'Dieser Link ist abgelaufen. Lass dir stattdessen einen Einmalcode senden.',
      round_link_invalid: 'Dieser Link funktioniert nicht. Lass dir stattdessen einen Einmalcode senden.',

      // join
      join_strict: 'Diese Wichtelrunde ist nur auf Einladung. Bitte {owner}, dich hinzuzufügen.',
      join_check_invite_heading: 'Bereits eingeladen? Wir schicken dir deinen Link nochmals per SMS.',
      join_check_invite_btn: 'Link erneut senden',
      join_start_own: 'Eigene Wichtelrunde starten →',
      join_check_invite_sent: 'Einladungslink erneut an {phone} gesendet. Schau in deine SMS!',
      join_check_invite_confirmed: 'Du bist bereits bestätigt! Du erhältst deine Zuteilung per SMS nach der Auslosung.',
      join_check_invite_drawn: 'Es wurde bereits ausgelost. Öffne „Meine Wichtelrunden“, um deine Zuteilung zu sehen.',
      join_check_invite_not_found: 'Diese Nummer steht noch nicht auf der Gästeliste.',
      join_already_drawn: 'In „{name}" wurde bereits ausgelost.',
      join_check: 'Zuteilung prüfen →',
      join_title: '{name} beitreten',
      join_desc: 'Organisiert von {owner}. Gib deinen Namen und deine Telefonnummer ein — du erhältst eine SMS, sobald ausgelost wird.',
      join_whos_in: 'Bereits dabei ({n})',
      join_your_name: 'Dein Name',
      join_name_ph: 'z.B. Anna',
      join_phone: 'Telefonnummer (mit Ländervorwahl)',
      join_phone_ph: 'z.B. +41 79 123 45 67',
      join_btn: 'Mitmachen',
      join_fill_both: 'Bitte beide Felder ausfüllen.',
      join_joining: 'Wird beigetreten…',
      join_success: '{name}, du bist dabei!',
      join_sms_notice: 'Du erhältst eine SMS an {phone}, sobald ausgelost wird.',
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
      view_everyone: 'Alle in dieser Wichtelrunde',
      view_new_link: 'Alle meine Wichtelrunden →',

      // accept
      accept_already_in: 'Du bist bereits dabei!',
      accept_check: 'Zuteilung prüfen →',
      accept_invited_by: '{owner} hat dich zum Wichteln eingeladen',
      accept_desc: 'Hallo {name}! Klicke unten, um deinen Platz zu bestätigen.',
      accept_btn: '🎁 Einladung annehmen',
      accept_joining: 'Wird beigetreten…',
      accept_success: 'Du bist dabei!',
      accept_sms: 'Du erhältst eine SMS mit deiner Zuteilung, sobald ausgelost wird.',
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

  // Gold outline padlock in a faint ring, matching the line icons on the forms (Lucide "lock" shape)
  window.lockIcon = '<span class="icon-ring" aria-hidden="true"><svg viewBox="0 0 24 24"><rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg></span>';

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
    document.querySelectorAll('[data-i18n-ph]').forEach(el => { el.placeholder = t(el.dataset.i18nPh).replace('{year}', new Date().getFullYear()); });
  };

  document.addEventListener('DOMContentLoaded', () => {
    applyLang();
    const lang = getLang();
    // "EN / DE" with the current language highlighted, so it reads as a switch, not a status.
    const sw = document.createElement('div');
    sw.setAttribute('role', 'group');
    sw.setAttribute('aria-label', 'Language / Sprache');
    sw.style.cssText = 'position:absolute;top:0.75rem;right:1rem;z-index:100;display:flex;gap:2px;padding:2px;background:var(--surface);border:1px solid var(--border);border-radius:20px;font-family:Inter,sans-serif';
    for (const [code, label] of [['en', 'English'], ['de', 'Deutsch']]) {
      const b = document.createElement('button');
      const on = code === lang;
      b.textContent = code.toUpperCase();
      b.title = label;
      b.setAttribute('aria-pressed', on);
      b.style.cssText = `border:0;border-radius:16px;padding:0.2rem 0.55rem;font-size:0.72rem;font-weight:600;letter-spacing:0.04em;cursor:${on ? 'default' : 'pointer'};background:${on ? 'var(--gold)' : 'transparent'};color:${on ? 'var(--on-accent)' : 'var(--muted)'}`;
      if (!on) b.onclick = () => setLang(code);
      sw.appendChild(b);
    }
    document.body.appendChild(sw);
  });
})();
