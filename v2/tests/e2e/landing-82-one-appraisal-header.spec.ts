/**
 * Landing 82 (V732) in the browser: the Evidence and the Scoring tab of Appraisal have one header — the page's name
 * once, whose appraisal above it, the cycle with its dates under it, the tabs below — for a member and for a manager,
 * wide and at 375 px. Every value is made up. Sabotage: tests/sabotage/landing-82-e2e.mjs.
 */
import { expect, test, type Page } from '@playwright/test';
import { hydrated, signedInAs } from './support/landing-32';
import { DESKTOP, PHONE, sideways } from './support/landing-34';
import { seedVision } from './support/landing-74';

/** What the header says and where its parts stand. */
async function header(page: Page, path: string) {
  await page.goto(path);
  await hydrated(page);
  const h1 = page.locator('main h1');
  await expect(h1, `${path}: one page name`).toHaveText(['Appraisal']);
  const who = page.locator('[data-appraisal-who]');
  const cycle = page.locator('[data-appraisal-cycle]');
  await expect(who, `${path}: whose`).toBeVisible();
  await expect(cycle, `${path}: the cycle`).toContainText('–');
  const said = [await who.innerText(), await cycle.innerText()].join(' ');
  expect(said, `${path}: Appraisal is not said twice`).not.toMatch(/appraisal/i);
  const [a, b, c] = await Promise.all([who.boundingBox(), h1.boundingBox(), cycle.boundingBox()]);
  return {
    who: await who.innerText(),
    places: [a!, b!, c!].map((x) => [Math.round(x.x), Math.round(x.y)]),
    size: await h1.evaluate((e) => getComputedStyle(e).fontSize),
  };
}

test('Evidence and Scoring have one header, and Appraisal is printed once', async ({ page, browser }) => {
  test.setTimeout(240_000);
  const seed = await seedVision(page, browser);
  try {
    for (const [person, scoringWho] of [
      [seed.member, 'My appraisal'],
      [seed.manager, 'My team'],
    ] as const) {
      const s = await signedInAs(browser, person);
      for (const size of [DESKTOP, PHONE]) {
        await s.page.setViewportSize(size);
        const evidence = await header(s.page, '/appraisal');
        const scoring = await header(s.page, '/appraisal/scoring');
        expect(evidence.who, 'Evidence says whose').toBe(person.name);
        expect(scoring.who, 'Scoring says whose').toBe(scoringWho === 'My team' ? scoringWho : person.name);
        expect(scoring.places, 'the parts stand in the same places').toEqual(evidence.places);
        expect(scoring.size).toBe(evidence.size);
        expect(await sideways(s.page)).toBeLessThanOrEqual(0);
      }
      await s.context.close();
    }
  } finally {
    await seed.close();
  }
});
