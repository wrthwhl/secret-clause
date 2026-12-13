// Shared by the browser tests and the README screenshots: people with their own device, and the steps they take.
import { test as base, expect } from '@playwright/test';
import { existsSync, readFileSync } from 'fs';
import { INBOX } from './settings.js';

export const inbox = (phone) => !existsSync(INBOX) ? [] : readFileSync(INBOX, 'utf8').split('\n').filter(Boolean)
  .map(line => JSON.parse(line)).filter(m => m.to === phone).map(m => m.body);

// The newest SMS to this phone that matches.
export async function sms(phone, pattern) {
  let found;
  await expect.poll(() => (found = inbox(phone).map(body => body.match(pattern)).filter(Boolean).at(-1))).toBeTruthy();
  return found[1];
}
export const code = (phone) => sms(phone, /(\d{6})/);
export const link = (phone, pattern = /(http\S+)/) => sms(phone, pattern);

// After a failed test the rest runs in a new worker, so the worker's number keeps these unique.
const worker = () => test.info().workerIndex;
let phones = 0;
export const newPhone = () => `+4179${String(worker() % 10)}${String(++phones).padStart(6, '0')}`;
// New rounds send no SMS: people use email addresses.
export const newEmail = () => `p${worker()}-${++phones}@example.ch`;

// person(): someone with their own device. Each has their own address, as limits count per address.
let devices = 0;
export const test = base.extend({
  person: async ({ browser }, use) => {
    const contexts = [];
    await use(async (options = {}) => {
      const context = await browser.newContext({ ...options, extraHTTPHeaders: { 'x-nf-client-connection-ip': `10.0.${worker()}.${++devices}` } });
      await context.route(url => url.hostname !== 'localhost', route => route.abort()); // no web fonts
      contexts.push(context);
      const page = await context.newPage();
      page.on('pageerror', err => { throw err; });
      page.on('dialog', dialog => dialog.accept());
      return page;
    });
    for (const context of contexts) await context.close();
  },
});

export async function createRound(page, { name, inviteOnly = false, phone = newEmail() }) {
  await page.goto('/');
  await page.locator('#drawName').fill(name);
  await page.locator('#ownerName').fill('Olivia');
  await page.locator('#ownerPhone').fill(phone);
  if (inviteOnly) await page.locator('input[value="strict"]').check({ force: true });
  await page.getByRole('button', { name: 'Create draw' }).click();
  await page.locator('#ownerCode').fill(await code(phone));
  await page.locator('#verifyBtn').click();
  await expect(page.locator('#mainCard')).toContainText(name);
  return phone;
}

export async function createLink(page, name) {
  const before = await page.locator('#inviteUrl').count() ? await page.locator('#inviteUrl').innerText() : '';
  // Named links are made under "Manage links".
  const links = page.locator('#links');
  if (!(await links.getAttribute('open') !== null)) await links.locator('summary').click();
  await page.locator('#linkName').fill(name);
  await links.getByRole('button', { name: 'Create invite link' }).click();
  await expect(page.locator('#inviteUrl')).not.toHaveText(before || ' ');
  return page.locator('#inviteUrl').innerText();
}

export async function join(page, url, name, phone = newEmail()) {
  await page.goto(url);
  await page.locator('#name').fill(name);
  await page.locator('#phone').fill(phone);
  await page.getByRole('button', { name: 'Send code' }).click();
  await page.locator('#joinCode').fill(await code(phone));
  await page.getByRole('button', { name: 'Confirm and join' }).click();
  await expect(page.locator('#joinBtn')).toHaveCount(0);
  return phone;
}

export async function draw(page) {
  await page.reload();
  await page.getByRole('button', { name: 'Draw & notify everyone' }).click();
  await expect(page.locator('#drawBtn')).toHaveCount(0);
}

// Opens the link from the assignment message (in German or English) and returns the name shown.
export async function receiver(page, phone) {
  await page.goto(await link(phone, /(?:Wen du beschenkst|who you're giving)[\s\S]*?(http\S+)/));
  await expect(page.locator('.reveal-tap')).toBeVisible();
  await expect(page.locator('.reveal-name')).toHaveCount(0); // not before the tap
  await expect(page.locator('.reveal-stage.ready')).toBeVisible(); // Santa has loaded
  await page.getByRole('button', { name: 'Click to reveal' }).click();
  return page.locator('.reveal-name').innerText();
}

export { expect };
