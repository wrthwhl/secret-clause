// Sends email through Resend (https://resend.com/docs/api-reference/emails/send-email).
// Needs RESEND_API_KEY and EMAIL_FROM, e.g. "Secret Clause <hallo@secret-clause.cloud>".

export class EmailError extends Error {
  constructor(message, status) {
    super(message);
    this.code = status; // like Twilio errors, so the admin page's history shows a number
  }
}

export async function sendEmail(to, { subject, text }, env = process.env) {
  if (!env.RESEND_API_KEY || !env.EMAIL_FROM) throw new EmailError('Email is not set up (RESEND_API_KEY, EMAIL_FROM).');
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: env.EMAIL_FROM, to: [to], subject, text }),
    signal: AbortSignal.timeout(10_000),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new EmailError(body.message || `Resend answered ${res.status}`, res.status);
  return { id: body.id };
}
