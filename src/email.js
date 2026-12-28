// Sends email through Resend (https://resend.com/docs/api-reference/emails/send-email).
// Needs RESEND_API_KEY and EMAIL_FROM, e.g. "Secret Clause <hallo@secret-clause.wrthwhl.cloud>".

export class EmailError extends Error {
  constructor(message, status) {
    super(message);
    this.code = status; // like Twilio errors, so the admin page's history shows a number
  }
}

// Resend takes only so many requests a second, and a draw sends all its emails at once. A refusal for coming too
// fast is tried again after the wait Resend asks for, plus a random part so the refused ones don't come back together.
// A used-up daily or monthly quota is a 429 too, but waiting doesn't help there.
const RETRIES = 5;
const MAX_WAIT_S = 5;

export async function sendEmail(to, { subject, text }, env = process.env) {
  if (!env.RESEND_API_KEY || !env.EMAIL_FROM) throw new EmailError('Email is not set up (RESEND_API_KEY, EMAIL_FROM).');
  for (let attempt = 0; ; attempt++) {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: env.EMAIL_FROM, to: [to], subject, text }),
      signal: AbortSignal.timeout(10_000),
    });
    const body = await res.json().catch(() => ({}));
    if (res.ok) return { id: body.id };
    const wait = Number(res.headers?.get('retry-after') ?? 1);
    if (res.status !== 429 || body.name !== 'rate_limit_exceeded' || attempt === RETRIES || !(wait <= MAX_WAIT_S)) {
      throw new EmailError(body.message || `Resend answered ${res.status}`, res.status);
    }
    await new Promise(done => setTimeout(done, (wait + Math.random()) * 1000));
  }
}

// The emails, in the language the person used on the site (de or en; anything else gets German, as the SMS do).
// The receiver's name is never in an email: subjects and previews show on lock screens, and the round page reveals it.
const TEXTS = {
  de: {
    otp: (code) => ({
      subject: `Dein Secret-Clause-Code: ${code}`,
      text: `Dein Code: ${code}\nEr gilt 10 Minuten.\n\nHast du keinen Code verlangt? Dann kannst du diese E-Mail einfach ignorieren.`,
    }),
    invite: (owner, round, link, again) => ({
      subject: `${owner} lädt dich zum Wichteln ein`,
      text: (again ? `${owner} lädt dich wieder zur Wichtelrunde „${round}" ein.\n\n` : `${owner} hat dich zur Wichtelrunde „${round}" eingeladen.\n\n`)
        + `Einladung annehmen:\n${link}\n\n`
        + `Kennst du ${owner} nicht? Öffne den Link und tippe auf „Das bin ich nicht". Dann bekommst du keine Nachrichten mehr zu dieser Runde.`,
    }),
    assignment: (round, link) => ({
      subject: 'Die Auslosung ist gemacht',
      text: `Die Auslosung für die Wichtelrunde „${round}" ist gemacht. Wen du beschenkst, siehst du hier:\n${link}\n\nPsst, nicht verraten.`,
    }),
    reminder: (owner, round, date, link) => ({
      subject: `Erinnerung: dein Geschenk für „${round}“`,
      text: `Die Wichtelrunde „${round}“ von ${owner} ist auf Secret Clause ausgelost. Die Runde endet am ${date}.\n\n`
        + `Wen du beschenkst, siehst du hier, und dort änderst du auch deine Erinnerungen:\n${link}`,
    }),
  },
  en: {
    otp: (code) => ({
      subject: `Your Secret Clause code: ${code}`,
      text: `Your code: ${code}\nIt's valid for 10 minutes.\n\nDidn't ask for a code? Then you can simply ignore this email.`,
    }),
    invite: (owner, round, link, again) => ({
      subject: `${owner} invites you to a Secret Santa`,
      text: (again ? `${owner} invites you to "${round}" again.\n\n` : `${owner} has invited you to the Secret Santa round "${round}".\n\n`)
        + `Accept the invitation:\n${link}\n\n`
        + `Don't know ${owner}? Open the link and tap "This isn't me". You won't get any more messages about this round.`,
    }),
    assignment: (round, link) => ({
      subject: 'The draw is done',
      text: `The draw for the Secret Santa round "${round}" is done. See who you're giving a present to here:\n${link}\n\nShh, don't tell.`,
    }),
    reminder: (owner, round, date, link) => ({
      subject: `Reminder: your gift for "${round}"`,
      text: `${owner}'s Secret Santa round "${round}" has been drawn on Secret Clause. The round ends on ${date}.\n\n`
        + `See who you're giving to, and change your reminders, here:\n${link}`,
    }),
  },
};

// '2026-12-24' as '24. Dezember 2026' or '24 December 2026'.
const longDate = (date, lang) => new Date(`${date}T00:00:00Z`)
  .toLocaleDateString(lang === 'en' ? 'en-GB' : 'de-CH', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

const texts = (lang) => TEXTS[lang] ?? TEXTS.de;
export const otpEmail = (code, lang) => texts(lang).otp(code);
export const inviteEmail = (ownerName, drawName, acceptUrl, lang, again = false) => texts(lang).invite(ownerName, drawName, acceptUrl, again);
export const assignmentEmail = (drawName, viewUrl, lang) => texts(lang).assignment(drawName, viewUrl);
export const reminderEmail = (ownerName, drawName, endDate, viewUrl, lang) =>
  texts(lang).reminder(ownerName, drawName, longDate(endDate, lang), viewUrl);

// The warning to the app's admins when emails run low. English only: it goes to the people running the app.
export function warningEmail({ period, used, max, reservePercent }) {
  const when = period === 'day' ? 'in the last 24 hours' : 'this month';
  return {
    subject: `Secret Clause: ${used} of ${max} emails used ${when}`,
    text: `Secret Clause has sent ${used} of its ${max} emails ${when}.\n\n`
      + `At ${100 - reservePercent}%, login codes and invitations stop until there is room again. `
      + `The last ${reservePercent}% are kept for draw results.\n\n`
      + `To allow more, raise ${period === 'day' ? 'EMAIL_DAILY_LIMIT' : 'EMAIL_MONTHLY_LIMIT'} in Netlify, and the Resend plan with it.`,
  };
}
