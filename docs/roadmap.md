# Roadmap

Open work, roughly in order. Details live in the linked plans.

Email login and accounts went live on 16 December 2026.

## Features
- Accounts optional for participants (decided 16 December 2026).
- Naming new app admins in the app: they need an account with a verified mobile number first.
- "Your account" on its own page.
- Hand over or delete a round, with a message to its participants (`docs/users-plan.md`).
- Warning email before an account is deleted.
- Optional end date per round (built 28 December 2026, not deployed).
- Avoiding repeat pairs with fingerprints and consent.
- Reminders to participants before the end date (3 months, 3 weeks, 3 days; each can be switched off). Built 28 December 2026, not deployed.
- Starting a round again with the same people (live since 25 December 2026).
- Then keep only a small record after a month, and give people full control over what is kept and for how long.
- Exclusions (who mustn't draw whom): entered by the organiser and copied to the next round.
- Admin overview of all rounds.
- **App (PWA):** installable on the home screen, works offline where it can (caching), push notifications
  (e.g. "the draw is done") as a free alternative to email and SMS. Added 10 December 2026.

## Later
- Replace `module.register()` in the browser test server before the next Node upgrade.
- Encrypting who gives to whom: decide before opening the app beyond family.
- A staging deploy with its own database.
- Publishing only after the browser tests too (the Netlify build runs the unit tests).
- Remove the one-off conversions at start (`linkUsers`, `unifyPhones`, `keepOldJoinLinks`); they can go now.
- `SMS_COUNTRIES` (only send SMS to the countries the app is for), if the site opens up.
- Parked ideas: draw flow for organisers, gift-wish signal.
