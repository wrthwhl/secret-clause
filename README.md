# Secret Clause

Secret Santa by SMS. The organiser starts a round, people join by link or invitation, and after the draw everyone gets a private link that shows only who they give to. Nobody, not even the organiser, sees the whole list.

English and German. I built it for my family, and it ran our draw for Christmas 2026.

| Start a round | Join | After the draw | Your result |
|---|---|---|---|
| ![Start page](docs/screenshots/1-start.jpg) | ![Joining a round](docs/screenshots/2-join.jpg) | ![The organiser's page after the draw](docs/screenshots/3-organiser.jpg) | ![A person's result](docs/screenshots/4-result.jpg) |

## What it does
- **Two ways to join:** a shareable link, or invite-only, where each person confirms via SMS.
- **Phone number as login:** a one-time code, no passwords or accounts.
- **A fair draw:** nobody draws themselves, and a final check confirms that everyone gives once and receives once before anything is saved.
- **Private results:** each person's link shows only their own match, with a small Santa animation that reveals the name.
- **SMS cost limits:** a daily cap for the whole app, and per-person limits against abuse.

## How it's built
- Node.js and Express, served as a Netlify function, with static pages in `public/` (plain HTML, CSS and JavaScript, no framework).
- SQLite locally, Turso (libSQL) live.
- Twilio for SMS.
- Tests: Vitest for the logic and the API, Playwright for whole journeys in a real browser against a fake Twilio. They run on every push.

## Run it locally
```bash
npm install
cp .env.example .env
DEV_LOG_OTP=1 npm run dev # the organiser's login code goes to the console instead of SMS
```
Then open http://localhost:3000. Without Twilio values you can start a round and look around. Joining and the draw text people, so they need a Twilio account; the browser tests run that whole flow with a fake Twilio.

## Tests
```bash
npm test             # logic and API tests
npm run test:e2e     # browser tests (uses your installed Chrome)
npm run screenshots  # makes the screenshots above
```

## Licence
The code is under the [MIT licence](LICENSE). The Santa pictures and animations were made with AI image and video tools for this app.
