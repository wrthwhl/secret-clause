import twilio from 'twilio';

const client = twilio(
  process.env.TWILIO_ACCOUNT_SID,
  process.env.TWILIO_AUTH_TOKEN
);

export async function sendSms(to, body) {
  return client.messages.create({
    from: process.env.TWILIO_PHONE_NUMBER,
    to,
    body,
  });
}

export function assignmentMessage(receiverName, viewUrl) {
  return `🎁 Secret Clause: you're giving to ${receiverName}! View your assignment any time: ${viewUrl}`;
}

export function otpMessage(code) {
  return `Your Secret Clause code is ${code}. It expires in 10 minutes.`;
}

export function inviteMessage(ownerName, drawName, acceptUrl) {
  return `🎄 ${ownerName} invited you to join their Secret Clause draw "${drawName}". Accept your invitation: ${acceptUrl}`;
}

export function addedMessage(ownerName, drawName) {
  return `🎄 ${ownerName} added you to their Secret Clause draw "${drawName}". You'll receive your assignment by SMS when the draw happens.`;
}
