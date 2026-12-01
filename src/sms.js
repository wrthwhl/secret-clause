import twilio from 'twilio';

function getClient() {
  return twilio(
    process.env.TWILIO_ACCOUNT_SID,
    process.env.TWILIO_AUTH_TOKEN
  );
}

export async function sendSms(to, body) {
  return getClient().messages.create({
    from: process.env.TWILIO_PHONE_NUMBER,
    to,
    body,
  });
}

export function assignmentMessage(receiverName, viewUrl) {
  return `🎅 Secret Clause: Du schenkst ${receiverName}! Sieh deine Zuteilung jederzeit: ${viewUrl}`;
}

export function otpMessage(code) {
  return `Dein Secret-Clause-Code lautet ${code}. Er läuft in 10 Minuten ab.`;
}

export function inviteMessage(ownerName, drawName, acceptUrl) {
  return `🎄 ${ownerName} hat dich zur Verlosung „${drawName}" eingeladen. Einladung annehmen: ${acceptUrl}`;
}

export function addedMessage(ownerName, drawName) {
  return `🎄 ${ownerName} hat dich zur Verlosung „${drawName}" hinzugefügt. Du erhältst deine Zuteilung per SMS nach der Auslosung.`;
}
