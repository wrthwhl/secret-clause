import { tmpdir } from 'os';

export const PORT = 3217;
export const RELEASE_SECRET = 'only-for-the-browser-tests-0123456789';
export const DIR = `${tmpdir()}/secret-clause-e2e`;
export const INBOX = `${DIR}/sms.jsonl`;
