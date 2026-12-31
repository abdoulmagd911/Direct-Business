/**
 * The QA of Landings 75 to 84 in Arabic, on a phone (V40): what is typed and pressed on a 375 px Arabic screen is there
 * after a reload, the figures are drawn the way they are written ("70%", "2026-27", "C+"), and no button or box runs off
 * the screen. It runs alone (Arabic is one setting for everyone). Every value is made up.
 *  1. Career and the appraisal set-up: grades, percentages and years.
 *  2. A manager adds a Pipeline card, starts a project with a task, writes a report's line and arranges the Overview.
 *  3. A viewer reads the same pages and is offered no change.
 * Sabotage: tests/sabotage/arabic-figures-read-the-right-way-round.mjs.
 */
import { expect, test, type Page } from '@playwright/test';
import { readsArabic, withArabicOn } from './support/arabic';
import { drawn, offScreen } from './support/drawn';
import { hydrated, personAs, signedInAdmin, signedInAs, tag } from './support/landing-32';
import { cutOff, PHONE, sideways } from './support/landing-34';
import { seedCareer } from './support/landing-75';
import { seedTeam, shot } from './support/landing-78';
import { boardFor, cardsOn, partner } from './support/pipeline';
import { makePerson, sql } from './support/stack';

async function fits(page: Page, name: string) {
  expect(await sideways(page), `${name}: nothing scrolls sideways`).toBeLessThanOrEqual(0);
  expect(await offScreen(page.locator('main')), `${name}: nothing stands off the screen`).toEqual([]);
  await shot(page, name);
}
const again = async (page: Page) => {
  await page.reload();
  await hydrated(page);
};

/**
 * One grade band with a sign in its name, for the length of the case. The bands are one list for everyone, and other
 * specs leave made-up ones behind them (Landings 62c and 62d), so the case never counts on the ones it finds.
 */
async function withGrade(label: string, run: () => Promise<void>) {
  const admin = await makePerson({ admin: true });
  const before = (
    await sql<{ id: string }>(
      `update appraisal.grade_band set deleted_at = now(), delete_reason = 'made up' where deleted_at is null returning id`,
    )
  ).map((r) => r.id);
  await sql(`insert into appraisal.grade_band (from_pct, to_pct, label, sort, created_by) values (0, 100, $1, 1, $2)`, [
    label,
    admin.id,
  ]);
  try {
    await run();
  } finally {
    await sql(
      `update appraisal.grade_band set deleted_at = now(), delete_reason = 'made up' where deleted_at is null and not (id = any ($1::uuid[]))`,
      [before],
    );
    await sql(`update appraisal.grade_band set deleted_at = null, delete_reason = null where id = any ($1::uuid[])`, [
      before,
    ]);
  }
}

