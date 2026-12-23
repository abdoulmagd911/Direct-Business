/**
 * Landing 67 — the Finance reading screens (the fix plan of 2 Dec 2026: A6, A7, A8, A9), by pressing the screen.
 *   A6  the Ledger's Client ID filter: Apply narrows the ledger to that client, the address keeps the Ledger tab (so a
 *       refresh opens the same view, not Overview), and text with no digit in it is said under the box, not applied;
 *   A7  "Is it counted?" under the ledger adds up the same view, and says so;
 *   A8  the table by partner is headed "Income by partner";
 *   A9  Settings → Finance names the two import columns in words, not by their raw field names.
 * Every value is made up. Sabotage: tests/sabotage/landing-67-e2e.mjs.
 */
import { expect, test, type Page } from '@playwright/test';
import { openFinanceTab } from './support/finance-blocks';
import { callAs, makePerson, signIn } from './support/stack';

const hydrated = (page: Page) =>
  page.waitForFunction(() => !!document.querySelector('[data-hydrated]'), null, { timeout: 30_000 });
const tag = () => Math.random().toString(36).slice(2, 8);
const clientId = () => `9967${Math.floor(Math.random() * 900000 + 100000)}`;
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(new Date());

test.describe.configure({ timeout: 180_000 });

test('the Client ID filter narrows the ledger and the table under it, keeps its tab, and refuses words', async ({
  page,
}) => {
  const admin = await makePerson({ admin: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, admin.email);
  const call = (fn: string, args: Record<string, unknown>) => callAs(page.context(), fn, args);
  const seed = async (name: string) => {
    const made = await call('partner_create', {
      p_partner: { trade_name_en: name, sides: [{ side: 'client', type: 'corporate' }] },
    });
    const id = (made.body as { id: string }).id;
    const cid = clientId();
    await call('identifier_add', {
      p_partner: id,
      p_kind: 'payments_client_id',
      p_value: cid,
      p_reason: 'made up',
      p_subkind: 'prepaid',
    });
    return { id, cid, name };
  };
  const a = await seed(`Made Up Reading A ${tag()}`);
  const b = await seed(`Made Up Reading B ${tag()}`);
  const t = tag().toUpperCase();
  // odd amounts, so a figure on the screen can only be this test's: A paid 517 and a draft of 313; B paid 929
  for (const [ref, cid, total, status] of [
    [`TEST-67A1-${t}`, a.cid, 517, 'Fully Paid'],
    [`TEST-67A2-${t}`, a.cid, 313, 'Draft'],
    [`TEST-67B1-${t}`, b.cid, 929, 'Fully Paid'],
  ] as const)
    await call('finance_row_add', {
      p_table: 'invoice',
      p_fields: {
        ref,
        kind: 'transaction',
        status,
        created_on: today(),
        paid_on: today(),
        total_sar: total,
        client_id: cid,
      },
    });

  await page.goto('/finance?tab=ledger');
  await hydrated(page);
  const ledger = page.locator('[data-finance-ledger-section]');
  const counted = page.locator('[data-counted-table]');
  const revenue = ledger.locator('[data-finance-ledger-total="revenue"]');
  await expect(revenue, 'the ledger has answered').toBeVisible({ timeout: 45_000 });
  // A8: the table by partner
  await expect(
    page.locator('[data-finance-by-company]'),
    'the table by partner is headed Income by partner',
  ).toContainText('Income by partner');
  await expect(counted, 'with no filter the table under the ledger is the whole ledger’s').not.toHaveAttribute(
    'data-counted-filtered',
    '',
  );

  // A6: words are not a Client ID — said under the box, nothing applied
  await page.locator('[data-finance-filter-client]').fill('abc');
  await page.locator('[data-finance-filter-apply]').click();
  await expect(page.locator('[data-finance-filter-client-problem]'), 'words are refused under the box').toHaveText(
    'A Client ID is a number',
  );
  expect(new URL(page.url()).searchParams.get('client'), 'and nothing is applied').toBeNull();

  // A6: partner A's Client ID narrows the ledger to A, and the address keeps the Ledger tab
  await page.locator('[data-finance-filter-client]').fill(a.cid);
  await page.locator('[data-finance-filter-apply]').click();
  // the Client ID first: the address was already on the Ledger tab before Apply, so the tab is read once it has moved
  await expect(page, 'the address carries the Client ID').toHaveURL(new RegExp(`[?&]client=${a.cid}`));
  await expect(page, 'the address keeps the Ledger tab').toHaveURL(/[?&]tab=ledger/);
  await expect(revenue, 'the ledger adds up that client only: 517').toContainText('517');
  await expect(ledger, 'the other client’s row is not listed').not.toContainText(`TEST-67B1-${t}`);
  // A7: the table under the ledger adds up the same view
  await expect(counted, 'the table under the ledger says it is the same view').toHaveAttribute(
    'data-counted-filtered',
    '',
  );
  const year = counted.locator('[data-counted-year]').first();
  await expect(
    year.locator('[data-counted-cell="counted"]'),
    'the table under the ledger adds up the same view: 517 counted',
  ).toContainText('517');
  await expect(
    year.locator('[data-counted-cell="not-counted"]'),
    'and that client’s draft as not counted: 313',
  ).toContainText('313');
  await expect(counted, 'nothing of the other client is in it').not.toContainText('929');

  // a refresh opens the same view: the Ledger tab, the same filter
  await page.reload();
  await hydrated(page);
  await expect(page.locator('[data-finance-tab-panel="ledger"]'), 'a refresh opens the Ledger tab again').toBeVisible();
  await expect(page.locator('[data-finance-filter-client]'), 'with the Client ID still in its box').toHaveValue(a.cid);
  await expect(revenue, 'and the same figures').toContainText('517', { timeout: 45_000 });

  // Clear: every client again, still on the Ledger tab
  await page.locator('[data-finance-filter-clear]').click();
  await expect(page, 'Clear takes the Client ID out of the address').not.toHaveURL(/[?&]client=/);
  await expect(page, 'Clear keeps the Ledger tab').toHaveURL(/[?&]tab=ledger/);
  await expect(counted, 'and the table under it is the whole ledger’s again').not.toHaveAttribute(
    'data-counted-filtered',
    '',
  );
  await openFinanceTab(page, 'Ledger');
});

test('Settings → Finance names the import columns in words', async ({ page }) => {
  const admin = await makePerson({ admin: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, admin.email);
  await page.goto('/settings/finance');
  await hydrated(page);
  const main = page.locator('main');
  await expect(main.getByText('Monthly invoice (yes or no)', { exact: true }).first(), 'named in words').toBeVisible({
    timeout: 45_000,
  });
  await expect(main.getByText('Monthly invoice no.', { exact: true }).first()).toBeVisible();
  await expect(main.getByText('is_consolidated', { exact: true }), 'no raw field name on the page').toHaveCount(0);
  await expect(main.getByText('consolidated_proforma_id', { exact: true })).toHaveCount(0);
});
