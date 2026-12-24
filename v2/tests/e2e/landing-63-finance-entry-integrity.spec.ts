/**
 * Landing 63 — Finance entry integrity (the fix plan of 2 Dec 2026, A1–A4), by pressing the screen.
 *   A1  a price of −500 stops the save in its box, and the database holds no such invoice;
 *   A2  the expense typed with the invoice is shown beside it after the save, as its cost — the total stays the total;
 *   A3  the partner is picked from the partners; the saved invoice is under that partner in the database, and the
 *       saved record names it; picked beside another partner's Client ID, nothing at all is saved;
 *   A4  the saved invoice opens to be edited (the total changes in the database, with Undo) and removed (archived with
 *       its reason, brought back by Undo); a person who may not change it gets the no-access words, not a form.
 * At 390 px the edit screen does not scroll sideways. Every value is made up.
 * Sabotage: tests/sabotage/landing-63-e2e.mjs.
 */
import { expect, test, type Page } from '@playwright/test';
import { clientId } from './support/landing-32';
import { callAs, makePerson, signIn, sql } from './support/stack';

const hydrated = (page: Page) =>
  page.waitForFunction(() => !!document.querySelector('[data-hydrated]'), null, { timeout: 30_000 });
const tag = () => Math.random().toString(36).slice(2, 8);
const ref = () => `TEST-63${Math.floor(Math.random() * 900000 + 100000)}`;
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(new Date());

async function pick(page: Page, label: string, option: string) {
  await page.getByLabel(label, { exact: true }).first().click();
  await page.getByRole('option', { name: option, exact: true }).click();
}

/** A partner with one Client ID, made through the app's own doors as the person signed in. */
async function seedPartner(page: Page, name: string) {
  const made = await callAs(page.context(), 'partner_create', {
    p_partner: { trade_name_en: name, sides: [{ side: 'client', type: 'corporate' }] },
  });
  const id = (made.body as { id: string }).id;
  const cid = clientId('9963');
  await callAs(page.context(), 'identifier_add', {
    p_partner: id,
    p_kind: 'payments_client_id',
    p_value: cid,
    p_reason: 'made up',
    p_subkind: 'prepaid',
  });
  return { id, cid, name };
}

async function pickPartner(page: Page, name: string) {
  await page.locator('[data-new-invoice-customer] [data-partner-search]').fill(name);
  await page.locator('[data-partner-hit]', { hasText: name }).first().click();
  await expect(page.locator('[data-new-invoice-partner-note]'), 'the form says where it will be kept').toHaveAttribute(
    'data-new-invoice-partner-note',
    'picked',
  );
}

const invoice = (number: string) =>
  sql<{ id: string; total_sar: string | null; deleted_at: string | null; partner_id: string | null }>(
    `select i.id, i.total_sar, i.deleted_at, (select m.partner_id from finance.partner_match(i.id) m limit 1) as partner_id
       from finance.invoice i where i.ref = $1`,
    [number],
  );

test.describe.configure({ timeout: 180_000 });