test('Arabic on a phone: grades, percentages and years are drawn as they are written', async ({ page, browser }) => {
  test.setTimeout(300_000);
  await withGrade('C+', async () => {
    const seed = await seedCareer(page, browser);
    try {
      await withArabicOn(seed.admin.id, 'made up: figures in Arabic', async () => {
        await readsArabic(seed.member.id);
        const { context, page: mp } = await signedInAs(browser, seed.member, '/kpis/career');
        await mp.setViewportSize(PHONE);
        await hydrated(mp);
        const row = mp.locator('[data-career-cycle]').filter({ has: mp.locator('[data-career-pct]') });
        expect(await drawn(row.locator('[data-career-pct]'), '77.5%')).toBe('77.5%');
        const grade = row.locator('[data-career-grade]');
        expect(await drawn(grade, 'C+')).toBe('C+');
        await fits(mp, 'ar-career-375');

        // the set-up's tabs all stand on the screen, and a cycle's name keeps its order in a title
        await readsArabic(seed.admin.id);
        await page.setViewportSize(PHONE);
        await page.goto('/appraisal/setup');
        await hydrated(page);
        await fits(page, 'ar-setup-375');

        // a grade keeps its sign after it in the starting values, and in the log of a locked appraisal (V817)
        await page.goto('/appraisal/setup?part=starting');
        await hydrated(page);
        expect(await drawn(page.locator('[data-setup-start="grade_bands_start"]'), 'B+')).toBe('B+');

        // the box a grade is typed in, and a locked appraisal's card on the Scores page (V817)
        await page.goto('/appraisal/setup?part=bands');
        await hydrated(page);
        const typed = page.locator('[data-setup-band="0"]').getByRole('textbox').first();
        await expect(typed).toHaveValue('C+');
        await expect(typed, 'a grade is typed from left to right').toHaveCSS('direction', 'ltr');
        await fits(page, 'ar-bands-375');
        const [cycle] = await sql<{ id: string }>(`select id from appraisal.cycle where name = $1`, [seed.last]);
        await page.goto(`/appraisal/scoring?cycle=${cycle!.id}`);
        await hydrated(page);
        const card = page.locator('[data-card-grade]').filter({ hasText: 'C+' });
        await expect(card).toBeVisible();
        expect(await drawn(card, 'C+')).toBe('C+');
        await fits(page, 'ar-scores-375');

        // the result of that appraisal: every column stands on the screen
        const [locked] = await sql<{ id: string }>(
          `select id from appraisal.appraisal where cycle_id = $1 and person_id = $2`,
          [cycle!.id, seed.member.id],
        );
        await page.goto(`/appraisal/${locked!.id}`);
        await hydrated(page);
        await expect(page.locator('[data-appraisal-sections]')).toBeVisible();
        expect(await cutOff(page.locator('[data-appraisal-sections]')), 'no column of the result is cut off').toBe(0);
        await fits(page, 'ar-appraisal-375');
        await page.goto('/activity');
        await hydrated(page);
        const line = page.locator('main').getByText('C+').first();
        await expect(line, 'the log names the grade that was locked').toBeVisible();
        expect(await drawn(line, 'C+')).toBe('C+');
        await context.close();
      });
    } finally {
      await seed.close();
    }
  });
});

