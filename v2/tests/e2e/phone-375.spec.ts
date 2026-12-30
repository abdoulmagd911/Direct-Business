/**
 * The owner's phone round on production at 375 px (8 Oct): every control a thumb meets is a 44 px target — the Tasks
 * done-circle (a 24 px circle with a 44 px target), the filter chips, the List / Board / Calendar switch, Save view, the
 * partner page's buttons — New partner says what it needs before Save is enabled, and the Tasks tab row does not clip
 * Past work at the edge. Every value is made up.
 * Sabotage: tests/sabotage/screens.mjs "phone-controls-shrink-again", "done-tick-target-is-the-circle",
 * "new-client-hides-what-it-needs", "tabs-clip-at-the-edge".
 */
import { expect, test, type Page } from '@playwright/test';
import { callAs, makePerson, signIn, sql, type TestPerson } from './support/stack';

const PHONE = { width: 375, height: 812 };
const TARGET = 44;

const hydrated = (page: Page) =>
  page.waitForFunction(() => !!document.querySelector('[data-hydrated]'), null, { timeout: 30_000 });

async function memberWithTeam(): Promise<TestPerson> {
  const person = await makePerson();
  await sql(
    `insert into core.team (department_id, code, name_en, name_ar, created_by)
     values ((select id from core.department where code = 'commercial'), 'test_phone', 'Test phone team', 'فريق الهاتف', $1)
     on conflict (department_id, code) do nothing`,
    [person.id],
  );
  await sql(
    `update core.person set team_id = (select t.id from core.team t join core.department d on d.id = t.department_id
                                       where d.code = 'commercial' and t.code = 'test_phone') where id = $1`,
    [person.id],
  );
  return person;
}

/** The Tasks tab row on a phone: the tabs it shows plus the one More, each whole inside the screen, words inside its box. */
async function tabsAreWhole(page: Page, width: number, shown?: string[]) {
  const tabs = (
    await page.locator('[data-tabs] > *').evaluateAll((els) =>
      els.map((e) => {
        const r = e.getBoundingClientRect();
        return {
          // the tab's name, without the count the open tab now carries (Landing 31)
          text: (() => {
            const c = e.cloneNode(true) as HTMLElement;
            c.querySelectorAll('[data-tab-count]').forEach((n) => n.remove());
            return (c.textContent ?? '').trim();
          })(),
          left: r.left,
          right: r.right,
          spill: e.scrollWidth - e.clientWidth,
        };
      }),
    )
  ).filter((x) => x.right > x.left);
  if (shown)
    expect(
      tabs.map((x) => x.text),
      'two tabs and the one More',
    ).toEqual(shown);
  for (const x of tabs) {
    expect(x.right, `${x.text}: no tab is cut off at the right edge`).toBeLessThanOrEqual(width + 0.5);
    expect(x.left, `${x.text}: nor at the left`).toBeGreaterThanOrEqual(-0.5);
    expect(x.spill, `${x.text}: its words fit inside its own box`).toBeLessThanOrEqual(1);
  }
}

/** The heights, in px, of everything a selector finds that is on the screen. */
const heights = (page: Page, selector: string) =>
  page
    .locator(selector)
    .evaluateAll((els) =>
      els.filter((e) => (e as HTMLElement).offsetParent !== null).map((e) => e.getBoundingClientRect().height),
    );

