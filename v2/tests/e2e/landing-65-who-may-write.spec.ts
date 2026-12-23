/**
 * Landing 65 — who may write (the stress test of 2 Dec: F-02, B13; the review's R4; V671). A Viewer opens /tasks/new,
 * on a desktop and at a phone's width, and is told in one plain line that adding a task is not theirs: no form, no
 * save. The same Viewer opens a partner's Discussion, reads the owner's comment and is offered no comment box; the
 * door itself refuses a comment sent straight to it. An admin who writes a leaving day of today on a person's record
 * through the door is refused and nothing is written. Every name is made up (rule 7).
 * Sabotage: tests/sabotage/landing-65-e2e.mjs.
 */
import { expect, test, type Page } from '@playwright/test';
import { PHONE, sideways } from './support/landing-34';
import { callAs, makePerson, signIn, sql } from './support/stack';

const hydrated = (page: Page) => page.waitForFunction(() => !!document.querySelector('[data-hydrated]'));
const DESK = { width: 1440, height: 900 };
const READ_ONLY = 'You can read tasks, but adding one needs more access. Ask an admin if you should have it.';

test('a Viewer is told adding a task is not theirs, and comments on no partner', async ({ browser }) => {
  test.setTimeout(240_000);
  const owner = await makePerson();
  const viewer = await makePerson();
  const tag = owner.id.slice(0, 6);
  // a Viewer starts at None on Tasks (V217); this one was given View there by an admin, as the TEST Viewer was
  await sql(
    `insert into core.person_page_level (person_id, page_key, level, reason, created_by)
     values ($1, 'tasks', 'view', 'Test: reads tasks', $1)`,
    [viewer.id],
  );
  await sql(`update core.person set role_id = (select id from core.role where key = 'viewer') where id = $1`, [
    viewer.id,
  ]);

  // the owner's made-up partner and its first comment, through the app's own doors
  const theirs = await browser.newContext({ viewport: DESK });
  const ownerPage = await theirs.newPage();
  await signIn(ownerPage, owner.email, '/partners');
  await hydrated(ownerPage);
  const made = await callAs(theirs, 'partner_create', {
    p_partner: {
      trade_name_en: `Made Up Readers Co ${tag}`,
      sides: [{ side: 'client', type: 'corporate', owner_id: owner.id }],
    },
  });
  expect(made.status, JSON.stringify(made.body)).toBe(200);
  const partner = (made.body as { id: string }).id;
  await ownerPage.goto(`/partners/${partner}?tab=discussion`);
  await hydrated(ownerPage);
  await expect(ownerPage.locator('[data-add-comment]'), 'the owner is offered the comment box').toBeVisible();
  const said = await callAs(theirs, 'comment_add', {
    p_entity: 'partner',
    p_id: partner,
    p_body: `Made-up first word ${tag}`,
  });
  expect(said.status, JSON.stringify(said.body)).toBe(200);

  // ------------------------------------------------------------------ the Viewer, on a desktop then at a phone's width
  const mine = await browser.newContext({ viewport: DESK });
  const page = await mine.newPage();
  await signIn(page, viewer.email, '/tasks');
  await hydrated(page);
  for (const size of [DESK, PHONE]) {
    const where = size === DESK ? 'on a desktop' : "at a phone's width";
    await page.setViewportSize(size);
    await page.goto('/tasks/new');
    await hydrated(page);
    const form = page.locator('[data-quick-add]');
    await expect(form, `a Viewer at /tasks/new is told adding is not theirs (${where})`).toHaveAttribute(
      'data-read-only',
      'true',
    );
    await expect(form, `in one plain line (${where})`).toContainText(READ_ONLY);
    await expect(page.locator('[data-quick-add-save]'), `with no save button (${where})`).toHaveCount(0);
    expect(await sideways(page), `nothing scrolls sideways (${where})`).toBe(0);
    await form.getByRole('button', { name: 'Close' }).click();
    await expect(form, `Close closes it (${where})`).toHaveCount(0);

    await page.goto(`/partners/${partner}?tab=discussion`);
    await hydrated(page);
    await expect(page.locator('[data-comments]'), `a Viewer reads the partner's comments (${where})`).toContainText(
      `Made-up first word ${tag}`,
    );
    await expect(page.locator('[data-add-comment]'), `a Viewer is offered no comment box (${where})`).toHaveCount(0);
    await expect(page.locator('[data-comments-read-only]'), `and is told they read only (${where})`).toBeVisible();
    expect(await sideways(page), `nothing scrolls sideways on the partner (${where})`).toBe(0);
  }

  // the door itself: a comment sent straight to it is refused, and nothing is kept
  const tried = await callAs(mine, 'comment_add', { p_entity: 'partner', p_id: partner, p_body: 'Made up' });
  expect(tried.status, 'the door refuses a Viewer comment on a partner').toBe(403);
  expect(JSON.stringify(tried.body)).toContain('access.needs_level');
  const task = await callAs(mine, 'task_create', { p_values: { title: 'Made-up viewer task' } });
  expect(task.status, 'and a Viewer task').toBe(403);
  const kept = await sql<{ n: number }>(
    `select count(*)::int as n from core.comment where entity_id = $1 and deleted_at is null`,
    [partner],
  );
  expect(kept[0]?.n, 'only the owner comment is kept').toBe(1);
  await theirs.close();
  await mine.close();
});

test('a leaving day of today goes through Mark as left, not the record', async ({ page, context }) => {
  const admin = await makePerson({ admin: true });
  const leaver = await makePerson();
  await signIn(page, admin.email, '/');
  await hydrated(page);
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Riyadh' });
  const row = await sql<{ version: number }>(`select version from core.person where id = $1`, [leaver.id]);
  const tried = await callAs(context, 'person_update', {
    p_id: leaver.id,
    p_changes: { left_on: today },
    p_version: row[0]?.version,
    p_reason: 'made up: left',
  });
  expect(tried.status, 'a leaving day of today written on the record is refused').toBe(400);
  expect(JSON.stringify(tried.body)).toContain('person.leave_by_marking_left');
  const after = await sql<{ left_on: string | null; can_sign_in: boolean }>(
    `select left_on::text, can_sign_in from core.person where id = $1`,
    [leaver.id],
  );
  expect(after[0], 'nothing was written').toEqual({ left_on: null, can_sign_in: true });
});
