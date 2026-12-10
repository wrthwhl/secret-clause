# Roadmap

Open work, roughly in order. Details live in the linked plans.

## Before going live with email
- Privacy page for email, Resend and accounts (wording being agreed).
- Review of the page wording: `docs/review-2026-12-09.md`.
- Resend account, domain and DNS; Netlify settings (`RESEND_API_KEY`, `EMAIL_FROM`, `SMS_ENABLED=1`, `ADMINS`).

## Features
- Hand over or delete a round, with a message to its participants (`docs/users-plan.md`).
- Warning email before an account is deleted.
- Optional end date per round.
- Avoiding repeat pairs with fingerprints and consent.
- Admin overview of all rounds.
- **App (PWA):** installable on the home screen, works offline where it can (caching), push notifications
  (e.g. "the draw is done") as a free alternative to email and SMS. Added 10 December 2026.

## Later
- Remove the one-off conversions at start (`linkUsers`, `unifyPhones`, `keepOldJoinLinks`) once live.
- `SMS_COUNTRIES` (abuse review fix 2), if the site opens up.
- Parked ideas: draw flow for organisers, gift-wish signal.
