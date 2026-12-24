/**
 * Landing 66 — partner records and the discount codes page, on the real stack (the review of 2 Dec):
 *   F-05  an organisation named "… Company" opens in Edit with Save on, and a change to it is saved;
 *   F-06  a side's tier is taken off again through "None";
 *   F-04  removing the primary contact says what follows, and the contact that stays is primary;
 *   F-01  the list's sort is in the address and is still there after going into a record and Back;
 *   F-07  a supplier's record says "Supplier files";
 *   F-10, F-12  a code's page opens its invoices in the Finance Ledger, each use's invoice number is a link, and a use
 *         says why it was recorded and by whom.
 * The database decides (CON-01, SIDE-03, CODE-04). Every value is made up.
 * Sabotages: tests/sabotage/landing-66-e2e.mjs.
 */
import { expect, test } from '@playwright/test';
import { sql } from './support/stack';
import { doorOf, hydrated, personAs, signedInAs, tag, today } from './support/landing-32';

/** A made-up tier on the Partner side, there for every run (a list entry is settings data, never real). */
async function madeUpTier() {
  await sql(
    `insert into partner.side_tier (side, key, name_en, name_ar, sort, active)
     select 'client', 'madeup_tier_66', 'Made Up Tier 66', 'فئة تجريبية 66', 966, true
     where not exists (select 1 from partner.side_tier where side = 'client' and key = 'madeup_tier_66')`,
  );
}

test('a partner named "… Company" is edited, its tier comes off, and removing its primary contact leaves one', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  await madeUpTier();
  const manager = await personAs('manager');
  const name = `Made Up Seed Company ${tag()}`;
  const me = await signedInAs(browser, manager, '/partners');
  await hydrated(me.page);
  const call = doorOf(me.context);
  const made = await call('partner_create', {
    p_partner: { trade_name_en: name, sides: [{ side: 'client', type: 'corporate', tier: 'madeup_tier_66' }] },
  });
  const id = made.id!;
  const first = `Made Up First ${tag()}`;
  const second = `Made Up Second ${tag()}`;
  await call('contact_save', { p_partner: id, p_id: null, p_values: { name_en: first, is_primary: true } });
  await call('contact_save', { p_partner: id, p_id: null, p_values: { name_en: second } });

  await me.page.goto(`/partners/${id}`);
  await hydrated(me.page);
  await expect(me.page.getByRole('heading', { name }).first()).toBeVisible();

  // F-05: Edit opens with Save on, says nothing against the name, and saves a change
  await me.page.locator('[data-partner-edit]').click();
  const form = me.page.locator('[data-partner-edit-form]');
  await expect(form).toBeVisible();
  await expect(me.page.locator('[data-partner-edit-save]'), 'Save is on for a name with "Company" in it').toBeEnabled();
  await expect(form, 'the name is not called a word the app never says').not.toContainText('never says');
  await form.getByLabel('City').fill('Made Up City');
  await me.page.locator('[data-partner-edit-save]').click();
  await expect(form, 'the save went through and the dialog closed').toHaveCount(0);
  const saved = await call<{ city?: string | null }>('partner', { p_id: id });
  expect(saved.city, 'the change is saved on the record').toBe('Made Up City');

  // F-06: the tier comes off through "None"
  await expect(me.page.getByText('Made Up Tier 66').first(), 'the side starts with its tier').toBeVisible();
  await me.page.locator('[data-partner-more]').click();
  await me.page.locator('[data-side-edit="client"]').click();
  const side = me.page.locator('[data-side-form="client"]');
  await expect(side).toBeVisible();
  await side.getByRole('combobox', { name: 'Tier' }).click();
  await me.page.getByRole('option', { name: 'None', exact: true }).click();
  await me.page.locator('[data-side-save]').click();
  await expect(side, 'the tier change is saved').toHaveCount(0);
  await expect(me.page.getByText('Made Up Tier 66'), 'the tier is off the record').toHaveCount(0);

  // F-04: removing the primary contact says what follows, and the one that stays is primary
  const firstRow = me.page.locator('[data-contact]').filter({ hasText: first });
  await expect(firstRow, 'the first contact is the primary one').toContainText('Primary contact');
  await firstRow.locator('[data-contact-menu]').click();
  await me.page.getByRole('menuitem', { name: 'Remove' }).click();
  const confirm = me.page.getByRole('alertdialog');
  await expect(confirm, 'the confirmation says what follows').toContainText('becomes the primary one');
  await confirm.locator('[data-confirm-action]').click();
  await expect(me.page.locator('[data-contact]').filter({ hasText: first }), 'the contact is removed').toHaveCount(0);
  await expect(
    me.page.locator('[data-contact]').filter({ hasText: second }),
    'the contact that stays is the primary one',
  ).toContainText('Primary contact');
  await me.context.close();
});

