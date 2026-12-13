# Secret Clause

Secret Santa where the organiser never sees who got whom. The organiser starts a round, people join by link or invitation, and after the draw everyone gets a private link that shows only who they give to.

English and German. I built it for my family, and it ran our draw for Christmas 2026.

| Start a round | Join | After the draw | Your result |
|---|---|---|---|
| ![Start page](docs/screenshots/1-start.jpg) | ![Joining a round](docs/screenshots/2-join.jpg) | ![The organiser's page after the draw](docs/screenshots/3-organiser.jpg) | ![A person's result](docs/screenshots/4-result.jpg) |

## What it does
- **Two ways to join:** a shareable link, or invite-only for people the organiser adds.
- **Email login, no passwords:** a one-time code. An account can hold several addresses and keeps your rounds under My draws.
- **A fair draw:** nobody draws themselves, and a separate check confirms that everyone gives once and receives once before anything is saved.
- **Private results:** each person's link shows only their own match, revealed by Mr or Mrs Clause.
- **Data that goes away:** delete your account yourself, or let it be deleted a set number of days after your last login once you're in no round. Rounds are deleted 13 months after their draw.

## Decisions
- **No framework.** I had mostly built with Next.js and wanted to see what a project looks like without one, and so what a framework actually provides.
- **SMS first, then email.** To get it working quickly and easily for my family, SMS did the job really well. To open it up without paid texts that strangers can trigger, email is now the default. SMS has to be switched on for the whole app, and then per round by an app admin.
- **Limits as a safety net.** Email is capped per day and per month at Resend's free plan, and 20% is held back so draw results still go out. SMS has a daily cap, and there are limits per address, person and IP.
- **Turso.** A serverless function needs a database outside itself, and libSQL behaves like the SQLite used locally. I've always liked SQLite's simplicity, and I think something like it is enough for far more than people use it for. Netlify over Vercel is personal preference.
- **Fakes at the edges.** Browser tests run the real server and replace only Twilio and the email service.
- **Looking back.** This started as an exploration, and tests and CI from day one would have got in the way of seeing a first version come together. Some later changes probably cost more because of that path, but building with AI, it barely mattered.

## Known limits
- The database stores who gives to whom in plain form. Organisers and participants can't see the list, but whoever runs the server can.

## How I used AI
I decided the product, the privacy and cost rules and the wording; Claude Code wrote the code and tests. The Santa pictures and animations were made with Gemini and Flow.

## How it's built
- Node.js and Express, served as a Netlify function, with static pages in `public/` (plain HTML, CSS and JavaScript).
- SQLite locally, Turso (libSQL) live.
- Resend for email, Twilio for SMS.
- Vitest for the logic and the API, Playwright for whole journeys in a real browser. Both run on every push.

## Run it locally
```bash
npm install
cp .env.example .env
DEV_LOG_OTP=1 npm run dev # login codes go to the console instead of being sent
```
Then open http://localhost:3000. Without Resend or Twilio keys you can start a round and look around. Sending invitations and results needs real keys; the browser tests run that whole flow with fakes.

## Tests
```bash
npm test             # logic and API tests
npm run test:e2e     # browser tests (uses your installed Chrome)
npm run screenshots  # makes the screenshots above
```

## Licence
The code is under the [MIT licence](LICENSE).
