(function () {
  const T = {
    en: {
      tagline: 'Secret Santa, done right.',
      loading: 'Loading…',
      draw_not_found: 'Draw not found.',

      // index
      home_title: 'Start a new draw',
      home_draw_name: 'Draw name',
      home_draw_name_ph: 'e.g. Christmas {year}, Hofer family',
      home_your_name: 'Your name',
      home_your_name_ph: 'e.g. Sandra',
      home_who_joins: 'Who can join?',
      home_mode_open: 'Join by link',
      home_mode_open_desc: 'Share a link, or add people yourself',
      home_mode_strict: 'Invite only',
      home_mode_strict_desc: "Only people you add. They confirm via a link in their SMS",
      auto_draw_label: 'Draw automatically',
      auto_draw_hint: "Names are drawn as soon as everyone on the list has confirmed. This can't be undone, so add everyone first.",
      auto_draw_all_confirmed: 'Everyone has confirmed in the meantime. You can draw names now.',
      auto_draw_rest_confirmed: 'Everyone else has confirmed. You can draw names now.',
      home_passphrase: 'Passphrase',
      home_passphrase_ph: "Only for your first draw",
      home_test: "Test draw – no real SMS, same number allowed more than once",
      home_create: 'Create draw',
      home_fill_both: 'Please fill in both fields.',
      home_creating: 'Creating…',
      home_your_phone: 'Your phone',
      home_your_phone_hint: "We'll text you a code once. Your number is your login, on any device.",
      home_phone_required: 'Please enter your phone number.',
      home_code_title: 'Check your phone',
      home_code_hint: 'Enter the 6-digit code we sent to {phone}.',
      home_code_back: '← Edit details',
      home_passphrase_hint: "After your first draw, your number is enough.",
      home_verify_create: 'Verify & create draw',
      home_linked_to: '✓ This draw will be linked to {phone}',
      home_my_draws_link: 'Already in a draw? Open my draws →',

      // admin
      admin_invite_link_label: 'Invite link – for people who want to join',
      admin_round_link_label: "Link for participants – if someone can't find their SMS",
      admin_round_link_hint: "Everyone logs in with a code sent to their own number, so nobody can see anyone else's assignment.",
      admin_copied: 'Copied ✓',
      admin_share: 'Share',
      admin_copy: 'Copy',
      admin_participants: 'Participants',
      admin_confirmed: 'confirmed',
      admin_pending_count: 'pending',
      admin_refresh: '↺ Refresh',
      admin_no_one_strict: "Add the first people below.",
      admin_no_one_relaxed: 'No one has joined yet. Share the invite link!',
      admin_pending_badge: 'pending',
      admin_name_ph: 'Name',
      admin_resend_btn: 'Resend',
      admin_remove_confirm: 'Remove {name} from the draw?',
      admin_removed: '{name} removed.',
      admin_draw_confirm: "Draw names now? Everyone gets an SMS straight away telling them who they're giving to. This can't be undone.",
      admin_draw_confirm_test: "Draw names now? This can't be undone.",
      admin_invite_btn: '+ Invite',
      admin_add_btn: '+ Add',
      admin_name_phone_req: "Please enter a name and number.",
      admin_invite_sent: 'Invite sent to {name}.',
      admin_added: '{name} added.',
      admin_draw_test: 'Draw (test, no SMS)',
      admin_draw_sms: 'Draw & send SMS',
      admin_min_people: "At least {n} confirmed people needed",
      admin_cant_undo: "Everyone gets an SMS straight away telling them who they're giving to. This can't be undone.",
      admin_pending_left_out_one: "{name} hasn't confirmed yet and would be left out if you draw now.",
      admin_pending_left_out_many: "{n} participants haven't confirmed yet and would be left out if you draw now.",
      admin_draw_confirm_pending_one: "Draw without {name}? This can't be undone.",
      admin_draw_confirm_pending_many: "Not confirmed yet:\n{list}\n\nDraw without these people? This can't be undone.",
      admin_done_test: 'Names drawn. Test round, no SMS sent.',
      admin_done_sms: 'Names drawn. Everyone has been notified by SMS.',
      admin_private: "Assignments are secret – even from you.",
      admin_test_banner: 'Test round – duplicate numbers allowed, SMS only in the server log',
      admin_test_assignments: 'Test assignments:',
      admin_drawing: 'Drawing…',
      admin_badge_invite: 'Invite only',
      admin_badge_drawn: '✓ Drawn',
      admin_badge_open: 'In progress',
      admin_view: 'View →',
      admin_sms_history: 'SMS history',
      admin_sms_history_n: 'SMS history: {n}',
      admin_remove_label: 'Remove {name}',
      admin_back_my_draws: '← My draws',
      admin_all_my_draws: 'All my draws →',
      admin_sms_show: 'SMS history ({n})',
      admin_sms_hide: 'Hide SMS history',
      admin_sms_failed_badge: 'SMS failed',
      admin_alert_title: "These SMS couldn't be delivered:",
      admin_alert_hint: "Check the number. If it's wrong, remove the person and add them again.",
      admin_alert_hint_drawn: 'Try again in a moment. If it keeps failing, the number is probably wrong.',
      admin_alert_hint_account: "This is a problem with the SMS account (Twilio), not the number. Fix it there, then resend.",
      admin_resend_assignment_btn: 'Resend assignment',
      admin_assignment_resent: 'Assignment resent to {name}.',
      badge_test: 'Test',
      code_resend: 'Send code again',
      code_resent: "A new code is on its way.",

      sms_event_invite: 'Invitation sent',
      sms_event_invite_resent: 'Invitation resent',
      sms_event_check_invite: 'Asked for the invite again',
      sms_event_added: 'Told they were added',
      sms_event_assignment: 'Assignment sent',
      sms_event_assignment_resent: 'Assignment resent',
      sms_event_otp_blocked: "Asked for too many login codes. Can try again tomorrow.",
      sms_event_otp: "Requested a login code",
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
      my_draws_login_desc: "Enter your number – we'll text you a code and show you all your draws.",
      my_draws_code_sent: "If {phone} is part of a draw, a 6-digit code is on its way. It's valid for 10 minutes.",
      my_draws_failed: '{n} not delivered',
      my_draws_back_home: '← Home',
      my_draws_verify: 'Log in',
      my_draws_logout: 'Log out',
      my_draws_logged_in_as: 'Logged in as {phone}',
      my_draws_empty: "This number isn't part of any draw yet.",
      my_draws_count: '{n} confirmed',
      my_draws_people: '{n} people',
      my_draws_person: '1 person',
      my_draws_all_confirmed: 'all confirmed',
      my_draws_none: 'No one added yet',
      my_draws_new: '+ New draw',
      my_draws_role_owner: "Organised by you",
      my_draws_role_both: "Organised by you, and you're in",
      my_draws_p_waiting: "You're in – the draw is still to come",
      my_draws_p_invited: "You're invited – please accept",
      my_draws_p_drawn: "Names drawn – see who you're giving to",
      my_draws_p_missed: "Drawn without you – the invitation wasn't accepted",
      my_draws_manage: 'Manage',
      my_draws_view: "Who am I giving to?",
      my_draws_accept: 'Accept invitation',
      admin_my_assignment: "Who I’m giving to →",
      admin_login_title: 'Log in to manage this draw',
      admin_login_desc: "Enter the number you created this draw with. We'll text you a code.",
      admin_not_owner: 'Only the organiser can manage this draw.',
      round_login_title: 'Log in to see this draw',
      round_login_desc: "Open the link from your SMS – or enter your number and we'll text you a code.",
      round_no_access: "This number isn't part of this draw.",
      round_other_number: 'Log in with a different number →',
      round_manage: 'Manage this draw →',
      round_link_expired: "This link has expired. No problem – just get a code instead.",
      round_link_invalid: "This link doesn't work. No problem – just get a code instead.",

      // join
      join_strict: "{owner} invites everyone to this draw personally. Just ask if you’d like to join.",
      join_check_invite_heading: "Already invited, but can't find the SMS? Enter your number and we'll send it again.",
      join_check_invite_btn: "Resend my invitation",
      join_start_own: 'Start your own draw →',
      join_check_invite_sent: "Done! Your invitation is on its way to {phone}.",
      join_check_invite_confirmed: "You're already in! After the draw, we'll text you who you're giving to.",
      join_check_invite_drawn: "The names have been drawn. Open “My draws” to see who you're giving to.",
      join_check_invite_not_found: "We can't find this number in this draw. Is it the right one?",
      join_already_drawn: "The names have already been drawn.",
      join_check: "Who am I giving to? →",
      join_title: "Join “{name}”",
      join_desc: "{owner} is organising this draw. Add your name and number – after the draw, we'll text you who you're giving to.",
      join_whos_in: "Who's in so far ({n})",
      join_your_name: 'Your name',
      join_name_ph: 'e.g. Anna',
      join_phone: 'Phone number',
      join_phone_ph: 'e.g. +41 79 123 45 67',
      err_invalid_phone: "Please check the number. For numbers outside Switzerland, start with the country code, e.g. +49.",
      err_codes_daily: "Too many codes requested. Please try again tomorrow.",
      join_send_code: "Send code",
      join_code_hint: "We'll text you a code to check your number.",
      join_confirm: "Confirm and join",
      decline_btn: "This isn't me",
      decline_confirm: "Not {name}? We'll tell {owner} and won't text you about this draw again.",
      decline_done: "Thanks for letting us know.",
      admin_link_create: "Create invite link",
      admin_link_once: "Valid until {date}. Copy it now, it won't be shown again.",
      admin_link_name_ph: "Name (optional), e.g. Family chat",
      admin_link_n: "Link {n}",
      admin_links_one: "1 active link",
      admin_links_many: "{n} active links",
      admin_link_info: "Valid until {date} · {codes} asked for a code · {joins} joined",
      admin_link_stop: "Stop {name}",
      admin_link_stop_confirm: "Stop \"{name}\"? Nobody can join with it anymore. Everyone already in stays in.",
      admin_links_stop_all: "Stop all links",
      admin_links_stop_confirm: "Stop all links? Nobody can join with them anymore. Everyone already in stays in.",
      err_too_many_links: "Too many active links. Stop them all first, or wait until some expire.",
      err_link_expired: "This link is no longer valid. Ask the organiser for a new one.",
      admin_issues_title: "Having trouble joining",
      admin_issues_hint: "These people tried to join, but haven't confirmed their number. Only invite people you know.",
      admin_issue_codes: "Asked for too many codes",
      admin_issue_sms: "SMS couldn't be sent",
      admin_declined_badge: "not {name}?",
      admin_declined_info: "The person who got the SMS said they aren't {name}. Check the number. To fix it, remove this entry and add {name} again with the right number.",
      join_fill_both: 'Please fill in both fields.',
      join_joining: 'Joining…',
      join_success: "You're in, {name}!",
      join_sms_notice: "After the draw, we'll text {phone} who you're giving to.",
      join_check_later: "Open my draw →",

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
      check_back: "← Different number",
      check_enter_phone: 'Please enter your phone number.',
      check_sending: 'Sending…',
      check_enter_code: 'Please enter the code.',
      check_verifying: 'Verifying…',

      // view
      view_giving_to: "Hey {name}, you're giving to…",
      view_keep_secret: 'Keep it secret!',
      view_everyone: 'Everyone in this draw',
      view_new_link: 'All my draws →',

      // accept
      accept_already_in: "You're already in!",
      accept_check: "Who am I giving to? →",
      accept_invited_by: '{owner} invited you to join',
      accept_desc: "Hi {name}! Just confirm you're in.",
      accept_btn: 'Accept invitation',
      accept_joining: 'Joining…',
      accept_success: "You're in!",
      accept_sms: "After the draw, we'll text you who you're giving to.",
      accept_check_later: "Open my draw →",
    },

    de: {
      tagline: 'Wichteln, aber richtig.',
      loading: 'Wird geladen…',
      draw_not_found: 'Wichtelrunde nicht gefunden.',

      // index
      home_title: 'Neue Wichtelrunde starten',
      home_draw_name: 'Name der Wichtelrunde',
      home_draw_name_ph: 'z.B. Weihnachten {year} Familie Hofer',
      home_your_name: 'Dein Name',
      home_your_name_ph: 'z.B. Sandra',
      home_who_joins: 'Wer kann mitmachen?',
      home_mode_open: 'Beitritt per Link',
      home_mode_open_desc: 'Teile einen Link oder füge Personen selbst hinzu',
      home_mode_strict: 'Nur auf Einladung',
      home_mode_strict_desc: "Nur wen du hinzufügst. Alle bestätigen per Link in ihrer SMS",
      auto_draw_label: 'Automatisch auslosen',
      auto_draw_hint: 'Sobald alle auf der Liste bestätigt haben, wird automatisch ausgelost. Das lässt sich nicht rückgängig machen. Füge also zuerst alle hinzu.',
      auto_draw_all_confirmed: 'Inzwischen haben alle bestätigt. Du kannst jetzt auslosen.',
      auto_draw_rest_confirmed: 'Alle anderen haben bestätigt. Du kannst jetzt auslosen.',
      home_passphrase: 'Passphrase',
      home_passphrase_ph: "Nur für deine erste Wichtelrunde",
      home_test: "Testrunde – keine echten SMS, gleiche Nummer mehrfach erlaubt",
      home_create: 'Wichtelrunde erstellen',
      home_fill_both: 'Bitte beide Felder ausfüllen.',
      home_creating: 'Wird erstellt…',
      home_your_phone: 'Deine Telefonnummer',
      home_your_phone_hint: "Wir schicken dir einmalig einen Code. Deine Nummer ist dein Login – auf jedem Gerät.",
      home_phone_required: 'Bitte gib deine Telefonnummer ein.',
      home_code_title: 'Schau auf dein Handy',
      home_code_hint: 'Gib den 6-stelligen Code ein, den wir an {phone} gesendet haben.',
      home_code_back: '← Angaben ändern',
      home_passphrase_hint: "Ab deiner zweiten Wichtelrunde reicht deine Nummer.",
      home_verify_create: 'Bestätigen & Wichtelrunde erstellen',
      home_linked_to: '✓ Diese Wichtelrunde wird mit {phone} verknüpft',
      home_my_draws_link: 'Schon dabei? Meine Wichtelrunden öffnen →',

      // admin
      admin_invite_link_label: 'Einladungslink – für alle, die mitmachen wollen',
      admin_round_link_label: "Link für Teilnehmende – falls jemand die SMS nicht findet",
      admin_round_link_hint: "Alle melden sich mit einem Code an ihre eigene Nummer an. So sieht niemand eine fremde Zuteilung.",
      admin_copied: 'Kopiert ✓',
      admin_share: 'Teilen',
      admin_copy: 'Kopieren',
      admin_participants: "Teilnehmende",
      admin_confirmed: 'bestätigt',
      admin_pending_count: 'ausstehend',
      admin_refresh: '↺ Aktualisieren',
      admin_no_one_strict: "Füge unten die ersten Personen hinzu.",
      admin_no_one_relaxed: 'Noch niemand dabei. Teile den Einladungslink!',
      admin_pending_badge: 'ausstehend',
      admin_name_ph: 'Name',
      admin_resend_btn: 'Erneut senden',
      admin_remove_confirm: '{name} aus der Wichtelrunde entfernen?',
      admin_removed: '{name} entfernt.',
      admin_draw_confirm: "Jetzt auslosen? Alle erfahren sofort per SMS, wen sie beschenken. Das lässt sich nicht rückgängig machen.",
      admin_draw_confirm_test: "Jetzt auslosen? Das lässt sich nicht rückgängig machen.",
      admin_invite_btn: '+ Einladen',
      admin_add_btn: '+ Hinzufügen',
      admin_name_phone_req: "Bitte Name und Nummer eingeben.",
      admin_invite_sent: 'Einladung an {name} gesendet.',
      admin_added: '{name} hinzugefügt.',
      admin_draw_test: 'Auslosen (Test, keine SMS)',
      admin_draw_sms: 'Auslosen & SMS senden',
      admin_min_people: "Mindestens {n} bestätigte Personen nötig",
      admin_cant_undo: "Alle erfahren sofort per SMS, wen sie beschenken. Das lässt sich nicht rückgängig machen.",
      admin_pending_left_out_one: "{name} hat noch nicht bestätigt und wäre nicht dabei, wenn du jetzt auslost.",
      admin_pending_left_out_many: "{n} Teilnehmende haben noch nicht bestätigt und wären nicht dabei, wenn du jetzt auslost.",
      admin_draw_confirm_pending_one: "Ohne {name} auslosen? Das lässt sich nicht rückgängig machen.",
      admin_draw_confirm_pending_many: "Noch nicht bestätigt:\n{list}\n\nOhne diese Personen auslosen? Das lässt sich nicht rückgängig machen.",
      admin_done_test: 'Ausgelost. Testrunde, keine SMS gesendet.',
      admin_done_sms: 'Ausgelost. Alle wurden per SMS benachrichtigt.',
      admin_private: "Die Zuteilungen sind geheim – auch für dich.",
      admin_test_banner: "Testrunde – gleiche Nummern erlaubt, SMS nur im Server-Log",
      admin_test_assignments: 'Testzuteilungen:',
      admin_drawing: 'Wird ausgelost…',
      admin_badge_invite: 'Nur Einladung',
      admin_badge_drawn: '✓ Ausgelost',
      admin_badge_open: 'Läuft',
      admin_view: 'Anzeigen →',
      admin_sms_history: 'SMS-Verlauf',
      admin_sms_history_n: 'SMS-Verlauf: {n}',
      admin_remove_label: '{name} entfernen',
      admin_back_my_draws: '← Meine Wichtelrunden',
      admin_all_my_draws: 'Alle meine Wichtelrunden →',
      admin_sms_show: 'SMS-Verlauf ({n})',
      admin_sms_hide: 'SMS-Verlauf ausblenden',
      admin_sms_failed_badge: 'SMS fehlgeschlagen',
      admin_alert_title: 'Diese SMS konnten nicht zugestellt werden:',
      admin_alert_hint: 'Prüfe die Nummer. Ist sie falsch, entferne die Person und füge sie neu hinzu.',
      admin_alert_hint_drawn: 'Versuche es gleich nochmals. Schlägt es wieder fehl, ist die Nummer wahrscheinlich falsch.',
      admin_alert_hint_account: 'Das liegt am SMS-Konto (Twilio), nicht an der Nummer. Behebe es dort und sende dann erneut.',
      admin_resend_assignment_btn: 'Zuteilung erneut senden',
      admin_assignment_resent: 'Zuteilung erneut an {name} gesendet.',
      badge_test: 'Test',
      code_resend: 'Code erneut senden',
      code_resent: "Ein neuer Code ist unterwegs.",

      sms_event_invite: 'Einladung gesendet',
      sms_event_invite_resent: 'Einladung erneut gesendet',
      sms_event_check_invite: 'Einladung nochmals angefordert',
      sms_event_added: 'Über Teilnahme informiert',
      sms_event_assignment: 'Zuteilung gesendet',
      sms_event_assignment_resent: 'Zuteilung erneut gesendet',
      sms_event_otp_blocked: "Zu viele Anmeldecodes angefordert. Morgen geht es wieder.",
      sms_event_otp: "Anmeldecode angefordert",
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
      my_draws_login_desc: "Gib deine Nummer ein – wir schicken dir einen Code und zeigen dir alle deine Wichtelrunden.",
      my_draws_code_sent: "Falls {phone} bei einer Wichtelrunde dabei ist, ist ein 6-stelliger Code unterwegs. Er gilt 10 Minuten.",
      my_draws_failed: '{n} nicht zugestellt',
      my_draws_back_home: '← Startseite',
      my_draws_verify: 'Anmelden',
      my_draws_logout: 'Abmelden',
      my_draws_logged_in_as: 'Angemeldet als {phone}',
      my_draws_empty: 'Diese Nummer ist noch bei keiner Wichtelrunde dabei.',
      my_draws_count: '{n} bestätigt',
      my_draws_people: '{n} Personen',
      my_draws_person: '1 Person',
      my_draws_all_confirmed: 'alle bestätigt',
      my_draws_none: 'Noch niemand dabei',
      my_draws_new: '+ Neue Wichtelrunde',
      my_draws_role_owner: "Von dir organisiert",
      my_draws_role_both: "Von dir organisiert, und du machst mit",
      my_draws_p_waiting: "Du bist dabei – die Auslosung folgt",
      my_draws_p_invited: 'Du bist eingeladen – bitte annehmen',
      my_draws_p_drawn: 'Ausgelost – schau, wen du beschenkst',
      my_draws_p_missed: 'Ohne dich ausgelost – Einladung nicht angenommen',
      my_draws_manage: 'Verwalten',
      my_draws_view: "Wen beschenke ich?",
      my_draws_accept: 'Einladung annehmen',
      admin_my_assignment: "Wen beschenke ich? →",
      admin_login_title: 'Melde dich an, um diese Wichtelrunde zu verwalten',
      admin_login_desc: "Gib die Nummer ein, mit der du diese Wichtelrunde erstellt hast. Wir schicken dir einen Code per SMS.",
      admin_not_owner: 'Nur wer die Wichtelrunde organisiert, kann sie verwalten.',
      round_login_title: 'Melde dich an, um diese Wichtelrunde zu sehen',
      round_login_desc: "Öffne den Link aus deiner SMS – oder gib deine Nummer ein, und wir schicken dir einen Code.",
      round_no_access: "Mit dieser Nummer bist du bei dieser Wichtelrunde nicht dabei.",
      round_other_number: 'Mit anderer Nummer anmelden →',
      round_manage: 'Wichtelrunde verwalten →',
      round_link_expired: "Dieser Link ist abgelaufen. Kein Problem – lass dir einfach einen Code schicken.",
      round_link_invalid: "Dieser Link funktioniert leider nicht. Lass dir einfach einen Code schicken.",

      // join
      join_strict: "Zu dieser Wichtelrunde lädt {owner} alle persönlich ein. Frag einfach nach, wenn du mitmachen möchtest.",
      join_check_invite_heading: "Schon eingeladen, aber die SMS ist weg? Gib deine Nummer ein, wir schicken sie dir nochmals.",
      join_check_invite_btn: "Einladung nochmals schicken",
      join_start_own: 'Eigene Wichtelrunde starten →',
      join_check_invite_sent: "Erledigt! Die Einladung ist unterwegs an {phone}.",
      join_check_invite_confirmed: "Du bist schon dabei! Nach der Auslosung erfährst du per SMS, wen du beschenkst.",
      join_check_invite_drawn: "Es wurde schon ausgelost. Unter „Meine Wichtelrunden“ siehst du, wen du beschenkst.",
      join_check_invite_not_found: "Diese Nummer finden wir in dieser Wichtelrunde nicht. Ist es die richtige?",
      join_already_drawn: "Hier wurde schon ausgelost.",
      join_check: "Wen beschenke ich? →",
      join_title: "Mach mit bei „{name}“",
      join_desc: "{owner} organisiert diese Wichtelrunde. Trag dich mit Namen und Nummer ein – nach der Auslosung erfährst du per SMS, wen du beschenkst.",
      join_whos_in: 'Bereits dabei ({n})',
      join_your_name: 'Dein Name',
      join_name_ph: 'z.B. Anna',
      join_phone: 'Telefonnummer',
      join_phone_ph: 'z.B. +41 79 123 45 67',
      err_invalid_phone: "Bitte prüfe die Nummer. Bei Nummern ausserhalb der Schweiz beginne mit der Landesvorwahl, z. B. +49.",
      err_codes_daily: "Zu viele Codes angefordert. Bitte versuche es morgen wieder.",
      join_send_code: "Code senden",
      join_code_hint: "Wir schicken dir per SMS einen Code, um deine Nummer zu prüfen.",
      join_confirm: "Bestätigen und mitmachen",
      decline_btn: "Das bin ich nicht",
      decline_confirm: "Du bist nicht {name}? Wir sagen {owner} Bescheid und schicken dir zu dieser Wichtelrunde keine SMS mehr.",
      decline_done: "Danke für den Hinweis.",
      admin_link_create: "Einladungslink erstellen",
      admin_link_once: "Gültig bis {date}. Kopiere ihn jetzt, er wird nicht nochmals angezeigt.",
      admin_link_name_ph: "Name (optional), z. B. Familienchat",
      admin_link_n: "Link {n}",
      admin_links_one: "1 aktiver Link",
      admin_links_many: "{n} aktive Links",
      admin_link_info: "Gültig bis {date} · {codes} Code angefordert · {joins} beigetreten",
      admin_link_stop: "{name} sperren",
      admin_link_stop_confirm: "„{name}“ sperren? Damit kann niemand mehr beitreten. Wer schon dabei ist, bleibt dabei.",
      admin_links_stop_all: "Alle Links sperren",
      admin_links_stop_confirm: "Alle Links sperren? Damit kann niemand mehr beitreten. Wer schon dabei ist, bleibt dabei.",
      err_too_many_links: "Zu viele aktive Links. Sperre zuerst alle oder warte, bis einige ablaufen.",
      err_link_expired: "Dieser Link ist nicht mehr gültig. Frag die Person, die die Wichtelrunde organisiert, nach einem neuen.",
      admin_issues_title: "Probleme beim Mitmachen",
      admin_issues_hint: "Diese Personen wollten mitmachen, haben ihre Nummer aber nicht bestätigt. Lade nur Personen ein, die du kennst.",
      admin_issue_codes: "Zu viele Codes angefordert",
      admin_issue_sms: "SMS konnte nicht gesendet werden",
      admin_declined_badge: "nicht {name}?",
      admin_declined_info: "Wer die SMS bekommen hat, ist laut eigener Angabe nicht {name}. Prüfe die Nummer. Lösche dann diesen Eintrag und füge {name} mit der richtigen Nummer neu hinzu.",
      join_fill_both: 'Bitte beide Felder ausfüllen.',
      join_joining: "Einen Moment…",
      join_success: '{name}, du bist dabei!',
      join_sms_notice: "Nach der Auslosung bekommst du eine SMS an {phone}.",
      join_check_later: "Zu meiner Wichtelrunde →",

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
      check_back: "← Andere Nummer",
      check_enter_phone: 'Bitte gib deine Telefonnummer ein.',
      check_sending: 'Wird gesendet…',
      check_enter_code: 'Bitte gib den Code ein.',
      check_verifying: 'Wird überprüft…',

      // view
      view_giving_to: "Hey {name}, du beschenkst…",
      view_keep_secret: 'Pst, Geheimnis!',
      view_everyone: 'Alle in dieser Wichtelrunde',
      view_new_link: 'Alle meine Wichtelrunden →',

      // accept
      accept_already_in: 'Du bist bereits dabei!',
      accept_check: "Wen beschenke ich? →",
      accept_invited_by: '{owner} hat dich zum Wichteln eingeladen',
      accept_desc: "Hallo {name}! Bestätige kurz, dass du dabei bist.",
      accept_btn: 'Einladung annehmen',
      accept_joining: "Einen Moment…",
      accept_success: 'Du bist dabei!',
      accept_sms: "Nach der Auslosung erfährst du per SMS, wen du beschenkst.",
      accept_check_later: "Zu meiner Wichtelrunde →",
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

  // Gold outline icons (Lucide shapes). icon() is inline and takes the text colour; iconRing() sits in the faint gold ring.
  const ICONS = {
    lock: '<rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    gift: '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13"/><path d="M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7"/><path d="M7.5 8a2.5 2.5 0 0 1 0-5A4.8 8 0 0 1 12 8a4.8 8 0 0 1 4.5-5 2.5 2.5 0 0 1 0 5"/>',
    tree: '<path d="m17 14 3 3.3a1 1 0 0 1-.7 1.7H4.7a1 1 0 0 1-.7-1.7L7 14h-.3a1 1 0 0 1-.7-1.7L9 9h-.2A1 1 0 0 1 8 7.3L12 3l4 4.3a1 1 0 0 1-.8 1.7H15l3 3.3a1 1 0 0 1-.7 1.7H17Z"/><path d="M12 22v-3"/>',
    clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
    alert: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
    eyeOff: '<path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49"/><path d="M14.084 14.158a3 3 0 0 1-4.242-4.242"/><path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143"/><path d="m2 2 20 20"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    checkCircle: '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
    flask: '<path d="M14 2v6a2 2 0 0 0 .245.96l5.51 10.08A2 2 0 0 1 18 22H6a2 2 0 0 1-1.755-2.96l5.51-10.08A2 2 0 0 0 10 8V2"/><path d="M6.453 15h11.094"/><path d="M8.5 2h7"/>',
    mail: '<rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
    resend: '<path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/>',
    userCheck: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="m16 11 2 2 4-4"/>',
    plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
    eye: '<path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/>',
    message: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
    x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    chevron: '<path d="m6 9 6 6 6-6"/>',
  };
  window.icon = (name, cls = '') => `<svg class="ico${cls ? ' ' + cls : ''}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;
  window.iconRing = (name) => `<span class="icon-ring" aria-hidden="true"><svg viewBox="0 0 24 24">${ICONS[name]}</svg></span>`;
  window.lockIcon = iconRing('lock');

  // +41790000000 → +41 79 000 00 00 (Swiss layout; other countries get light grouping)
  window.formatPhone = (p) => {
    const s = String(p || '').replace(/\s+/g, '');
    let m = s.match(/^\+41(\d{2})(\d{3})(\d{2})(\d{2})$/);
    if (m) return `+41 ${m[1]} ${m[2]} ${m[3]} ${m[4]}`;
    m = s.match(/^\+(\d{2})(\d+)$/);
    return m ? `+${m[1]} ${m[2].replace(/(\d{3})(?=\d{3})/g, '$1 ')}` : s;
  };

  // The server's error in the page's language where there is a text for it
  window.errorText = (data) => {
    const key = `err_${data?.code}`;
    return data?.code && t(key) !== key ? t(key) : data?.error;
  };

  // Catches typos before anything is sent. The server checks again.
  window.phoneError = async (phone) => {
    const { isValidPhone } = await import('/phone.js');
    return isValidPhone(phone) ? null : t('err_invalid_phone');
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
