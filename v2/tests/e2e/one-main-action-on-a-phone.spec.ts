/**
 * One main action on a phone (V630, V816): at 375 px the head of Achievements, of an organisation, of a person and of a
 * project holds its one action and the ⋯, on one row; every other action is behind the dots and works from there. On a
 * desk they all stand on the row as before. Every value is made up.
 * Sabotages: tests/sabotage/one-main-action.mjs.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { hydrated, signedInAdmin, tag } from './support/landing-32';
import { DESKTOP, PHONE, sideways } from './support/landing-34';
import { project } from './support/projects';
import { makePerson, sql } from './support/stack';

const shots = process.env.V2_SHOTS;

/** The row an action stands on, as a person sees it: the words of its visible buttons and links, all on one line. */
async function row(page: Page, main: Locator, name: string) {
  await expect(main).toBeVisible();
  const seen = await main.evaluate((e) =>
    [...e.parentElement!.querySelectorAll<HTMLElement>('button, a')]
      .map((x) => ({ words: (x.textContent ?? '').trim(), box: x.getBoundingClientRect() }))
      .filter((x) => x.box.width > 0)
      .map((x) => ({ words: x.words, top: Math.round(x.box.top), height: x.box.height })),
  );
  expect(await sideways(page), `${name}: nothing scrolls sideways`).toBeLessThanOrEqual(0);
  if (shots) await page.screenshot({ path: `${shots}/one-action-${name}.png` });
  return seen;
}
async function oneAndTheDots(page: Page, main: Locator, word: string, name: string) {
  const seen = await row(page, main, name);
  expect(
    seen.map((x) => x.words),
    `${name}: one action and the ⋯`,
  ).toEqual([word, '⋯']);
  expect(new Set(seen.map((x) => x.top)).size, `${name}: on one line`).toBe(1);
  for (const x of seen) expect(x.height, `${name}: ${x.words} is a 44 px target`).toBeGreaterThanOrEqual(44);
}
const entry = (page: Page, name: string) => page.getByRole('menuitem', { name, exact: true });

test('a phone shows one main action and the dots on Achievements, an organisation, a person and a project', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const { call, admin } = await signedInAdmin(page);
  const word = tag();
  const other = await makePerson();
  const org = await call('partner_create', {
    p_partner: { trade_name_en: `Made-up Org ${word}`, sides: [{ side: 'client', type: 'corporate' }] },
  });
  const made = await project(page.context(), { name: `Made-up project ${word}` });
  const watched = async (id: string) =>
    (await sql(`select 1 from notify.follow where person_id = $1 and entity_id = $2`, [admin.id, id])).length;

  await page.setViewportSize(PHONE);
  const open = async (at: string) => {
    await page.goto(at);
    await hydrated(page);
  };

  await open('/kpis/achievements');
  await oneAndTheDots(page, page.locator('[data-log-achievement]'), 'Log achievement', 'achievements');
  await page.locator('[data-achievements-more]').click();
  await expect(page.getByRole('menuitem')).toHaveText(['Add past work', 'Career view', 'Appraisal']);
  await entry(page, 'Career view').click();
  await expect(page).toHaveURL(/\/kpis\/career/);

  await open(`/clients/${org.id}`);
  await oneAndTheDots(page, page.locator('[data-activity-log]').first(), 'Log activity', 'organisation');
  await page.locator('[data-partner-more]').click();
  await expect(entry(page, 'Remind me')).toBeVisible();
  await entry(page, 'Watch').click();
  await expect.poll(() => watched(org.id!), { message: 'Watch behind the dots watches' }).toBe(1);
  await page.locator('[data-partner-more]').click();
  await entry(page, 'Edit').click();
  await expect(page.locator('[data-partner-edit-form]'), 'Edit behind the dots opens the form').toBeVisible();

  await open(`/people/${other.id}`);
  await oneAndTheDots(page, page.locator('[data-person-edit]'), 'Edit', 'person');
  await page.locator('[data-person-more]').click();
  await entry(page, 'Watch').click();
  await expect.poll(() => watched(other.id), { message: 'Watch behind the dots watches' }).toBe(1);
  await page.locator('[data-person-more]').click();
  await entry(page, 'Switch off').click();
  await expect(page.getByRole('dialog'), 'Switch off behind the dots asks as before').toBeVisible();

  await open(`/projects/${made.number}`);
  await oneAndTheDots(page, page.locator('[data-edit-project]'), 'Edit', 'project');
  await page.locator('[data-project-more]').click();
  await entry(page, 'Arrange').click();
  await expect(page.locator('[data-edit-rows="section"]'), 'Arrange behind the dots opens the sections').toBeVisible();
});

test('a desk keeps every action of those pages on the row', async ({ page }) => {
  const { call } = await signedInAdmin(page);
  const word = tag();
  const other = await makePerson();
  const org = await call('partner_create', {
    p_partner: { trade_name_en: `Made-up Org ${word}`, sides: [{ side: 'client', type: 'corporate' }] },
  });
  await page.setViewportSize(DESKTOP);
  for (const [at, main, words] of [
    ['/kpis/achievements', '[data-log-achievement]', ['Career view', 'Appraisal', 'Add past work', 'Log achievement']],
    [`/clients/${org.id}`, '[data-activity-log]', ['Log activity', 'Edit', 'Remind me', 'Watch', '⋯']],
    [`/people/${other.id}`, '[data-person-edit]', ['Edit', 'Watch', 'Switch off', '⋯']],
  ] as const) {
    await page.goto(at);
    await hydrated(page);
    const seen = await row(page, page.locator(main).first(), `desk${at.replace(/\W+/g, '-').slice(0, 10)}`);
    expect(seen.map((x) => x.words)).toEqual([...words]);
  }
});
