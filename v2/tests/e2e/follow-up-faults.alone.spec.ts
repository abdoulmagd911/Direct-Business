/**
 * Faults the follow-up test run found: a copied file link opens anywhere, small windows have a name, Escape closes a
 * person's Edit window nobody changed, My day leads nobody to a Tasks page they may not open, and the box above Prepaid,
 * Postpaid and Tender is called Payment kind (V795) — in English on a PC and in Arabic on a phone. Everyone and
 * everything here is made up (rule 7). Sabotages: tests/sabotage/follow-up-faults.mjs.
 */
import { expect, test, type Page } from '@playwright/test';
import { readsArabic, withArabicOn } from './support/arabic';
import { doorOf, hydrated, personAs, seedOrg, signedInAdmin, signedInAs, tag, today } from './support/landing-32';
import { DESKTOP, PHONE, staffAs } from './support/landing-34';
import { sql } from './support/stack';

type Words = { calendar: string; add: string; kind: string; clientId: string; payment: string; prepaid: string };
const EN: Words = {
  calendar: 'Calendar',
  add: 'Add identifier',
  kind: 'Kind',
  clientId: 'Client ID',
  payment: 'Payment kind',
  prepaid: 'Prepaid',
};
const AR: Words = {
  calendar: 'التقويم',
  add: 'إضافة معرّف',
  kind: 'النوع',
  clientId: 'رقم العميل',
  payment: 'نوع الدفع',
  prepaid: 'دفع مسبق',
};

/** A stored file on an organisation, by its row alone: no test stack holds the file itself. */
async function seedFile(org: string, by: string): Promise<string> {
  const [file] = await sql<{ id: string }>(
    `insert into core.file (bucket, path, original_name, kind_id, mime, size_bytes, sha256, status, stored_at, created_by)
     select 'files', 'made-up/' || gen_random_uuid(), 'عرض made up.pdf', k.id, 'application/pdf', 10, repeat('a', 64),
            'stored', now(), $1
       from core.file_kind k where k.key = 'contract' returning id`,
    [by],
  );
  await sql(
    `insert into core.file_link (file_id, entity_table, entity_id, purpose, side, created_by)
     values ($1, 'partner.partner', $2, 'contract', 'client', $3)`,
    [file!.id, org, by],
  );
  return file!.id;
}

/** A made-up note of the person signed in there. */
async function captured(page: Page): Promise<string> {
  const made = await doorOf(page.context())('note_capture', {
    p_kind: 'sticky',
    p_values: { title: `Made up ${tag()}` },
  });
  return made.id!;
}

async function walk(
  page: Page,
  viewer: Page,
  ids: { org: string; file: string; person: string; task: string },
  w: Words,
) {
  // the copied link is a whole address
  await page.goto(`/partners/${ids.org}`);
  await hydrated(page);
  await page.locator(`[data-record-file="${ids.file}"] [data-file-copy-link]`).click();
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()), {
      message: 'the copied link has the site address',
    })
    .toMatch(new RegExp(`^${new URL(page.url()).origin}/files/${ids.file}/download\\?locale=(en|ar)$`));

  // the box above Prepaid, Postpaid and Tender
  await page.locator('[data-identifier-add]').click();
  const box = page.getByRole('dialog', { name: w.add });
  await box.getByLabel(w.kind, { exact: true }).click();
  await page.getByRole('option', { name: w.clientId, exact: true }).click();
  await box.getByLabel(w.payment, { exact: true }).click();
  await page.getByRole('option', { name: w.prepaid, exact: true }).click();

  // a person's Edit window, and the calendar inside it
  await page.goto(`/people/${ids.person}`);
  await hydrated(page);
  await page.locator('[data-person-edit]').click();
  const edit = page.locator('[role="dialog"]').filter({ has: page.locator('input') });
  await expect(edit).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(edit, 'Escape closes a window nobody changed').toHaveCount(0);
  await page.locator('[data-person-edit]').click();
  await edit.locator('[data-date-calendar]').first().click();
  await expect(page.getByRole('dialog', { name: w.calendar, exact: true }), 'the calendar has a name').toBeVisible();
  await page.keyboard.press('Escape');
  await edit.locator('input').first().fill('Made Up Changed');
  await page.keyboard.press('Escape');
  await expect(edit, 'Escape keeps typed words').toBeVisible();

  // a task of somebody who may not open Tasks: said, and led nowhere
  await viewer.goto('/my-day');
  await hydrated(viewer);
  const row = viewer.locator('main').getByText(ids.task, { exact: true }).first();
  await expect(row).toBeVisible();
  await expect(viewer.locator('main a[href^="/tasks"]'), 'My day leads to a closed page').toHaveCount(0);
  await expect(viewer.locator('main [data-today-task] button'), 'nor a tick or a star that does nothing').toHaveCount(
    0,
  );
  await expect(viewer.locator('main [data-turned-into="task"]').first(), 'the note says what it became').toBeVisible();

  // Wrap up offers their notes alone, and saves
  const note = await captured(viewer);
  await viewer.reload();
  await hydrated(viewer);
  await viewer.locator('[data-wrap-open]').click();
  await expect(viewer.locator(`[data-wrap-item="${note}"]`)).toBeVisible();
  await expect(viewer.locator('[data-wrap-kind="task"]'), 'Wrap up offers a task it cannot save').toHaveCount(0);
  await viewer.locator(`[data-wrap-item="${note}"] [data-wrap-choice="done"]`).click();
  await viewer.locator('[data-wrap-save]').click();
  await expect(viewer.locator('[data-wrap-up]'), 'the wrap-up is saved').toHaveCount(0);
}

test('the follow-up faults, in English on a PC and in Arabic on a phone', async ({ page, browser, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const { call, admin } = await signedInAdmin(page);
  const org = await seedOrg(call, 'Copy link');
  const person = await personAs('member');
  const lowered = await staffAs('member');
  const other = await signedInAs(browser, lowered);
  const task = `Made-up visit ${tag()}`;
  await doorOf(other.context)('task_create', { p_values: { title: task, due_on: today() } });
  await doorOf(other.context)('note_turn_into', { p_note: await captured(other.page), p_kind: 'task', p_values: {} });
  await sql(`update core.person set role_id = (select id from core.role where key = 'viewer') where id = $1`, [
    lowered.id,
  ]);
  const ids = { org: org.id, file: await seedFile(org.id, admin.id), person: person.id, task };
  await page.setViewportSize(DESKTOP);
  await walk(page, other.page, ids, EN);

  // the small windows on the organisations list
  await page.goto('/partners');
  await hydrated(page);
  await page.locator('[data-partners-columns]').click();
  await expect(page.locator('[data-columns-menu]')).toHaveAccessibleName('Columns');
  await page.keyboard.press('Escape');
  await page.locator('[data-chip] button').first().click();
  await expect(page.locator('[data-chip-picker]'), 'a filter has a name').toHaveAccessibleName(/\S/);

  await withArabicOn(admin.id, 'made up: follow-up faults', async () => {
    await readsArabic(admin.id);
    await readsArabic(lowered.id);
    await page.setViewportSize(PHONE);
    await other.page.setViewportSize(PHONE);
    await walk(page, other.page, ids, AR);
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  });
  await other.context.close();
});