test('desk 1440: a negative price is refused, the expense shows as cost, the partner picked is the partner saved, then edit and remove', async ({
  page,
}) => {
  const admin = await makePerson({ admin: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, admin.email);
  const a = await seedPartner(page, `Made Up Entry A ${tag()}`);
  const number = ref();

  await page.goto('/finance/new');
  await hydrated(page);
  await expect(page.locator('[data-new-invoice-partner-note]'), 'with none picked the form says so').toContainText(
    'No partner picked',
  );
  await page.getByLabel('Transaction no.').fill(number);
  await pick(page, 'Status', 'Fully Paid');
  await page.getByLabel('Created').fill(today());
  await page.getByLabel('Paid', { exact: true }).fill(today());

  // A1: a price of −500 stops the save in its box; nothing reaches the database
  await page.locator('[data-add-line]').click();
  const line = page.locator('[data-line-row]').first();
  await line.getByLabel('Item').fill('Made-up hotel night');
  await line.getByLabel('Price').fill('-500');
  await page.locator('[data-save]').click();
  await expect(line, 'a negative price is refused in its box').toContainText('Cannot be below zero');
  expect(await invoice(number), 'a negative price saves no invoice').toHaveLength(0);
  await line.getByLabel('Price').fill('500');

  // A2: an expense of 200 is added up beside the lines, never into them
  await page.locator('[data-add-expense]').click();
  const exp = page.locator('[data-expense-row]').first();
  await exp.getByLabel('Type').fill('Hotel');
  await exp.getByLabel('Amount').fill('200');
  await exp.getByLabel('Status', { exact: true }).click();
  await page.getByRole('option', { name: 'Approved', exact: true }).click();
  const sum = (k: string) => page.locator(`[data-new-invoice-sums] [data-sum="${k}"] dd`);
  await expect(sum('lines'), 'the lines add up to 500, not 700').toHaveText('500.00');
  await expect(sum('approved'), 'the expense is added up apart').toHaveText('200.00');

  // A3: the partner is picked from the partners; its one Client ID is filled in for the person
  await pickPartner(page, a.name);
  await expect(
    page.getByRole('combobox', { name: 'Client ID' }),
    'the partner’s one Client ID is filled in',
  ).toContainText(a.cid);
  await page.locator('[data-save-new]').click();
  const record = page.locator('[data-last-saved-record]');
  await expect(record, 'the saved record is this invoice').toHaveAttribute('data-ref', number);
  const fact = (k: string) => record.locator(`[data-saved-fact="${k}"] dd`);
  await expect(fact('partner'), 'the saved record names the partner picked').toHaveText(a.name);
  await expect(fact('total'), 'the total is the total: 500').toHaveText('500.00');
  await expect(fact('cost'), 'the expense saved with it is its cost: 200').toHaveText('200.00');
  const saved = await invoice(number);
  expect(saved[0]?.partner_id, 'the database holds it under the partner picked').toBe(a.id);
  expect(Number(saved[0]?.total_sar), 'and its total is 500, never 700').toBe(500);

  // A4: the saved invoice opens to be edited; the change is the database's, and only it
  await record.locator('[data-last-saved-edit]').click();
  await page.waitForURL(/\/finance\/invoice\//);
  await hydrated(page);
  await expect(
    page.getByRole('heading', { name: `Edit invoice ${number}` }),
    'the edit screen names the invoice',
  ).toBeVisible();
  await expect(page.locator('[data-save-new]'), 'an edit has no Save + new').toHaveCount(0);
  await page.getByRole('textbox', { name: 'Total', exact: true }).fill('650');
  // V821: the line still says 500, so a total of 650 is refused in its box until the line says so too
  await page.locator('[data-save]').click();
  await expect(page.getByText('Must equal the sum of the lines'), 'the total is not the lines: refused').toBeVisible();
  expect(Number((await invoice(number))[0]?.total_sar), 'nothing was saved').toBe(500);
  await page.locator('[data-line-row]').first().getByLabel('Price').fill('650');
  await expect(page.getByText('Must equal the sum of the lines'), 'they agree again').toHaveCount(0);
  await page.locator('[data-save]').click();
  await page.waitForURL(/\/finance\?tab=ledger/);
  await expect
    .poll(async () => Number((await invoice(number))[0]?.total_sar), { message: 'the edit is saved' })
    .toBe(650);
  await expect(
    page.locator(`[data-ledger-edit="${number}"]`).first(),
    'the ledger row opens the same screen',
  ).toBeVisible({
    timeout: 45_000,
  });

  // and removed: asked for its reason, archived, brought back by Undo
  await page.locator(`[data-ledger-edit="${number}"]`).first().click();
  await page.waitForURL(/\/finance\/invoice\//);
  await hydrated(page);
  await page.locator('[data-remove-invoice]').click();
  await page.locator('[data-reason]').fill('made up: typed twice');
  await page.locator('[data-reason-save]').click();
  await page.waitForURL(/\/finance\?tab=ledger/);
  await expect
    .poll(async () => (await invoice(number))[0]?.deleted_at !== null, {
      message: 'the invoice is archived, not deleted',
    })
    .toBe(true);
  expect((await invoice(number)).length, 'the row is still there, archived').toBe(1);
  await page.getByRole('button', { name: 'Undo' }).last().click();
  await expect
    .poll(async () => (await invoice(number))[0]?.deleted_at === null, { message: 'Undo brings the invoice back' })
    .toBe(true);
});

test('a partner picked beside another partner’s Client ID saves nothing, and says which partner', async ({ page }) => {
  const admin = await makePerson({ admin: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, admin.email);
  const a = await seedPartner(page, `Made Up Entry C ${tag()}`);
  const b = await seedPartner(page, `Made Up Entry D ${tag()}`);
  const number = ref();
  // the wrong pair is sent through the same doors the form uses, in the form's order: the invoice, then the pick
  const made = await callAs(page.context(), 'finance_row_add', {
    p_table: 'invoice',
    p_fields: {
      ref: number,
      kind: 'transaction',
      status: 'Draft',
      created_on: today(),
      total_sar: 300,
      client_id: a.cid,
    },
  });
  const id = (made.body as { id: string }).id;
  const refused = await callAs(page.context(), 'finance_invoice_partner_pick', {
    p_invoice: id,
    p_partner: b.id,
    p_reason: 'made up: picked',
  });
  expect(refused.status, 'the pick is refused').toBe(400);
  expect(JSON.stringify(refused.body), 'in its own words').toContain('finance.partner_differs');
  expect((await invoice(number))[0]?.partner_id, 'the invoice is not moved under the partner picked').toBe(a.id);
});

test('phone 390: the edit screen keeps to the screen; a person who may not change the invoice gets words, not a form', async ({
  page,
  browser,
}) => {
  const admin = await makePerson({ admin: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, admin.email);
  const number = ref();
  const made = await callAs(page.context(), 'finance_row_add', {
    p_table: 'invoice',
    p_fields: { ref: number, kind: 'transaction', status: 'Draft', created_on: today(), total_sar: 300 },
  });
  const id = (made.body as { id: string }).id;
  await page.goto(`/finance/invoice/${id}`);
  await hydrated(page);
  await expect(page.locator('[data-remove-invoice]'), 'Remove is in reach on a phone').toBeVisible();
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(wide, 'nothing scrolls sideways at 390 px').toBeLessThanOrEqual(0);

  // a team member (Own) changes their own clients' entries only: this invoice is under no partner, so it is nobody's
  // own — the address answers in words, never with a form whose save would be refused
  const member = await makePerson();
  const other = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p2 = await other.newPage();
  await signIn(p2, member.email);
  await p2.goto(`/finance/invoice/${id}`);
  await expect(p2.getByText('You cannot change this invoice', { exact: false }), 'said in words').toBeVisible();
  await expect(p2.locator('[data-new-invoice]'), 'no form for a person who may not change it').toHaveCount(0);
  await other.close();
});
