/**
 * P3-9a — Partners, and Suppliers & partners (V98, V146–V154): an admin creates a supplier from its list and the record
 * opens with its five header figures; the Partner side is switched on from the record's ⋯ door; At risk refuses to save
 * without a reason; an activity is logged and appears in the timeline; the Arabic trade name is found by search; the
 * hover card names the number and both sides. Then twenty organisations are assigned in one command with one Undo.
 * Sabotages: tests/sabotage/screens.mjs "at-risk-needs-no-reason", "bulk-assign-one-by-one", "hover-card-shows-one-side".
 */
import { type BrowserContext, type Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { callAs, makePerson, signIn, sql } from './support/stack';

const hydrated = (page: Page) => page.waitForFunction(() => !!document.querySelector('[data-hydrated]'));
const toast = (page: Page, text: string) => page.locator('[data-sonner-toast][data-front="true"]', { hasText: text });
const tag = () => Math.random().toString(36).slice(2, 8);

async function createPartner(context: BrowserContext, name: string, side: 'client' | 'supplier_partner', type: string) {
  const r = await callAs(context, 'partner_create', { p_partner: { trade_name_en: name, sides: [{ side, type }] } });
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  return (r.body as { id: string }).id;
}

test('an admin creates a supplier, switches its Partner side on, sets At risk with a reason, logs a call; Arabic search; the hover card', async ({
  page,
}) => {
  const admin = await makePerson({ admin: true });
  const t = tag();
  const name = `Test Org ${t}`;
  const arabic = `شركة اختبار ${t}`;
  await page.setViewportSize({ width: 1500, height: 1000 });
  await signIn(page, admin.email, '/suppliers');
  await hydrated(page);
  // Suppliers is the second tab of Partners (V217); its title is Suppliers, and the Suppliers tab is the one on (V238)
  await expect(page.getByRole('heading', { level: 1, name: 'Suppliers' })).toBeVisible();
  await expect(page.locator('[data-side-tab="supplier_partner"]')).toHaveAttribute('aria-current', 'page');

  // New supplier (QA-247, V507 cut 8: the button says what the tab says — Suppliers): trade name, Arabic name, type
  await expect(page.locator('[data-partner-new]'), 'the button is New supplier, not New supplier & partner').toHaveText(
    'New supplier',
  );
  await page.locator('[data-partner-new]').click();
  const form = page.locator('[data-partner-form]');
  await form.getByLabel('Trade name', { exact: true }).fill(name);
  await form.getByLabel('Trade name (Arabic)').fill(arabic);
  await form.getByLabel('Type').click();
  await page.getByRole('option', { name: 'Hotel supplier', exact: true }).click();
  await page.locator('[data-partner-save]').click();
  await expect(toast(page, `${name} added`)).toBeVisible();
  await expect(page).toHaveURL(/\/suppliers\/[0-9a-f-]{36}$/);
  await hydrated(page);
  const id = page.url().split('/').pop()!;
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  // the record's tab row says its tabs in words — never the catalogue's key (the side-tabs label once took the key)
  const tabs = page.locator('main [data-tabs]');
  for (const label of ['Overview', 'Discussion', 'Codes', 'Finance', 'History', 'Related'])
    await expect(tabs.getByRole('link', { name: new RegExp(`^${label}`) })).toBeVisible();
  const figures = page.locator('[data-key-figures]');
  for (const label of ['Last activity', 'Next step', 'Contracts', 'Contacts', 'Files']) {
    await expect(figures.getByText(label, { exact: true }), `the ${label} figure`).toBeVisible();
  }

  // the ⋯ door: switch the Partner side on
  await page.locator('[data-partner-more]').click();
  await page.locator('[data-side-on="client"]').click();
  await page.locator('[data-side-form="client"]').getByLabel('Type').click();
  await page.getByRole('option', { name: 'Corporate' }).click();
  await page.locator('[data-side-save]').click();
  await expect(toast(page, 'Partner added')).toBeVisible();

  // At risk needs a reason: refused in place until one is chosen
  await page.locator('[data-partner-more]').click();
  await page.locator('[data-status-set="client"]').click();
  const status = page.locator('[data-status-form]');
  await status.getByLabel('Status').click();
  await page.getByRole('option', { name: 'At risk' }).click();
  await expect(status.getByText('At risk and Lost need a reason'), 'At risk asks for a reason').toBeVisible();
  await expect(page.locator('[data-status-save]')).toBeDisabled();
  await status.getByLabel('Reason').click();
  await page.getByRole('option', { name: 'Competitor' }).first().click();
  await page.locator('[data-status-save]').click();
  await expect(toast(page, 'Status set to At risk')).toBeVisible();

  // Log activity: a call with an outcome, in the timeline at once
  await page.getByRole('button', { name: 'Log activity' }).first().click();
  const activity = page.locator('[data-activity-form]');
  await activity.getByLabel('Type').click();
  await page.getByRole('option', { name: 'Call' }).click();
  await activity.getByLabel('Outcome').click();
  await page.getByRole('option', { name: 'Answered' }).click();
  await activity.getByLabel('What happened').fill(`Called about ${t}`);
  await page.locator('[data-activity-save]').click();
  await expect(toast(page, 'Call logged')).toBeVisible();
  await page
    .locator('main [data-tabs]')
    .getByRole('link', { name: /^History/ })
    .click();
  await expect(page.locator('[data-partner-notes]')).toContainText(`Called about ${t}`);

  // the Arabic name finds it on the Partners list (the side is on now); the hover card names number and both sides
  await page.goto(`/partners?q=${encodeURIComponent(`اختبار ${t}`)}`);
  await hydrated(page);
  const link = page.locator(`[data-partner-link="${id}"]`);
  await expect(link).toBeVisible();
  await link.hover();
  const hover = page.locator(`[data-partner-hover="${id}"]`);
  await expect(hover).toBeVisible();
  const [row] = await sql<{ number: string }>(`select number from partner.partner where id = $1`, [id]);
  await expect(hover).toContainText(row!.number);
  await expect(hover, 'the hover card names both sides').toContainText('Partner · Corporate · At risk');
  await expect(hover, 'the hover card names both sides').toContainText('Supplier · Hotel supplier');
});

test('twenty organisations are assigned in one command, with one Undo', async ({ page, context }) => {
  const admin = await makePerson({ admin: true });
  const t = tag();
  // QA-515: the owner is this test's own person, never whoever the list offers first — a parallel test may switch
  // that one off, and the server then refuses the assign (V465). The name sorts first, so the option is in view.
  const fresh = await makePerson();
  const ownerName = `Aa Bulk owner ${t}`;
  await sql(`update core.person set full_name_en = $2 where id = $1`, [fresh.id, ownerName]);
  await page.setViewportSize({ width: 1500, height: 1000 });
  await signIn(page, admin.email, '/partners');
  await hydrated(page);
  const ids: string[] = [];
  for (let i = 0; i < 20; i += 1)
    ids.push(await createPartner(context, `Bulk ${t} ${String(i).padStart(2, '0')}`, 'client', 'corporate'));

  const since = (await sql<{ since: string }>(`select now()::text as since`))[0]!.since;

  await page.goto(`/partners?q=${encodeURIComponent(`Bulk ${t}`)}`);
  await hydrated(page);
  await expect(page.locator('[data-partner-link]')).toHaveCount(20);
  await page.getByLabel('Select all').click();
  const bulk = page.locator('[data-bulk-bar]');
  await expect(bulk.locator('[data-bulk-count]')).toHaveText('20 selected');
  await bulk.locator('[data-bulk-action="assign"]').click();
  // this test's own person becomes the owner, picked by name
  await page.getByRole('combobox', { name: 'Responsible' }).click();
  await page.getByRole('option', { name: ownerName, exact: true }).click();
  await expect(page.getByRole('combobox', { name: 'Responsible' })).toHaveText(ownerName);
  const owner = fresh.id;
  await page.locator('[data-assign-save]').click();
  await expect(toast(page, '20 assigned')).toBeVisible();
  await expect(bulk).toHaveCount(0);

  const owned = () =>
    sql<{ n: string }>(
      `select count(*)::text as n from partner.side_owner o
        where o.partner_id = any($1::uuid[]) and o.side = 'client' and o.person_id = $2
          and o.effective_to is null and o.deleted_at is null`,
      [ids, owner],
    ).then((r) => Number(r[0]!.n));
  await expect.poll(owned, { message: 'every selected organisation is owned by the new owner' }).toBe(20);
  const [req] = await sql<{ n: string }>(
    `select count(distinct c.request_id)::text as n from audit.change c
      where c.table_name = 'partner.side_owner' and c.row_id in (select id from partner.side_owner where partner_id = any($1::uuid[]))
        and c.at > $2::timestamptz`,
    [ids, since],
  );
  expect(Number(req!.n), 'one request for the whole selection').toBe(1);

  // one Undo puts every owner back
  await toast(page, '20 assigned').getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(toast(page, 'Undone')).toBeVisible();
  await expect.poll(owned, { message: 'the Undo takes the owner off all twenty' }).toBe(0);
});

test('the old /clients address lands on Partners, list and record (L23 rename)', async ({ page, context }) => {
  const admin = await makePerson({ admin: true });
  await page.setViewportSize({ width: 1500, height: 1000 });
  await signIn(page, admin.email, '/clients');
  await hydrated(page);
  await expect(page).toHaveURL(/\/partners$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Partners' })).toBeVisible();
  const id = await createPartner(context, `Old address ${tag()}`, 'client', 'corporate');
  await page.goto(`/clients/${id}`);
  await hydrated(page);
  await expect(page).toHaveURL(new RegExp(`/partners/${id}$`));
});

test('New partner warns on an exact name match and offers the existing record instead of a second one (L23)', async ({
  page,
  context,
}) => {
  const admin = await makePerson({ admin: true });
  const t = tag();
  const name = `Dupe Org ${t}`;
  await page.setViewportSize({ width: 1500, height: 1000 });
  await signIn(page, admin.email, '/partners');
  await hydrated(page);
  const id = await createPartner(context, name, 'client', 'corporate');
  await expect(page.locator('[data-partner-new]'), 'the button is New partner').toHaveText('New partner');
  await page.locator('[data-partner-new]').click();
  const form = page.locator('[data-partner-form]');
  await form.getByLabel('Trade name', { exact: true }).fill(name);
  const warn = page.locator('[data-new-partner-duplicate]');
  await expect(warn, 'the exact name warns').toBeVisible();
  await expect(warn).toContainText('A partner with this name already exists');
  await expect(warn).toContainText('switch on the Partner side there');
  await expect(warn.getByRole('link')).toHaveAttribute('href', `/partners/${id}`);
  // Save stays on: two companies can share a name — the warning is a nudge, never a block
  await form.getByLabel('Type').click();
  await page.getByRole('option', { name: 'Corporate' }).click();
  await expect(page.locator('[data-partner-save]')).toBeEnabled();
});
