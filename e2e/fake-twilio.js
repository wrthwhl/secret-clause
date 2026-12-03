import { appendFileSync } from 'fs';

export default () => ({
  messages: {
    create: async ({ to, body }) => appendFileSync(process.env.SMS_INBOX, `${JSON.stringify({ to, body })}\n`),
  },
});