test('the list keeps its sort in the address, through a record and Back; a supplier says Supplier files', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const manager = await personAs('manager');
  const me = await signedInAs(browser, manager, '/partners');
  await hydrated(me.page);
  const call = doorOf(me.context);
  const word = `Sortkeep${tag()}`;
  for (const n of ['Alpha', 'Beta'])
    await call('partner_create', {
      p_partner: { trade_name_en: `Made Up ${word} ${n}`, sides: [{ side: 'client', type: 'corporate' }] },
    });
  const supplier = await call('partner_create', {
    p_partner: { trade_name_en: `Made Up ${word} Supplier`, sides: [{ side: 'supplier_partner', type: 'supplier' }] },
  });

  // F-01: sort, go into a record, come Back — the sort is still on
  await me.page.goto(`/partners?q=${word}`);
  await hydrated(me.page);
  await expect(me.page.locator('[data-partners-rows]')).toBeVisible();
  const nameHeader = me.page.locator('th').filter({ hasText: 'Organisation' }).first().getByRole('button');
  await nameHeader.click();
  await expect(me.page, 'the sort is written into the address').toHaveURL(/[?&]sort=trade_name_en/);
  const sorted = await me.page.locator('th[aria-sort]').first().getAttribute('aria-sort');
  await me.page.getByText(`Made Up ${word} Alpha`).first().click();
  await expect(me.page).toHaveURL(/\/partners\/[0-9a-f-]{36}/);
  await hydrated(me.page);
  await me.page.goBack();
  await expect(me.page, 'Back returns to the sorted address').toHaveURL(/[?&]sort=trade_name_en/);
  await expect(me.page.locator('th[aria-sort]').first(), 'and the column is still sorted the same way').toHaveAttribute(
    'aria-sort',
    sorted!,
  );
  await expect(me.page, 'the search is still there too').toHaveURL(new RegExp(`[?&]q=${word}`));

  // F-07: a supplier's record names its files as a supplier's
  await me.page.goto(`/suppliers/${supplier.id!}`);
  await hydrated(me.page);
  await expect(me.page.locator('[data-partner-files]'), 'a supplier record says Supplier files').toContainText(
    'Supplier files',
  );
  await expect(me.page.locator('[data-partner-files]')).not.toContainText('Partner files');
  await me.context.close();
});

