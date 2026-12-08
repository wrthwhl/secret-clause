import { describe, it, expect, vi, afterEach } from 'vitest';
import { sendEmail, EmailError } from '../src/email.js';

const env = { RESEND_API_KEY: 're_test', EMAIL_FROM: 'Secret Clause <hallo@secret-clause.cloud>' };
const answer = (status, body) => vi.fn().mockResolvedValue({ ok: status < 300, status, json: async () => body });

afterEach(() => vi.unstubAllGlobals());

describe('sendEmail', () => {
  it('sends one plain-text email through Resend', async () => {
    const fetch = answer(200, { id: 'abc' });
    vi.stubGlobal('fetch', fetch);
    expect(await sendEmail('anna@example.ch', { subject: 'S', text: 'T' }, env)).toEqual({ id: 'abc' });
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe('https://api.resend.com/emails');
    expect(init.headers.Authorization).toBe('Bearer re_test');
    expect(JSON.parse(init.body)).toEqual({ from: env.EMAIL_FROM, to: ['anna@example.ch'], subject: 'S', text: 'T' });
  });

  it('fails with Resend\'s reason and status', async () => {
    vi.stubGlobal('fetch', answer(422, { message: 'Invalid `to` field.' }));
    const err = await sendEmail('x@y.ch', { subject: 'S', text: 'T' }, env).catch(e => e);
    expect(err).toBeInstanceOf(EmailError);
    expect(err.message).toBe('Invalid `to` field.');
    expect(err.code).toBe(422);
  });

  it('refuses to send without a key or sender', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    await expect(sendEmail('x@y.ch', { subject: 'S', text: 'T' }, {})).rejects.toThrow(EmailError);
    expect(fetch).not.toHaveBeenCalled();
  });
});
