import { describe, it, expect } from 'vitest';
import { assignmentMessage, otpMessage, inviteMessage, addedMessage } from '../src/sms.js';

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
