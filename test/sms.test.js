import { describe, it, expect } from 'vitest';
import twilio from 'twilio';
import { assignmentMessage, otpMessage, inviteMessage, addedMessage, twilioCredentials } from '../src/sms.js';

describe('twilioCredentials', () => {
  const base = { TWILIO_ACCOUNT_SID: 'AC' + '0'.repeat(32), TWILIO_AUTH_TOKEN: 'tok' };

  it('uses the auth token when no API key is set', () => {
    expect(twilioCredentials(base)).toEqual([base.TWILIO_ACCOUNT_SID, 'tok']);
  });

  it('prefers an API key, passing the account SID as an option', () => {
    const creds = twilioCredentials({ ...base, TWILIO_API_KEY_SID: 'SK' + '1'.repeat(32), TWILIO_API_KEY_SECRET: 'secret' });
    expect(creds).toEqual(['SK' + '1'.repeat(32), 'secret', { accountSid: base.TWILIO_ACCOUNT_SID }]);
    // The real client accepts this shape (it throws if an SK key is used without accountSid).
    expect(twilio(...creds).accountSid).toBe(base.TWILIO_ACCOUNT_SID);
  });

  it('falls back to the auth token if the API key is incomplete', () => {
    expect(twilioCredentials({ ...base, TWILIO_API_KEY_SID: 'SK' + '1'.repeat(32) })).toEqual([base.TWILIO_ACCOUNT_SID, 'tok']);
  });
});

describe('message formatters', () => {
  it('assignmentMessage includes receiver name and view URL', () => {
    const msg = assignmentMessage('Anna', 'https://example.com/view/abc');
    expect(msg).toContain('Anna');
    expect(msg).toContain('https://example.com/view/abc');
  });

  it('otpMessage includes the 6-digit code', () => {
    const msg = otpMessage('123456');
    expect(msg).toContain('123456');
  });

  it('inviteMessage includes owner name, draw name, and accept URL', () => {
    const msg = inviteMessage('Marco', 'Family Draw', 'https://example.com/accept/tok');
    expect(msg).toContain('Marco');
    expect(msg).toContain('Family Draw');
    expect(msg).toContain('https://example.com/accept/tok');
  });

  it('German texts call it Wichteln, not a raffle (Verlosung)', () => {
    expect(inviteMessage('Marco', 'Familie', 'https://x/accept/t')).toContain('zum Wichteln „Familie"');
    expect(addedMessage('Marco', 'Familie')).toContain('zur Wichtelrunde „Familie"');
    for (const msg of [inviteMessage('M', 'F', 'u'), addedMessage('M', 'F')]) expect(msg).not.toMatch(/Verlosung/);
  });

  it('addedMessage includes owner name and draw name', () => {
    const msg = addedMessage('Marco', 'Family Draw');
    expect(msg).toContain('Marco');
    expect(msg).toContain('Family Draw');
  });

  it('assignmentMessage does not leak the receiver to the wrong person', () => {
    const msg = assignmentMessage('Anna', 'https://example.com/view/abc');
    // The message is about giving TO Anna — it should not mention any third party
    expect(msg).not.toContain('Bob');
  });
});