test('Arabic on a phone: a card, a project, a report line and an arrangement are there after a reload', async ({
  page,
  browser,
}) => {
  test.setTimeout(300_000);
  page.setDefaultTimeout(20_000);
  const word = tag();
  const { admin } = await signedInAdmin(page);
  const { manager } = await seedTeam(word);
  const viewer = await personAs('viewer');
  const org = await partner(page.context(), `Made-up Partner ${word}`, `شريك تجريبي ${word}`);
  const board = await boardFor(page.context(), admin.id.slice(0, 8), `Made-up deals ${word}`, `صفقات تجريبية ${word}`);
  await sql(
    `update core.person v set team_id = m.team_id, department_id = m.department_id from core.person m where v.id = $1 and m.id = $2`,
    [viewer.id, manager.id],
  );
  // the live access gives viewers no Pipeline (V217); this one is let in to read it
  await sql(
    `insert into core.person_page_level (person_id, page_key, level, reason, created_by) values ($1, 'pipeline', 'view', 'made up', $2)`,
    [viewer.id, admin.id],
  );
  await withArabicOn(admin.id, 'made up: saving in Arabic', async () => {
    await readsArabic(manager.id);
    await readsArabic(viewer.id);
    const { context, page: mp } = await signedInAs(browser, manager, `/pipeline?board=${board}`);
    mp.setDefaultTimeout(20_000);
    // a manager reads the cards of their own team
    await cardsOn(context, board, [
      { title: 'بطاقة أولى', value: 610_000, partner: org },
      { title: 'بطاقة ثانية', value: 10_000, partner: org },
      { title: 'بطاقة ثالثة', stage: 'won', value: 90_000, partner: org },
    ]);
    await mp.setViewportSize(PHONE);
    await again(mp);

    // ---------------------------------------------------------------- the funnel, and a card added
    expect(await drawn(mp.locator('[data-funnel-next="lead"]'), '33%')).toBe('33%');
    await fits(mp, 'ar-pipeline-375');
    await mp.locator('[data-add-card="lead"]').click();
    const card = mp.locator('[data-side-sheet="card"]');
    await card.getByLabel('العنوان').fill('بطاقة من الهاتف');
    await card.locator('[data-partner-search]').fill(`شريك تجريبي ${word}`);
    await card.locator(`[data-partner-hit="${org}"]`).click();
    await card.getByLabel('القيمة (ريال)').fill('75,000');
    await card.getByLabel('المصدر').click();
    await mp.getByRole('option').last().click();
    await fits(mp, 'ar-card-375');
    await card.locator('[data-card-save]').click();
    await expect(card).toHaveCount(0);
    await again(mp);
    const added = mp.locator('[data-card]').filter({ hasText: 'بطاقة من الهاتف' });
    await expect(added).toContainText('75,000 ريال');
    await expect(mp.locator('[data-board-total]')).toContainText('785,000 ريال');

    // ---------------------------------------------------------------- a project, and a task ticked in it
    await mp.goto('/projects');
    await hydrated(mp);
    await mp.locator('[data-new-project]:visible').click();
    const sheet = mp.locator('[data-side-sheet]');
    await sheet.getByLabel('المشروع', { exact: true }).fill(`رحلة تجريبية ${word}`);
    await sheet.locator('[data-project-save]').click();
    await expect(mp).toHaveURL(/\/projects\/PRJ-/);
    await hydrated(mp);
    await mp.locator('[data-part="tasks"] [data-add-task]').click();
    await mp.locator('[data-new-task]').getByLabel('المهمة', { exact: true }).fill('حجز الحافلة');
    await mp.locator('[data-save-task]').click();
    const bus = mp.locator('[data-part="tasks"] [data-task]').filter({ hasText: 'حجز الحافلة' });
    await bus.getByRole('checkbox').click();
    await expect(mp.locator('[data-percent]')).toHaveText('100%');
    await again(mp);
    await expect(mp.locator('h1')).toHaveText(`رحلة تجريبية ${word}`);
    await expect(bus.getByRole('checkbox')).toHaveAttribute('aria-checked', 'true');
    expect(await drawn(mp.locator('[data-percent]'), '100%')).toBe('100%');
    await fits(mp, 'ar-project-375');

    // ---------------------------------------------------------------- a report's line
    await mp.goto('/reports');
    await hydrated(mp);
    await mp.getByRole('button', { name: 'تقرير جديد' }).click();
    await mp.getByRole('button', { name: 'بدء التقرير' }).click();
    await expect(mp).toHaveURL(/\/reports\/[0-9a-f-]{36}$/);
    await hydrated(mp);
    const challenges = mp.locator('[data-report-section="challenges"]');
    await challenges.getByRole('button', { name: 'تعديل التحديات' }).click();
    await mp.getByLabel('السطر 1', { exact: true }).fill(`تحد تجريبي ${word}`);
    await mp.getByRole('dialog').getByRole('button', { name: 'حفظ' }).click();
    await expect(challenges.locator('[data-report-line]')).toHaveCount(1);
    await again(mp);
    await expect(challenges.locator('[data-report-line]')).toContainText(`تحد تجريبي ${word}`);
    await fits(mp, 'ar-report-375');

    // ---------------------------------------------------------------- the Overview arranged
    await mp.goto('/overview/arrange?view=team');
    await hydrated(mp);
    await fits(mp, 'ar-arrange-375');
    await mp.locator('[data-arrange-block="waits"]').getByRole('button', { name: 'نقل بانتظاري لأعلى' }).click();
    await mp.getByRole('button', { name: 'حفظ' }).filter({ visible: true }).click();
    await expect(mp).toHaveURL(/\/overview\?view=team$/);
    await again(mp);
    await expect(mp.locator('[data-overview-block]').first()).toHaveAttribute('data-overview-block', 'waits');
    await context.close();

    // ---------------------------------------------------------------- the top bar by the Arabic name; a viewer reads
    const v = await signedInAs(browser, viewer, `/pipeline?board=${board}`);
    await v.page.setViewportSize(PHONE);
    await again(v.page);
    await expect(v.page.locator('[data-card]').filter({ hasText: 'بطاقة من الهاتف' })).toBeVisible();
    await expect(
      v.page.locator('[data-add-card], [data-add], [data-edit-stages]'),
      'a viewer adds nothing',
    ).toHaveCount(0);
    await fits(v.page, 'ar-viewer-375');
    await v.context.close();
  });
});
