# User accounts

Decided 8 December 2026: people become users in the database. A user has an email address or a phone number, or both.
App admins must have both. Built before step 4 of `docs/no-sms-plan.md`, so the pages are made once, on users.

## The idea

A **user** is the set of verified addresses of one person: at most one email address and at most one phone number,
at least one of them. A **round belongs to its organiser's user**. Participants keep their address, because that is
where invitations and draw results go.

```
users:          id, email (unique, may be empty), phone (unique, may be empty), lang,
                delete_after_days (28 by default, empty = keep), last_login_at, created_at
draws:          owner_user_id (owner_phone stays as the organiser's contact address)
owner_sessions: user_id instead of phone (link logins from a message stay as they are: one round, no user)
```

- **My rounds** = rounds my user owns, plus rounds where one of my addresses takes part.
- **Logging in** with a code to an address: the user with that address, or a new user with only that address.
  Who may get a code stays as today (known addresses, or the passphrase to create a round; SMS only where allowed).
- **Adding an address**, logged in: a code to the new address, then it is added to my user.
  - If no user has it, it's simply added.
  - If another user has it, that user is merged into mine, as both are now proven to be the same person: their
    logins and rounds move over to my user.
  - A user holds one email and one phone. If the merge would leave two emails or two phones, it's refused with a
    clear message (very rare: someone with two accounts that each have both).
- **Removing an address**, logged in: e.g. the phone number, while the email stays. Logins made with it end.
  The only address can't be removed: that's deleting the account. Rounds it takes part in keep it until they
  are deleted.
- **Messages** still go to the address the round has for the person. Choosing "send me email instead" is a later feature.

## App admins

- `ADMINS=marco@example.ch` lists admin email addresses (comma-separated). Replaces `ADMIN_PHONES`.
- A user is an app admin only if their email is in `ADMINS` **and** they have a verified phone. Until then the page
  asks them to add their phone. The phone is needed for SMS logins and the release check.
- A phone login counts as admin too, because the phone belongs to that admin's user.
- The release check texts the phone of the first admin in `ADMINS`. The warning when emails run low goes to the
  admins' emails, unless `ALERT_EMAIL` is set.
- Adding a phone to an account needs an SMS, which `SMS_ENABLED` allows for admins and numbers in SMS rounds only.

## Keeping data short

The privacy page promises that rounds are deleted 13 months after their draw. Users should not outlive that
without choosing to. Each user has a setting (wording to be agreed in step 4):

    [x] Delete my account [ 28 ] days after my last login, when I'm in no round

- On by default, 28 days. The number can be 7 to 730.
- Unticked: the account is kept until the user deletes it.
- "Delete my account" button, always available.
- "In no round" means: no round left (not as organiser, not as participant). Rounds themselves are still
  deleted 13 months after their draw.
- Admins are never deleted by the cleanup.
- TODO: email the user before their account is deleted (e.g. 7 days before), with a link to log in and keep it.
  Wording to be agreed first.

## Deleting an account (proposal, 8 December 2026, to be redone)

- "Delete my account", logged in, always available. The account and its logins go at once. Rounds the person takes
  part in keep their name and address as round data, until the round is deleted.
- Each round they organise: **hand it over** to a participant, **let it run without an organiser** until it is
  deleted, or **delete it now** with everything in it (open, see the questions below).
- Participants are told by message (email, or SMS where allowed), with an optional personal message from the
  organiser: at most ~300 characters, no links (safety check: open, see below).
- Decided: the old link of a deleted round shows a short note ("this round was ended by the organiser"), without
  any personal data.

## How long things are kept (proposal, 8 December 2026)

- **End date, optional:** the organiser may set the date by which all giving should be done, at most 13 months
  ahead, and change it later. The round is deleted 13 months after it (decided for now,
  25 December 2026; was one month, see "Keeping rounds for a follow-up"). Without a date, 13 months after the
  draw, as today. No date is assumed: the app isn't only for Christmas.
- **Avoiding repeats:** at the draw, each pair "giver → receiver" is stored as one keyed hash of both addresses
  (HMAC with a secret kept outside the database, `PAIR_SECRET`; a plain hash isn't enough, as phone numbers
  are few enough to try them all). With accounts, one hash for every combination of the two people's addresses
  (email and phone), so a change of address between years doesn't matter.