test('a code’s page links to its invoices in Finance and says why a use was recorded', async ({ browser }) => {
  test.setTimeout(240_000);
  const head = await personAs('head');
  const me = await signedInAs(browser, head, '/codes');
  await hydrated(me.page);
  const call = doorOf(me.context);
  const text = `MADEUP${tag().toUpperCase()}`;
  const org = await call('partner_create', {
    p_partner: { trade_name_en: `Made Up Code Org ${tag()}`, sides: [{ side: 'client', type: 'corporate' }] },
  });
  const code = await call('identifier_add', {
    p_partner: org.id!,
    p_kind: 'discount_code',
    p_value: text,
    p_reason: 'made up',
  });
  const ref = `9966${Math.floor(Math.random() * 900000 + 100000)}`;
  const day = today();
  await call('finance_row_add', {
    p_table: 'invoice',
    p_fields: {
      ref,
      kind: 'transaction',
      status: 'Fully Paid',
      created_on: day,
      total_sar: 400,
      customer_name: 'Made Up Code Org',
    },
    p_reason: 'made up',
  });
  await call('code_use_add', {
    p_code: code.id!,
    p_invoice_ref: ref,
    p_discount: 40,
    p_source: 'manual',
    p_reason: 'made up: the client asked by phone',
  });

  await me.page.goto(`/codes?code=${code.id!}`);
  await hydrated(me.page);
  await expect(me.page.locator('[data-codes-detail]')).toBeVisible();

  // F-12: the use says why it was recorded, and its invoice number is a link to that day in the Ledger
  const use = me.page.locator('[data-code-use]').first();
  await expect(use.locator('[data-code-reason]'), 'the use says why it was recorded').toContainText(
    'made up: the client asked by phone',
  );
  const invoice = use.locator('[data-code-invoice-link]');
  await expect(invoice, 'the invoice number is a link').toHaveText(ref);
  await expect(invoice).toHaveAttribute(
    'href',
    new RegExp(`/finance\\?period=custom&from=${day}&to=${day}#finance-ledger`),
  );

  // F-10: the page's link opens the Ledger tab filtered to the code
  const link = me.page.locator('[data-code-finance-link]');
  await expect(link).toHaveAttribute('href', new RegExp(`code=${text}&tab=ledger#finance-ledger$`));
  await link.click();
  await expect(me.page, 'the Ledger tab opens').toHaveURL(/tab=ledger/);
  await hydrated(me.page);
  await expect(me.page.locator('#finance-ledger'), 'on the Ledger itself, not the Overview').toBeVisible();

  // V820: an invoice that only carries the code counts too, once, with no discount known and no use to remove; the
  // code's page and the list say the same (in Arabic too: landing-100-arabic.alone.spec.ts)
  await call('finance_row_add', {
    p_table: 'invoice',
    p_fields: {
      ref: `${ref}7`,
      kind: 'transaction',
      status: 'Fully Paid',
      created_on: day,
      total_sar: 250,
      customer_name: 'Made Up Code Org',
      discount_code: text.toLowerCase(),
    },
    p_reason: 'made up',
  });
  await me.page.goto(`/codes?code=${code.id!}`);
  await hydrated(me.page);
  await expect(me.page.locator('[data-code-use]'), 'both invoices are listed').toHaveCount(2);
  await expect(me.page.locator('[data-code-totals]'), '400 and 250 are collected').toContainText('650');
  const carried = me.page.locator('[data-code-use]').filter({ hasText: `${ref}7` });
  await expect(carried, 'the one that only carries it is counted').toHaveAttribute('data-counted', 'true');
  await expect(carried.getByRole('button', { name: 'Remove' }), 'with no use to remove').toHaveCount(0);
  await me.page.goto('/codes');
  await hydrated(me.page);
  await expect(me.page.locator('tr, li').filter({ hasText: text }).first(), 'the list says the same 650').toContainText(
    '650',
  );

  // V843: a colleague with Discount codes and no Finance sees both uses and the code, and no money in the list or on it
  const other = await personAs('head');
  await sql(
    `insert into core.person_page_level (person_id, page_key, level, reason, created_by)
     values ($1, 'finance', 'none', 'Made up: no Finance', $1)`,
    [other.id],
  );
  const them = await signedInAs(browser, other, '/codes');
  await hydrated(them.page);
  const line = them.page.locator('tr, li').filter({ hasText: text }).first();
  await expect(line, 'the code is listed').toBeVisible();
  await expect(line, 'without its 650').not.toContainText('650');
  await them.page.goto(`/codes?code=${code.id!}`);
  await hydrated(them.page);
  await expect(them.page.locator('[data-code-use]'), 'the same two invoices').toHaveCount(2);
  const figures = async (page: typeof me.page) => {
    const words = await page.locator('[data-codes-page]').innerText();
    return [650, 400, 250].filter((n) => new RegExp(`(?<![\\d.,])${n}(\\.00)?(?![\\d.,])`).test(words));
  };
  await me.page.goto(`/codes?code=${code.id!}`);
  await hydrated(me.page);
  await expect(me.page.locator('[data-code-use]')).toHaveCount(2);
  expect(await figures(me.page), 'with Finance: 650 in all, 400 and 250').toEqual([650, 400, 250]);
  expect(await figures(them.page), 'without Finance: none of them').toEqual([]);
  await them.context.close();

  // nothing scrolls sideways on a phone
  await me.page.setViewportSize({ width: 375, height: 800 });
  await me.page.goto(`/codes?code=${code.id!}`);
  await hydrated(me.page);
  const wider = await me.page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(wider, 'the code page does not scroll sideways at 375 px').toBeLessThanOrEqual(1);
  await me.context.close();
});
