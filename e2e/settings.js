import { tmpdir } from 'os';

export const PORT = 3217;
export const DIR = `${tmpdir()}/secret-clause-e2e`;
export const INBOX = `${DIR}/sms.jsonl`;
