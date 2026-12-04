import { test as base, expect } from '@playwright/test';
import { existsSync, readFileSync } from 'fs';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { INBOX, PORT, RELEASE_SECRET } from './settings.js';

const inbox = (phone) => !existsSync(INBOX) ? [] : readFileSync(INBOX, 'utf8').split('\n').filter(Boolean)
  .map(line => JSON.parse(line)).filter(m => m.to === phone).map(m => m.body);

// The newest SMS to this phone that matches.
async function sms(phone, pattern) {
  let found;
  await expect.poll(() => (found = inbox(phone).map(body => body.match(pattern)).filter(Boolean).at(-1))).toBeTruthy();
  return found[1];
}
const code = (phone) => sms(phone, /(\d{6})/);
const link = (phone, pattern = /(http\S+)/) => sms(phone, pattern);

// After a failed test the rest runs in a new worker, so the worker's number keeps these unique.
const worker = () => test.info().workerIndex;
let phones = 0;
const newPhone = () => `+4179${String(worker() % 10)}${String(++phones).padStart(6, '0')}`;

// person(): someone with their own device. Each has their own address, as limits count per address.
let devices = 0;
const test = base.extend({
  person: async ({ browser }, use) => {
    const contexts = [];
    await use(async () => {
      const context = await browser.newContext({ extraHTTPHeaders: { 'x-nf-client-connection-ip': `10.0.${worker()}.${++devices}` } });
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

async function createRound(page, { name, inviteOnly = false, phone = newPhone() }) {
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

async function createLink(page, name) {
  const before = await page.locator('#inviteUrl').count() ? await page.locator('#inviteUrl').innerText() : '';
  await page.locator('#linkName').fill(name);
  await page.getByRole('button', { name: 'Create invite link' }).click();
  await expect(page.locator('#inviteUrl')).not.toHaveText(before || ' ');
  return page.locator('#inviteUrl').innerText();
}

async function join(page, url, name, phone = newPhone()) {
  await page.goto(url);
  await page.locator('#name').fill(name);
  await page.locator('#phone').fill(phone);
  await page.getByRole('button', { name: 'Send code' }).click();
  await page.locator('#joinCode').fill(await code(phone));
  await page.getByRole('button', { name: 'Confirm and join' }).click();
  await expect(page.locator('#joinBtn')).toHaveCount(0);
  return phone;
}

async function draw(page) {
  await page.reload();
  await page.getByRole('button', { name: 'Draw & send SMS' }).click();
  await expect(page.locator('#drawBtn')).toHaveCount(0);
}

// Opens the link from the assignment SMS and returns the name shown.
async function receiver(page, phone) {
  await page.goto(await link(phone, /Du beschenkst.*?(http\S+)/));
  await expect(page.locator('.reveal-tap')).toBeVisible();
  await expect(page.locator('.reveal-name')).toHaveCount(0); // not before the tap
  await page.getByRole('button', { name: 'Click to reveal' }).click();
  return page.locator('.reveal-name').innerText();
}

test('join by link: four people join, names are drawn, everyone sees theirs', async ({ person }) => {
  const organiser = await person();
  await createRound(organiser, { name: 'Family' });
  const url = await createLink(organiser, 'Family chat');

  const people = [];
  for (const name of ['Anna', 'Bea', 'Carl', 'Dora']) {
    const page = await person();
    people.push({ name, page, phone: await join(page, url, name) });
  }
  await draw(organiser);

  const given = [];
  for (const p of people) {
    p.receiver = await receiver(p.page, p.phone);
    expect(p.receiver).not.toBe(p.name);
    given.push(p.receiver);
  }
  expect(given.sort()).toEqual(people.map(p => p.name));

  await test.step('the result can be looked up later, on a new device', async () => {
    const page = await person();
    await page.goto('/draws');
    await page.locator('#loginPhone').fill(people[0].phone);
    await page.locator('#loginSend').click();
    await expect.poll(() => inbox(people[0].phone).filter(b => /Code: \d{6}/.test(b)).length).toBe(2);
    await page.locator('#loginCode').fill(await sms(people[0].phone, /Code: (\d{6})/));
    await page.locator('#loginVerify').click();
    await page.locator('#mainCard a.btn-primary').click();
    await page.getByRole('button', { name: 'Click to reveal' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.reveal-name')).toHaveText(people[0].receiver);
    await page.keyboard.press('Enter'); // closes the coat again
    await expect(page.locator('.reveal-name')).toHaveCount(0);
  });

  await test.step('nobody can join any more', async () => {
    const page = await person();
    await page.goto(url);
    await expect(page.locator('#mainCard')).toContainText('Family');
    await expect(page.locator('#joinBtn')).toHaveCount(0);
  });
});

test('invite-only: people accept through their SMS, and a wrong number says so', async ({ person }) => {
  const organiser = await person();
  await createRound(organiser, { name: 'Office', inviteOnly: true });
  const people = [];
  for (const name of ['Anna', 'Bea', 'Carl', 'Wrong']) {
    const phone = newPhone();
    await organiser.locator('#addName').fill(name);
    await organiser.locator('#addPhone').fill(phone);
    await organiser.getByRole('button', { name: 'Invite' }).click();
    await expect(organiser.locator('.person-name', { hasText: name })).toBeVisible();
    people.push({ name, phone, page: await person() });
  }
  for (const p of people) {
    await p.page.goto(await link(p.phone));
    const wrong = p.name === 'Wrong';
    await p.page.getByRole('button', { name: wrong ? "This isn't me" : 'Accept invitation' }).click();
    await expect(p.page.locator('#mainCard')).toContainText(wrong ? 'Thanks for letting us know' : "You're in!");
  }
  await draw(organiser);
  const given = [];
  for (const p of people.slice(0, 3)) {
    const name = await receiver(p.page, p.phone);
    expect(name).not.toBe(p.name);
    given.push(name);
  }
  expect(given.sort()).toEqual(['Anna', 'Bea', 'Carl']);
  expect(inbox(people[3].phone)).toHaveLength(1); // only the invitation
});

test('a wrong code does not let anyone in', async ({ person }) => {
  const organiser = await person();
  await createRound(organiser, { name: 'Wrong code' });
  const url = await createLink(organiser, '');
  const page = await person();
  const phone = newPhone();
  await page.goto(url);
  await page.locator('#name').fill('Anna');
  await page.locator('#phone').fill(phone);
  await page.getByRole('button', { name: 'Send code' }).click();
  const right = await code(phone);
  await page.locator('#joinCode').fill(right === '111111' ? '222222' : '111111');
  await page.getByRole('button', { name: 'Confirm and join' }).click();
  await expect(page.locator('#msg')).toHaveClass(/msg-error/);
  await organiser.reload();
  await expect(organiser.locator('#mainCard')).toContainText('0 confirmed');
});

test('a link is shown once, and removing someone offers to stop it', async ({ person }) => {
  const organiser = await person();
  await createRound(organiser, { name: 'Leak' });
  const url = await createLink(organiser, 'Leaked');
  await join(await person(), url, 'Stranger');
  await organiser.reload();
  await expect(organiser.locator('#inviteUrl')).toHaveCount(0);

  await organiser.locator('#links summary').click();
  await expect(organiser.locator('.link-stats li')).toHaveText(['1 visit', '1 received codes', '1 joined']);

  await organiser.getByRole('button', { name: 'Remove Stranger' }).click();
  await organiser.getByRole('button', { name: 'Keep link' }).click();
  await join(await person(), url, 'Second');

  await organiser.reload();
  await organiser.getByRole('button', { name: 'Remove Second' }).click();
  await organiser.getByRole('button', { name: 'Stop link' }).click();
  await expect(organiser.locator('#links')).toHaveCount(0);

  const page = await person();
  await page.goto(url);
  await expect(page.locator('#mainCard')).toContainText('no longer valid');
});

test("someone else cannot see a person's result or the organiser's page", async ({ person }) => {
  const organiser = await person();
  await createRound(organiser, { name: 'Private' });
  const adminUrl = organiser.url();
  const url = await createLink(organiser, '');
  for (const name of ['Anna', 'Bea', 'Carl']) await join(await person(), url, name);
  await draw(organiser);

  const stranger = await person();
  await stranger.goto(adminUrl);
  await expect(stranger.locator('#loginPhone')).toBeVisible();
  await stranger.goto(adminUrl.replace('/admin', ''));
  await expect(stranger.locator('#loginPhone')).toBeVisible();
  await expect(stranger.locator('.reveal-name')).toHaveCount(0);
});

test('the release check sends one SMS to the app admin and waits until it arrived', async () => {
  const run = (secret) => promisify(execFile)('node', ['scripts/check-sms.js', `http://localhost:${PORT}`], {
    env: { PATH: process.env.PATH, RELEASE_CHECK_SECRET: secret, DOTENV_CONFIG_PATH: '/dev/null' },
  });
  expect((await run(RELEASE_SECRET)).stdout).toContain('The SMS arrived.');
  expect(inbox('+41790000000')).toEqual(['Secret Clause: Test-SMS nach einem Release. Alles funktioniert.']);
  await expect(run('wrong-secret-wrong-secret-wrong-secret')).rejects.toMatchObject({ code: 1 });
  expect(inbox('+41790000000')).toHaveLength(1);
});

test('the organiser page offers the pictures to download in its language', async ({ person }) => {
  const organiser = await person();
  await createRound(organiser, { name: 'Pictures' });
  await organiser.locator('.cards summary').click();
  await expect(organiser.locator('.card-grid a').first()).toHaveAttribute('href', '/og/en/1.jpg');
  await organiser.getByText('DE', { exact: true }).click();
  await organiser.locator('.cards summary').click();
  const [download] = await Promise.all([organiser.waitForEvent('download'), organiser.locator('.card-grid a').nth(1).click()]);
  expect(download.suggestedFilename()).toBe('secret-clause-2.jpg');
});