- One fingerprint per pair, never one per person: a row can't show that the same person was in several rounds.
- A draw checks every combination of both people's addresses as they are then. A new address is covered as long as
  one address is shared with the earlier draw; someone who swapped every address isn't recognised.
- Later draws avoid those pairs where possible. If the group is too small, it draws anyway.
- **With consent of at least one of the two** (decided 8 December 2026): each participant agrees, opt-in, when
  joining or in their account ("remember whom I gave to, so I don't get the same person again"; wording to be
  agreed). A pair is stored if the giver or the receiver agreed, with a note of which side agreed. For the other
  side the basis is legitimate interest: the privacy page says so, and they may object.
- Withdrawing: their address is tested against all known addresses; pairs only they agreed to are deleted, pairs
  the other side agreed to stay. Any left over can't be linked to anyone.
- A fingerprint is personal data only while both people's addresses are known to us (decided view, 8 December 2026).
- Only the same direction is avoided: Anna → Bert again, not Bert → Anna (decided 8 December 2026).
- **How far back** is set per round by the organiser: default 1 year, at most `min(N − 3, max(3, ⌊N / 2⌋), 5)`
  years for N people (agreed 3 and 8 December 2026), so everyone keeps at least 2 options before other rules.
  3 people: off; 4: 1; 5: 2; 6–7: 3; 8–9: 4; 10 or more: 5.
- Fingerprints are kept 5 years after their draw, then deleted.

## Reminders about the draw (decided 25 December 2026, built 28 December 2026)

- Participants are reminded of the draw before the end date, because people forget there was one.
- Defaults: 3 months, 3 weeks and 3 days before. One that would fall before the draw is skipped.
- Each participant can switch off any one of them or all, and set their own (up to 5, 1–365 days before).
- The organiser can switch them off for the whole round ("Remind everyone", on by default).
- Needs the optional end date. By email, or SMS where the round allows it. Never names who you give to.
- Sent once a day at 07:00 UTC (`api/reminders.js`). One that couldn't go out is sent up to 2 days later.
- They count against the email limits like invitations, so the share kept for draw results isn't used.
- A new round started from a drawn one keeps each person's choice, not the end date.

## Keeping rounds for a follow-up (to review)

For now the whole round is kept 13 months. To weigh:

- **A. Everything, 13 months** (current): simplest; keeps who gave to whom and all contacts.
- **B. A small record** (suggested): after one month, delete everything except the round's name, the organiser,
  participants' names and contacts, for 13 months. Repeats are still avoided by the fingerprints.
- **C. Organiser only:** keep the round's name and the organiser's contact; people join again by link.
- **D. Nothing on the server:** the organiser gets the list to keep (file or link) and can start again from it.
- With B, participants could also remove themselves from the record.
- **Decided 25 December 2026:** A first (what happens today), then B: B is A plus trimming the round after a
  month and pages for a trimmed round. Contact details are what people are likely to mind most. Later, rework
  privacy, automatic deletion and the like so that people have full control.

## Starting a round again (live since 25 December 2026)

- "Start again with the same people" on the organiser page of a drawn round.
- One screen: the name (filled in), everyone ticked; untick to leave someone out. Then create and send.
- Copied: names, email or phone, language, invite mode. Not copied: results, join links, message history.
- Not offered: people who declined or said "This isn't me".
- SMS in the new round stays on only if an app admin is the one starting it.
- Everyone gets an invitation and takes part only by accepting. The organiser, if taking part, is in at once.
- Without SMS, people with only a phone number can't be invited; the screen says who.
- The old round stays as it is.