test('phone 375: a done-circle, the chips, the layout switch, Save view and the client page are 44 px targets', async ({
  page,
}) => {
  // Landing 8 (#1578 triage): 39 s of the 60 s budget under load, never an assertion failure — 120 s
  // is the budget, not the product.
  test.setTimeout(120_000);
  const member = await memberWithTeam();
  const t = Math.random().toString(36).slice(2, 6);
  const title = `Made-up phone target task ${t}`;
  await sql(
    `insert into work.task (number, title, owner_id, team_id, department_id, status_id, work_type, created_by)
     values ($1, $2, $3, (select team_id from core.person where id = $3),
             (select department_id from core.person where id = $3),
             (select id from work.task_status where is_default and deleted_at is null), 'internal', $3)`,
    [`TSK-1999-${Date.now()}${Math.floor(Math.random() * 1000)}`, title, member.id],
  );
  await page.setViewportSize(PHONE);
  await signIn(page, member.email, '/tasks');
  await hydrated(page);

  // the circle stays 24 px to look at; a thumb has 44 px around it
  const tick = page.locator('[data-done-tick]').first();
  await tick.scrollIntoViewIfNeeded();
  const ring = (await tick.locator('span').boundingBox())!;
  expect(ring.width, 'the circle itself is still small').toBeLessThan(30);
  const box = (await tick.boundingBox())!;
  expect(box.width, 'and its button is a finger wide').toBeGreaterThanOrEqual(43.5);
  // the centre is measured in the same step as the tap: a part of the page that draws late can move the list a few px
  // between a separate measure and the tap, and the far side of the circle then reads as a miss (main run 1670)
  const hits = (dx: number, dy: number) =>
    tick.evaluate(
      (el, [x, y]) => {
        const r = el.getBoundingClientRect();
        return (
          document
            .elementFromPoint(r.left + r.width / 2 + x!, r.top + r.height / 2 + y!)
            ?.closest('[data-done-tick]') === el
        );
      },
      [dx, dy],
    );
  for (const [dx, dy] of [
    [21, 0],
    [-21, 0],
    [0, 21],
    [0, -21],
  ] as const)
    expect(await hits(dx, dy), `a tap ${dx},${dy} px from the circle's centre marks it done`).toBe(true);
  expect(await hits(30, 0), 'a tap well outside the 44 px does not').toBe(false);

  for (const h of await heights(page, '[data-task-chips] button'))
    expect(h, 'a Tasks filter chip is 44 px tall').toBeGreaterThanOrEqual(TARGET - 0.5);
  const layout = await heights(page, '[data-layouts] a');
  expect(layout.length, 'the List / Board / Calendar switch is there').toBe(3);
  for (const h of layout) expect(h, 'a layout link is 44 px tall').toBeGreaterThanOrEqual(TARGET - 0.5);

  // the tab row shows its two tabs and More whole
  await tabsAreWhole(page, PHONE.width, ['My work', 'Responsible', 'More']);

  // Partners: the chips and Save view
  await page.goto('/partners');
  await hydrated(page);
  // Landing 10 (#1580 triage): the bar renders only once PartnersList loads — hydrated() gates on the
  // root-layout marker, so wait for the bar itself before measuring, or the count reads 0 mid-load.
  await page.locator('[data-saved-views]').waitFor();
  const bar = await heights(page, '[data-saved-views] button, [data-view-save]');
  expect(bar.length, 'Save view is there').toBeGreaterThan(0);
  for (const h of bar) expect(h, 'a saved-view pill and Save view are 44 px tall').toBeGreaterThanOrEqual(TARGET - 0.5);

  // a client's page: Add note, Log activity, + Add
  const created = await callAs(page.context(), 'partner_create', {
    p_partner: { trade_name_en: `Test Org Phone Target ${t}`, sides: [{ side: 'client', type: 'corporate' }] },
  });
  expect(created.status, JSON.stringify(created.body)).toBe(200);
  await page.goto(`/partners/${(created.body as { id: string }).id}`);
  await hydrated(page);
  const record = await heights(
    page,
    '[data-record-header] button, [data-record-main] button, [data-record-rail] button',
  );
  expect(record.length, "the partner page's buttons are there").toBeGreaterThan(2);
  for (const h of record) expect(h, "a button on the client's page is 44 px tall").toBeGreaterThanOrEqual(TARGET - 0.5);
});

/** A thumb 22 px above and below the middle of the first match still lands on it (so its target is 44 px tall). */
async function tall(page: Page, selector: string, what: string) {
  const el = page.locator(selector).first();
  await el.scrollIntoViewIfNeeded();
  const b = (await el.boundingBox())!;
  const cx = b.x + b.width / 2;
  const cy = b.y + b.height / 2;
  for (const dy of [-21, 21])
    expect(
      await page.evaluate(
        ([x, y, sel]) => !!document.elementFromPoint(x as number, y as number)?.closest(sel as string),
        [cx, cy + dy, selector],
      ),
      `${what}: a tap ${Math.abs(dy)} px ${dy < 0 ? 'above' : 'below'} its middle lands on it`,
    ).toBe(true);
}

