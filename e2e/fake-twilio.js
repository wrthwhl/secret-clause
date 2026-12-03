import { appendFileSync } from 'fs';

const sent = [];

// The status is "queued" the first time it is asked for, then "delivered".
const messages = (sid) => ({
  fetch: async () => {
    const message = sent.find(m => m.sid === sid);
    return { to: message.to, status: message.asked++ ? 'delivered' : 'queued', errorCode: null };
  },
});
messages.create = async ({ to, body }) => {
  const sid = `SM${String(sent.length).padStart(32, '0')}`;
  sent.push({ sid, to, asked: 0 });
  appendFileSync(process.env.SMS_INBOX, `${JSON.stringify({ to, body })}\n`);
  return { sid };
};

export default () => ({ messages });
