import { describe, it, expect, vi, afterEach } from 'vitest';
import { sendEmail, EmailError } from '../src/email.js';

const env = { RESEND_API_KEY: 're_test', EMAIL_FROM: 'Secret Clause <hallo@secret-clause.wrthwhl.cloud>' };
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

  const tooFast = { ok: false, status: 429, json: async () => ({ name: 'rate_limit_exceeded', message: 'Too many requests.' }), headers: new Headers({ 'retry-after': '1' }) };
  const send = () => sendEmail('x@y.ch', { subject: 'S', text: 'T' }, env).catch(e => e);
  const afterWaiting = async (fetch) => {
    vi.stubGlobal('fetch', fetch);
    vi.useFakeTimers();
    const result = send();
    await vi.runAllTimersAsync();
    vi.useRealTimers();
    return result;
  };

  it('tries again when Resend says it came too fast', async () => {
    const fetch = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ id: 'abc' }) })
      .mockResolvedValueOnce(tooFast).mockResolvedValueOnce(tooFast);
    expect(await afterWaiting(fetch)).toEqual({ id: 'abc' });
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('gives up after five more tries', async () => {
    const fetch = vi.fn().mockResolvedValue(tooFast);
    expect((await afterWaiting(fetch)).code).toBe(429);
    expect(fetch).toHaveBeenCalledTimes(6);
  });

  it('does not try again when the quota is used up', async () => {
    const fetch = answer(429, { name: 'daily_quota_exceeded', message: 'Quota.' });
    vi.stubGlobal('fetch', fetch);
    expect((await send()).message).toBe('Quota.');
    expect(fetch).toHaveBeenCalledOnce();
  });

  it('refuses to send without a key or sender', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    await expect(sendEmail('x@y.ch', { subject: 'S', text: 'T' }, {})).rejects.toThrow(EmailError);
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('email texts', async () => {
  const { otpEmail, inviteEmail, assignmentEmail } = await import('../src/email.js');

  it('puts the code in subject and text', () => {
    for (const lang of ['de', 'en']) {
      const { subject, text } = otpEmail('123456', lang);
      expect(subject).toContain('123456');
      expect(text).toContain('123456');
    }
  });

  it('invites to the round with its link, in either language', () => {
    expect(inviteEmail('Marco', 'Familie', 'https://x/r/a#k=t', 'de').text).toContain('zur Wichtelrunde „Familie" eingeladen');
    expect(inviteEmail('Marco', 'Family', 'https://x/r/a#k=t', 'en').text).toContain('the Secret Santa round "Family"');
    expect(inviteEmail('Marco', 'Familie', 'https://x/r/a#k=t', 'de').text).toContain('https://x/r/a#k=t');
  });

  it('falls back to German for other languages', () => {
    expect(otpEmail('1', 'fr').subject).toBe(otpEmail('1', 'de').subject);
    expect(otpEmail('1', undefined).subject).toBe(otpEmail('1', 'de').subject);
  });

  it('never carries the receiver: only round and link go in', () => {
    expect(assignmentEmail.length).toBe(3);
    const { subject, text } = assignmentEmail('Familie', 'https://x/r/a#k=t', 'de');
    expect(subject).not.toContain('Familie');
    expect(text).toContain('https://x/r/a#k=t');
  });
});
