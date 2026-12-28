import twilio from 'twilio';

// Prefer a scoped API key (revocable without touching the account's master auth token).
export function twilioCredentials(env = process.env) {
  const { TWILIO_ACCOUNT_SID, TWILIO_API_KEY_SID, TWILIO_API_KEY_SECRET, TWILIO_AUTH_TOKEN } = env;
  if (TWILIO_API_KEY_SID && TWILIO_API_KEY_SECRET) {
    return [TWILIO_API_KEY_SID, TWILIO_API_KEY_SECRET, { accountSid: TWILIO_ACCOUNT_SID }];
  }
  return [TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN];
}

function getClient() {
  return twilio(...twilioCredentials());
}

export async function sendSms(to, body) {
  return getClient().messages.create({
    from: process.env.TWILIO_PHONE_NUMBER,
    to,
    body,
  });
}

// What became of a message: { status, errorCode, to }
export async function deliveryStatus(sid) {
  const { status, errorCode, to } = await getClient().messages(sid).fetch();
  return { status, errorCode, to };
}

export const RELEASE_CHECK_MESSAGE = 'Secret Clause: Test-SMS nach einem Release. Alles funktioniert.';

// No name here: lock screens show texts, and the round page reveals it.
export function assignmentMessage(drawName, viewUrl) {
  return `🎅 Secret Clause: Die Auslosung für die Wichtelrunde „${drawName}" ist gemacht. Wen du beschenkst, siehst du hier: ${viewUrl}`;
}

export function reminderMessage(drawName, endDate, viewUrl) {
  const date = new Date(`${endDate}T00:00:00Z`)
    .toLocaleDateString('de-CH', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  return `Secret Clause: Erinnerung an die Wichtelrunde „${drawName}“. Ende der Runde: ${date}. Wen du beschenkst: ${viewUrl}`;
}

export function otpMessage(code) {
  return `Dein Secret-Clause-Code: ${code}. Er gilt 10 Minuten.`;
}

// again: invited to a new round with the people of an earlier one.
export function inviteMessage(ownerName, drawName, acceptUrl, again = false) {
  if (again) return `${ownerName} lädt dich wieder zur Wichtelrunde „${drawName}" ein. Einladung annehmen: ${acceptUrl}`;
  return `🎄 ${ownerName} hat dich zur Wichtelrunde „${drawName}" eingeladen. Einladung annehmen: ${acceptUrl}`;
}

export function addedMessage(ownerName, drawName) {
  return `🎄 ${ownerName} hat dich zur Wichtelrunde „${drawName}" hinzugefügt. Nach der Auslosung erfährst du per SMS, wen du beschenkst.`;
}
