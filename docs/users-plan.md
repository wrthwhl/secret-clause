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

## Deleting an account (proposal, 8 December 2026)

- "Delete my account", logged in, always available. The account and its logins go at once. Rounds the person takes
  part in keep their name and address as round data, until the round is deleted.
- Rounds they organise stay without an organiser; the organiser's address is cleared from them. One screen asks once
  for all of them:
  - tell the participants by message (email, or SMS where allowed), or only by a note on the round page;
  - an optional personal message: at most ~300 characters, no links, checked by a content safety tool, sent once,
    only to that round's people, counted towards the limits.
- Rounds not drawn yet: joining and drawing stop.
- Each round has an **end date** (see below), so an orphaned round simply ends with it.
- TODO: hand a round over to a participant, who becomes its organiser (decided: yes, later).

## Round end date (proposal, 8 December 2026)

- The organiser sets an end date for the round (e.g. the day presents are given), at most 13 months ahead.
  The organiser can change it later, within the same limit.
- A round is deleted one month after its end date, with everything in it. Replaces "13 months after the draw".
- Replaces the parked idea "organiser chooses when their round is deleted".
- Needs: the field on the create and admin pages, a date for existing rounds, and the privacy page updated.

## Series (proposal, 8 December 2026)

- When making a round, the organiser chooses: one-off, or part of a series (e.g. the family's Christmas each year).
- The round itself is still deleted a month after its end date. What a series keeps is only who gave to whom,
  as keyed hashes of the addresses (HMAC with a secret in Netlify, `SERIES_SECRET`). A plain hash isn't enough:
  phone numbers are few enough to try them all.
- The next round of the series avoids last year's pairs where possible. If the group is too small for that,
  it draws anyway (decide: tell the organiser?).
- A series with no new round for 13 months after its last end date is deleted.
- Someone who changed their address between years isn't recognised; with accounts, both addresses could be hashed.
- The privacy page must mention the hashed pairs.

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
- Admins come only from `ADMINS` for now.
  - TODO: manage admins in the admin view later.
- Rounds belong to the organiser's user (decided 8 December 2026).
- Cleanup is a per-user setting, on by default at 28 days (decided 8 December 2026).
  - Not per address: too much. Instead, people can remove a single address (decided 8 December 2026).

## Status
- Step 1 done: users table, logins and rounds point to users, conversion at start. `my-draws` also returns
  `email` and `userPhone`. Admin checks still use `ADMIN_PHONES`, on any address of the user (until step 3).
- Step 2 done: `POST /api/account/address/code` and `/verify` ({email|phone, code}). Refusals by code:
  `has_email`, `has_phone`, `merge_conflict`, `sms_off`. A merge keeps the account if either one was kept,
  otherwise the longer time. Changing an address you already have is not possible yet.
- Removing an address: `POST /api/account/address/remove` ({email|phone}). Refusals: `last_address`, `not_yours`.
  An organiser's phone on their account now also counts for SMS logins in their own SMS rounds.
