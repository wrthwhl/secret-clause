// Takes the screenshots in docs/screenshots for the README: npm run screenshots
// Skipped in the normal browser tests. Uses the same empty database and fake SMS as they do.
import { test, expect, createRound, createLink, join, draw, receiver } from './helpers.js';

const DIR = 'docs/screenshots';
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, reducedMotion: 'reduce' }; // each person's own device; still pictures, so every run looks the same

test.skip(!process.env.SCREENSHOTS, 'only with npm run screenshots');

test('README screenshots', async ({ person }) => {
  const organiser = await person(phone);
  await organiser.goto('/');
  await organiser.screenshot({ path: `${DIR}/1-start.jpg`, quality: 85 });

  await createRound(organiser, { name: 'Family Christmas' });
  const url = await createLink(organiser, 'Family chat');

  const people = [];
  for (const name of ['Anna', 'Ben', 'Carla', 'David']) {
    const page = await person(phone);
    if (name === 'Anna') {
      await page.goto(url);
      await expect(page.locator('#joinBtn')).toBeVisible();
      await page.screenshot({ path: `${DIR}/2-join.jpg`, quality: 85 });
    }
    people.push({ page, phone: await join(page, url, name) });
  }

  await draw(organiser);
  await organiser.evaluate(() => scrollTo(0, 0));
  await organiser.screenshot({ path: `${DIR}/3-organiser.jpg`, quality: 85 });

  const anna = people[0];
  await receiver(anna.page, anna.phone);
  await anna.page.screenshot({ path: `${DIR}/4-result.jpg`, quality: 85 });
});