test('phone 375: the Back link, breadcrumbs, calendar arrows, Status pill and Past work tick are 44 px targets (QA-530)', async ({
  page,
}) => {
  const member = await memberWithTeam();
  const t = Math.random().toString(36).slice(2, 6);
  const number = `TSK-1998-${Math.floor(Math.random() * 90000) + 10000}`;
  await sql(
    `insert into work.task (number, title, owner_id, team_id, department_id, status_id, work_type, created_by)
     values ($1, $2, $3, (select team_id from core.person where id = $3),
             (select department_id from core.person where id = $3),
             (select id from work.task_status where is_default and deleted_at is null), 'internal', $3)`,
    [number, `Made-up reach task ${t}`, member.id],
  );
  await page.setViewportSize(PHONE);
  await signIn(page, member.email, `/tasks/${number}`);
  await hydrated(page);
  await tall(page, 'button[data-task-status]', 'the Status pill');
  await tall(page, 'nav[aria-label="Breadcrumb"] a', 'a breadcrumb');
  const back = (await page.locator('[data-record-header] a').first().boundingBox())!;
  expect(back.width, 'the Back link is 44 px wide').toBeGreaterThanOrEqual(TARGET - 0.5);
  expect(back.height, 'and 44 px tall').toBeGreaterThanOrEqual(TARGET - 0.5);

  await page.goto('/tasks');
  await hydrated(page);
  await page.locator('[data-layouts] [data-layout="calendar"]').click();
  await expect(page.locator('[data-calendar-previous]')).toBeVisible();
  for (const sel of ['[data-calendar-previous]', '[data-calendar-next]']) {
    const b = (await page.locator(sel).boundingBox())!;
    expect(b.width, `${sel} is 44 px wide`).toBeGreaterThanOrEqual(TARGET - 0.5);
    expect(b.height, `${sel} is 44 px tall`).toBeGreaterThanOrEqual(TARGET - 0.5);
  }

  await page.goto('/tasks?view=past');
  await hydrated(page);
  await page
    .locator('[data-past-work-paste]')
    .fill(['Title\tDate\tStatus', `Made-up past ${t}\t13/07/2026\tDone`].join('\n'));
  await tall(page, '[data-past-work-header-tick]', 'the "first row holds the headers" tick');
});

test('phone 375: New partner says what it needs before Save can be pressed', async ({ page }) => {
  const admin = await makePerson({ admin: true });
  await page.setViewportSize(PHONE);
  await signIn(page, admin.email, '/partners');
  await hydrated(page);
  // On a phone the one add action is Create in the bar (V630, V383); the header button is not drawn.
  await page.locator('[data-create-bar]').click();
  await page.locator('[data-create-item="client"]').click();
  const form = page.locator('[data-partner-form]');
  await expect(page.locator('[data-partner-save]'), 'Save is off until the form is whole').toBeDisabled();
  await expect(form.getByText('Required'), 'the name and the type each say Required').toHaveCount(2);
  await expect(form.getByRole('combobox', { name: /Type/ }), 'the type asks to be chosen').toContainText(
    'Choose a type',
  );
  await expect(
    form.locator('[aria-required]'),
    'the name and the type picker both tell a screen reader they are required',
  ).toHaveCount(2);
});

test('phone 320: for someone who gives work, the Tasks tabs and More sit inside the narrowest screens', async ({
  page,
}) => {
  const admin = await makePerson({ admin: true }); // gives work to others, so the Team tab is there too
  const narrow = { width: 320, height: 640 }; // the narrowest phones; a count on a tab only widens the row
  await page.setViewportSize(narrow);
  await signIn(page, admin.email, '/tasks');
  await hydrated(page);
  await tabsAreWhole(page, narrow.width, ['My work', 'Team', 'More']);
});

test('phone 320: the Activity page tab row wraps and every tab stays whole inside the narrowest screens', async ({
  page,
}) => {
  const admin = await makePerson({ admin: true });
  const narrow = { width: 320, height: 640 };
  await page.setViewportSize(narrow);
  await signIn(page, admin.email, '/activity');
  await hydrated(page);
  const count = await page.locator('[data-tabs] > *').count();
  expect(count, 'Activity has a row of four tabs').toBe(4);
  await tabsAreWhole(page, narrow.width);
});