| | English | Deutsch |
|---|---|---|
| Button | Start again with the same people | Mit denselben Leuten neu starten |
| Title | New round with the same people | Neue Runde mit denselben Leuten |
| Field | Round name | Name der Runde |
| Note | Everyone ticked gets an invitation and takes part only if they accept. Your earlier round stays as it is. | Alle Ausgewählten bekommen eine Einladung und sind nur dabei, wenn sie annehmen. Die bisherige Runde bleibt, wie sie ist. |
| Confirm | Create round and send {n} invitations | Runde erstellen und {n} Einladungen senden |
| No SMS | {name} can't be invited: this round can't send SMS. | {name} kann nicht eingeladen werden: Diese Runde kann keine SMS senden. |
| Invitation | {organiser} invites you to "{round}" again. Accept: {link} | {organiser} lädt dich wieder zur Wichtelrunde „{round}“ ein. Einladung annehmen: {link} |

**Exclusions** (with B): the draw code can handle them, but there's no way to enter or store them yet. Once there
is, "start again" copies them too.

## Going live

- At the first start, every organiser address and every address with a login becomes a user. Rounds are linked
  to their organiser's user and logins to their user. Nobody is logged out.
- The conversion (`linkUsers()` in `src/db.js`) runs at every start, but finds nothing once it has run: new rounds
  and logins always get a user. TODO: remove it, once the push has run live and the live round shows up in "My rounds".
  Check `unifyPhones()` and `keepOldJoinLinks()` at the same time, they are one-off conversions too.
- Netlify: set `ADMINS` to your email, then log in by email and add your phone (or log in by phone and add your email).

## Order of work (each its own commit)
1. `users` table, sessions point to users, rounds owned by users, login creates or finds the user.
2. Adding an address, with merging.
3. `ADMINS` by email, admin needs both addresses; release check and warnings follow.
4. Cleanup setting, cleanup and "Delete my account".
5. Then step 4 of the no-SMS plan: the pages, including "Add email / Add phone" and the admin view.

## Decisions
- Accounts are optional for participants (decided 16 December 2026, not built yet: today joining by link with a
  code, or logging in with a code, makes an account).
- A new app admin needs an account with a verified mobile number first (decided 16 December 2026).
- Admins come only from `ADMINS` for now.
  - TODO: manage admins in the admin view later.
- Rounds belong to the organiser's user (decided 8 December 2026).
- Cleanup is a per-user setting, on by default at 28 days (decided 8 December 2026).
  - Not per address: too much. Instead, people can remove a single address (decided 8 December 2026).

## Status
- Step 1 done: users table, logins and rounds point to users, conversion at start. `my-draws` also returns
  `email` and `userPhone`. (Admin checks moved to `ADMINS` in step 3.)
- Step 2 done: `POST /api/account/address/code` and `/verify` ({email|phone, code}). Refusals by code:
  `has_email`, `has_phone`, `merge_conflict`, `sms_off`. A merge keeps the account if either one was kept,
  otherwise the longer time. Changing an address you already have is not possible yet.
- Removing an address: `POST /api/account/address/remove` ({email|phone}). Refusals: `last_address`, `not_yours`.
  An organiser's phone on their account now also counts for SMS logins in their own SMS rounds.
- Step 3 done: `ADMINS` (emails) replaces `ADMIN_PHONES`. Admin = email in `ADMINS` and a phone on the account.
  An admin by email without a phone may add it by SMS; `my-draws` returns `adminNeedsPhone`. The release check texts
  the first listed admin's phone; low-email warnings go to the `ADMINS` emails unless `ALERT_EMAIL` is set.
- Before the push, on Netlify: set `ADMINS`. Remove `ADMIN_PHONES` once there is no going back. After it: log in by phone and add your email
  (or the other way round), or the release check has no phone to text.
- Step 4 done (part): `POST /api/account/settings` ({deleteAfterDays: 7–730 or null}); `my-draws` returns
  `deleteAfterDays`. The daily cleanup (`deleteUnusedAccounts` in `src/cleanup.js`) deletes accounts past their
  time since the last login (or since they were made) that organise no round and whose addresses are in no round
  (any status). Admins are kept. `POST /api/account/delete` ({confirm: true}) deletes the account and its logins;
  refused with `owns_rounds` (and the rounds) while the person organises one.
- Step 5 done: the pages, including adding an address and the usage numbers for app admins.
- Still to build, each needs wording first: handing a round over or deleting it (with the message to participants
  and the note at the old link), the warning email before an account is deleted, the optional end date, and the
  pair fingerprints with consent.
