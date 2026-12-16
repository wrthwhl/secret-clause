# Roadmap

Open work, roughly in order. Details live in the linked plans.

## Before going live with email
- Resend account and DNS for `secret-clause.wrthwhl.cloud`.
- Netlify: check the values of `RESEND_API_KEY`, `EMAIL_FROM`, `SMS_ENABLED=1` and `ADMINS`. Previews and branch
  deploys have no access to the live database.
- A fresh database backup; after the deploy, check that old rounds still send SMS and send one real SMS and email.
- Retry emails that Resend refuses for coming too fast (its limit is per second; a draw sends all at once).
- Wording for a failed login email: the error still says "Could not send SMS".

## Features
- Accounts optional for participants (decided 16 December 2026).
- Naming new app admins in the app: they need an account with a verified mobile number first.
- "Your account" on its own page.
- Hand over or delete a round, with a message to its participants (`docs/users-plan.md`).
- Warning email before an account is deleted.
- Optional end date per round.
- Avoiding repeat pairs with fingerprints and consent.
- Admin overview of all rounds.
- **App (PWA):** installable on the home screen, works offline where it can (caching), push notifications
  (e.g. "the draw is done") as a free alternative to email and SMS. Added 10 December 2026.

## Later
- Encrypting who gives to whom: decide before opening the app beyond family.
- A staging deploy with its own database.
- Publishing only after the browser tests too (the Netlify build runs the unit tests).
- Remove the one-off conversions at start (`linkUsers`, `unifyPhones`, `keepOldJoinLinks`) once live.
- `SMS_COUNTRIES` (only send SMS to the countries the app is for), if the site opens up.
- Parked ideas: draw flow for organisers, gift-wish signal.
