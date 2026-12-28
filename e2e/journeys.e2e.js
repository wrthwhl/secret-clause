import { test, expect, inbox, sms, code, link, newEmail, createRound, createLink, join, draw, receiver } from './helpers.js';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { PORT, RELEASE_SECRET } from './settings.js';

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
    await expect.poll(() => inbox(people[0].phone).filter(b => /code: \d{6}/i.test(b)).length).toBe(2);
    await page.locator('#loginCode').fill(await sms(people[0].phone, /code: (\d{6})/i));
    await page.locator('#loginVerify').click();
    await page.locator('#mainCard a.btn-primary').click();
    await page.getByRole('button', { name: 'Click to reveal' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.reveal-name')).toHaveText(people[0].receiver);
    await page.keyboard.press('Enter'); // puts the card down again
    await expect(page.locator('.reveal-name')).toHaveCount(0);
  });

  await test.step('nobody can join any more', async () => {
    const page = await person();
    await page.goto(url);
    await expect(page.locator('#mainCard')).toContainText('Family');
    await expect(page.locator('#joinBtn')).toHaveCount(0);
  });
});

test('invite-only: people accept through their invitation, and a wrong address says so', async ({ person }) => {
  const organiser = await person();
  await createRound(organiser, { name: 'Office', inviteOnly: true });
  const people = [];
  for (const name of ['Anna', 'Bea', 'Carl', 'Wrong']) {
    const phone = newEmail();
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
  const phone = newEmail();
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
  await expect(organiser.locator('#links .link-stats')).toHaveCount(0);

  const page = await person();
  await page.goto(url);
  await expect(page.locator('#mainCard')).toContainText('no longer valid');
});

test("someone else cannot see a person's result or the organiser's page", async ({ person }) => {
  const organiser = await person();
  await createRound(organiser, { name: 'Private' });
  const adminUrl = organiser.url();
  const url = await createLink(organiser, '');
  const anna = await person();
  await join(anna, url, 'Anna');
  for (const name of ['Bea', 'Carl']) await join(await person(), url, name);
  await draw(organiser);

  // Someone in the round who opens the organiser page goes to the round page instead.
  await anna.goto(adminUrl);
  await expect(anna).toHaveURL(adminUrl.replace('/admin', ''));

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

test('a drawn round starts again with the same people', async ({ person }) => {
  const organiser = await person({ viewport: { width: 390, height: 844 } });
  await createRound(organiser, { name: 'Family' });
  const url = await createLink(organiser, 'Family chat');
  const people = [];
  for (const name of ['Anna', 'Bea', 'Carl']) {
    const page = await person();
    people.push({ name, page, phone: await join(page, url, name) });
  }
  await draw(organiser);
  await organiser.reload();

  await organiser.getByRole('button', { name: 'Start again with the same people' }).click();
  await organiser.locator('#againName').fill('Family, next time');
  await organiser.getByRole('checkbox', { name: /Carl/ }).uncheck();
  if (process.env.AGAIN_SHOT) await organiser.screenshot({ path: process.env.AGAIN_SHOT, fullPage: true });
  await organiser.getByRole('button', { name: 'Create round and send 2 invitations' }).click();

  await expect(organiser.locator('#mainCard')).toContainText('Family, next time');
  await expect(organiser.locator('.person-name')).toHaveText(['Anna', 'Bea']);
  const anna = people[0];
  await anna.page.goto(await link(anna.phone, /invites you to "Family, next time" again[\s\S]*?(http\S+)/));
  await anna.page.getByRole('button', { name: 'Accept invitation' }).click();
  await expect(anna.page.locator('#mainCard')).toContainText("You're in!");
});

test('the organiser sets an end date, and people choose their reminders', async ({ person }) => {
  const organiser = await person({ viewport: { width: 390, height: 844 } });
  await createRound(organiser, { name: 'Family' });
  const url = await createLink(organiser, 'Family chat');
  const people = [];
  for (const name of ['Anna', 'Bea', 'Carl']) {
    const page = await person({ viewport: { width: 390, height: 844 } });
    people.push({ name, page, phone: await join(page, url, name) });
  }
  const shot = async (page, name) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true });
  const date = new Date(Date.now() + 150 * 864e5).toISOString().slice(0, 10);

  await organiser.reload();
  await organiser.locator('#endDate').fill(date);
  await expect(organiser.getByRole('checkbox', { name: 'Remind everyone' })).toBeChecked();
  await shot(organiser, 'organiser');
  await draw(organiser);
  await organiser.reload();
  await expect(organiser.locator('#endDate')).toHaveValue(date);
  await shot(organiser, 'organiser-drawn');

  const { page } = people[0];
  await page.goto(organiser.url().replace(/\/admin$/, ''));
  const card = page.locator('#remindCard');
  await card.getByRole('checkbox', { name: '3 months before' }).uncheck();
  await card.getByRole('spinbutton').fill('10');
  await card.getByRole('button', { name: 'Add a reminder' }).click();
  await expect(card.getByRole('checkbox', { name: '10 days before' })).toBeChecked();
  await page.waitForLoadState('networkidle'); // saved
  await page.reload();
  await expect(card.getByRole('checkbox', { name: '3 months before' })).not.toBeChecked();
  await expect(card.getByRole('checkbox', { name: '10 days before' })).toBeChecked();
  await shot(page, 'participant');
  await page.evaluate(() => localStorage.setItem('sc_lang', 'de'));
  await page.reload();
  await expect(card).toContainText('Erinnere mich');
  await shot(page, 'participant-de');

  await organiser.getByRole('checkbox', { name: 'Remind everyone' }).uncheck();
  await expect(organiser.locator('#endHint')).not.toContainText('remind');
  await page.reload();
  await expect(page.locator('#mainCard')).not.toContainText('Loading');
  await expect(card).toBeHidden();
});
