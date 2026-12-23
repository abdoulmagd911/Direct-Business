/**
 * Landing 82 (V731, V732) in the browser. A member who has Appraisal is told which sub-page is closed — the set-up, one
 * appraisal, a colleague's — and is given the way back to their own; a person with no Appraisal is still told Appraisal
 * is closed. The Evidence and Scoring tabs have one header: the page's name once, whose it is, the cycle and the tabs.
 * Wide and at 375 px. Every value is made up. Sabotage: tests/sabotage/landing-82-e2e.mjs.
 */
import { expect, test, type Page } from '@playwright/test';
import { hydrated, personAs, signedInAs } from './support/landing-32';
import { DESKTOP, PHONE, sideways } from './support/landing-34';
import { seedVision } from './support/landing-74';

const refused = (page: Page) => page.locator('main [data-no-access-back]');

test('a closed sub-page names itself and leads back to what the person has', async ({ page, browser }) => {
  test.setTimeout(240_000);
  const seed = await seedVision(page, browser);
  try {
    const mate = await personAs('member');
    const m = await signedInAs(browser, mate);
    const mp = m.page;
    const closed = [
      ['/appraisal/setup', 'Appraisal set-up', 'Back to my appraisal', /\/appraisal$/],
      [`/appraisal/${seed.appraisalId}`, 'this appraisal', 'Back to my appraisal', /\/appraisal$/],
      [`/appraisal?person=${seed.member.id}`, "this person's appraisal", 'Back to my appraisal', /\/appraisal$/],
      [
        `/kpis/career?person=${seed.member.id}`,
        "this person's career view",
        'Back to my career view',
        /\/kpis\/career$/,
      ],
    ] as const;
    for (const size of [DESKTOP, PHONE])
      for (const [path, what, back, to] of closed) {
        await mp.setViewportSize(size);
        await mp.goto(path);
        await hydrated(mp);
        await expect(mp.locator('main'), `${path} names what is closed`).toContainText(
          `You do not have access to ${what}`,
        );
        await expect(refused(mp), `${path} offers the way back`).toHaveText(back);
        expect(await sideways(mp)).toBeLessThanOrEqual(0);
        if (size === PHONE) expect((await refused(mp).boundingBox())!.height).toBeGreaterThanOrEqual(43.5);
        await refused(mp).click();
        await expect(mp).toHaveURL(to);
        await expect(mp.getByText('You do not have access'), 'the way back opens').toHaveCount(0);
      }
    await m.context.close();

    const none = await signedInAs(browser, await personAs('none'));
    await none.page.goto('/appraisal/setup');
    await expect(none.page.locator('main'), 'a person with no Appraisal is told so').toContainText(
      /You do not have access to Appraisal(?! set-up)/,
    );
    await expect(refused(none.page)).toHaveCount(0);
    await none.context.close();
  } finally {
    await seed.close();
  }
});
