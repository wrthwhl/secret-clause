# Running without SMS

Decided 8 December 2026: the app must be able to work entirely without SMS, so it can open to the public without paid texts that strangers can trigger. Nothing is built yet. This is the plan to agree on first.

## The idea in one line

A person's **address** is a phone number *or* an email address. Everything that today says "phone" (who you are, who gets a message, limits, blocks) works with either. Email always works. SMS is off by default and allowed per round (later per group or per organiser).

## Where SMS is allowed
- `SMS_ENABLED=0` is the master switch: no SMS anywhere, whatever a round says.
- With it on, a round sends SMS only if it has `sms_allowed = 1`. An app admin turns that on for a round. Later the same flag can come from a group or an organiser.
- Login codes don't belong to a round. They go by SMS only to a number that is already in a round with SMS allowed (or to an app admin). Everyone else logs in by email.
- Rounds made before this change get `sms_allowed = 1`, so they keep working as they do today.

## Why this shape

The phone number does two jobs today:

1. **It is who you are.** Logins, "my draws", the organiser of a round, the same person across rounds, "This isn't me" blocks: all look up the phone (`owner_sessions.phone`, `draws.owner_phone`, `participants.phone`, `sms_blocks`, `join_issues`, `owner_otps`, `sms_slots`).
2. **It is where messages go.** Four kinds: login codes, invitations, "you give a present to …" after the draw, and resends of the last two.

Almost every use of the phone is *"is this the same as that?"*. A column that holds `+41791234567` or `anna@example.ch` answers that question just as well. So the change is mostly at the edges (reading what people type, and sending), not in every query.

## What changes

### Server
- **One address helper** next to `public/phone.js`: `normaliseAddress()` (email → trimmed, lower case; anything else → `normalisePhone`), `isValidAddress()`, `isEmail()`.
- **One way to send:** `deliver(address, message)` picks SMS or email. Each message gets an email version (subject + text, with the same links) beside the SMS text in `src/sms.js` (renamed to `src/messages.js`).
- **Email provider:** a small API call (Resend or Postmark), with a key in Netlify's settings. Needs DNS records on the site's domain so emails don't land in spam.
- **Limits** (`src/sms-limits.js`): the same slots and limits work per address. Email gets its own daily cap for the whole app (much higher, since it costs nearly nothing), so a flood of emails can't use up the SMS budget or the other way round.
- **Setting `SMS_ENABLED=0`:** phone numbers are refused with a clear message, so no SMS can ever be sent. Twilio stays optional.
- **Columns:** keep the names (`phone`, `owner_phone`, …) and only change what they may hold, or rename them to `address` in one migration. I'd keep the names for now: less risk, and the code comment explains it.
- **Admin addresses**: replaced by `ADMINS` (emails) and accounts, see `docs/users-plan.md`.

### Pages
- Every phone field (log in, create, join by link, add a person, "check my invitation") becomes **"Phone or email"**, or **"Email"** alone when SMS is off. `type="text"` with the right keyboard hint is the hard part on phones; one field is simpler than two.
- Texts that say "SMS" ("we'll text you a code", "Could not send SMS", the history on the admin page) say "message", or name the channel per person.
- The admin page's history shows email events like SMS events.

### What stays the same
- Existing rounds, links and logins keep working; their addresses are phone numbers.
- Join links, invite-only rounds, auto-draw, the draw itself, the reveal.
- Codes still have 6 digits, 10 minutes, 5 tries.

## Risks
- **Spam folders.** A login code in spam looks like "the app is broken". Needs proper DNS (SPF, DKIM, DMARC) and a sender on the site's own domain. Worth a test with Gmail, Outlook and Bluewin before relying on it.
- **Email abuse.** Join links can still make the app email any address. It costs almost nothing, but enough spam complaints get the sender blocked. The same per-address, per-IP and per-link limits apply.
- **A person with both.** Anna joins one round by phone and another by email: to the app these are two people, and "my draws" shows only the rounds of the address she logged in with. Fine for now; joining them is a later feature.

## Order of work (each step its own commit)
1. Address helper + tests (no visible change).
2. Email sending + message texts in both forms, with a test mode that prints instead of sending (as test rounds do).
3. Server accepts email everywhere a phone is accepted; limits per address; `SMS_ENABLED` switch.
4. Pages: field, wording, admin history.
5. Privacy page: email addresses are stored and sent through the provider.
6. Real test with live email on a test round, then push.

## Decided (8 December 2026)
- Sender domain: `secret-clause.wrthwhl.cloud` (changed 16 December 2026; `secret-clause.cloud` isn't set up). DNS is on Cloudflare, Marco can add records.
- Email language: the language the person used on the site. Stored per person (`lang`); someone the organiser adds gets the organiser's language until they visit themselves.
- Fields: where SMS is allowed, show a phone field and an email field; otherwise email only.
- SMS stays possible per round (later per group or organiser), see "Where SMS is allowed".
- Wording agreed: subject on the first line, code in the subject, no emoji at the start of an email line. No receiver name in any email or SMS; the round page reveals it. Texts in `src/email.js` and `src/sms.js`.
- Email provider: Resend (Proton SMTP and self-hosting were considered and dropped: the app would send from a personal mail account, and self-hosted mail lands in spam).

## Status
- Step 1 (address helper), step 2 (email sending and texts) and step 3 (server) are done; see git log.
- Step 3 as built: `SMS_ENABLED=1` is the master switch (off when unset). `draws.sms_allowed` is off for new rounds; rounds that existed when the column was added keep SMS. App admins switch it with `POST /api/admin/:token/sms`. Phone logins only for app admins and numbers in a round with SMS. Email has its own daily cap, `EMAIL_DAILY_LIMIT` (default 100, Resend's free daily allowance). Each person's language is in `participants.lang`.
- Email limits (after step 3): `EMAIL_MONTHLY_LIMIT` (default 3000, calendar month UTC; check Resend's reset date once the account exists), `EMAIL_DRAW_RESERVE_PERCENT` (default 20: codes and invitations stop at 80%, draw results may use the rest), one warning at `EMAIL_WARN_PERCENT` (default 60) per day and per month to `ALERT_EMAIL`, else to admin email addresses, else the log. Email slots keep their address one day, then only count for the month. `GET /api/app-admin/usage` gives the numbers for the admin view (step 4).
- Browser tests (e2e) fail until step 4: the pages still only have a phone field, and new organisers can no longer log in by phone. Don't push before step 4.
- Before the push that brings this live: set `SMS_ENABLED=1`, `RESEND_API_KEY` and `EMAIL_FROM` on Netlify, or the existing rounds stop sending SMS.

