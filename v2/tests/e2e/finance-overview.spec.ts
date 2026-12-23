/**
 * The Finance Overview (GC-5; V610, V611, V620, V612; brief section F, tests 1–3, 10, 13, 21, 22): the period's three
 * tiles each print the exact figure under a short form and the Provisional part directly under the figure; the months
 * run newest first and a month that has ended carries Close month for a person with Full on Finance — the confirm
 * names the month and says it never changes, the chip then reads "Closed" with its day, and there is no Undo; a payment
 * that lands after the close is listed under After close while the month's own figures do not move; the commissions
 * sentence and one Payments stamp are on the page; at 390 px nothing scrolls sideways and every target is 44 px.
 * Every value is made up; each test uses its own old month, so the figures are only its own.
 * Sabotage: tests/sabotage/finance.mjs "closed-month-row-takes-late-changes", "tile-profit-leaves-provisional-out",
 * "short-form-hides-its-exact-figure", "close-month-offers-an-undo", "member-can-close-a-month",
 * "commissions-sentence-missing", "two-payments-stamps".
 */
import { expect, test, type Page } from '@playwright/test';
import { oldMonth } from './support/finance-month';
import { blocksSettled } from './support/finance-blocks';
import { callAs, makePerson, signIn, sql } from './support/stack';

const hydrated = (page: Page) =>
  page.waitForFunction(() => !!document.querySelector('[data-hydrated]'), null, { timeout: 30_000 });

const addressOf = (ym: string) => `/finance?period=custom&from=${ym}-01&to=${ym}-28`;
const ref = () => `TX-9${Math.floor(Math.random() * 900000 + 100000)}`;

type Door = (fn: string, args: Record<string, unknown>) => Promise<{ id?: string }>;

async function signedInAdmin(page: Page, ym: string): Promise<Door> {
  const admin = await makePerson({ admin: true });
  // sign in on the light home page: the Overview reads the whole ledger and may take longer than the sign-in's timeout
  await signIn(page, admin.email);
  await page.goto(addressOf(ym));
  await hydrated(page);
  await blocksSettled(page);
  return async (fn, args) => {
    const r = await callAs(page.context(), fn, args);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    return r.body as { id?: string };
  };
}

/** Two paid units in the month: 1,000 with an approved cost of 600 (Final) and 500 with none yet (Provisional), and one unpaid. */
async function seed(call: Door, ym: string) {
  const a = await call('finance_row_add', {
    p_table: 'invoice',
    p_fields: {
      ref: ref(),
      kind: 'transaction',
      status: 'Fully Paid',
      created_on: `${ym}-10`,
      paid_on: `${ym}-12`,
      total_sar: 1000,
      customer_name: 'Made Up Trading Co',
    },
    p_reason: 'made up',
  });
  await call('finance_row_add', {
    p_table: 'expense_line',
    p_fields: { invoice_id: a.id, expense_type: 'Hotel', status: 'Approved', amount_sar: 600 },
    p_reason: 'made up',
  });
  await call('finance_row_add', {
    p_table: 'invoice',
    p_fields: {
      ref: ref(),
      kind: 'transaction',
      status: 'Fully Paid',
      created_on: `${ym}-11`,
      paid_on: `${ym}-13`,
      total_sar: 500,
      customer_name: 'Made Up Travel House',
    },
    p_reason: 'made up',
  });
  await call('finance_row_add', {
    p_table: 'invoice',
    p_fields: {
      ref: ref(),
      kind: 'transaction',
      status: 'Published',
      created_on: `${ym}-14`,
      total_sar: 400,
      customer_name: 'Made Up Unpaid Co',
    },
    p_reason: 'made up',
  });
}

const tile = (page: Page, kind: string) => page.locator(`[data-finance-tile="${kind}"]`);
// the app's one date format: 14 Oct 2026, a three-letter month (Sep, never Sept)
const today = () =>
  new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Riyadh', day: 'numeric', month: 'short', year: 'numeric' })
    .format(new Date())
    .replace('Sept', 'Sep');

test('desk 1440: the tiles print the exact figure and the Provisional part, the months close once with no Undo, a late payment is listed after the close', async ({
  page,
}) => {
  const ym = await oldMonth();
  await page.setViewportSize({ width: 1440, height: 900 });
  const call = await signedInAdmin(page, ym);
  await seed(call, ym);
  await page.goto(addressOf(ym));
  await hydrated(page);
  await blocksSettled(page);

  // only paid units count: 1,000 + 500 revenue, 600 cost, 400 profit — the cost-provisional unit counts in revenue
  // only, never in cost or profit (rulebook §16); the unit with no approved expense is Provisional
  await expect(tile(page, 'revenue').locator('[data-finance-figure]'), 'revenue is its short form').toContainText(
    '1.5K',
  );
  await expect(
    tile(page, 'revenue').locator('[data-finance-exact]'),
    'a short form prints its exact figure',
  ).toContainText('1,500 SAR');
  await expect(tile(page, 'cost').locator('[data-finance-figure]')).toContainText('600');
  await expect(tile(page, 'profit').locator('[data-finance-figure]')).toContainText('400');
  await expect(
    tile(page, 'revenue').locator('[data-finance-provisional]'),
    'the Provisional part sits in the tile',
  ).toContainText('of which Provisional 500 · 1 unit');
  // Landing 34: Revenue holds the Provisional amount ("of which"); Cost and Profit leave it out and say so, with the
  // same one amount — the provisional revenue
  await expect(
    tile(page, 'cost').locator('[data-finance-provisional]'),
    'cost names the Provisional amount it leaves out',
  ).toContainText('not counting Provisional 500 · 1 unit');
  await expect(
    tile(page, 'profit').locator('[data-finance-provisional]'),
    'profit keeps its Provisional part',
  ).toContainText('not counting Provisional 500 · 1 unit');
  await expect(page.locator('[data-finance-commissions]'), 'the commissions sentence is on the Overview').toHaveText(
    'Commissions paid outside Payments are not included.',
  );
  await expect(page.locator('[data-finance-stamp]'), 'one Payments stamp').toHaveCount(1);
  // the stamp is a date or, before any Payments file, words — never a dash (V622); other specs may log a file
  await expect(page.locator('[data-finance-stamp]')).toContainText('Payments · ');
  await expect(page.locator('[data-finance-stamp]')).not.toContainText('as of —');

  // the month has ended and is not closed: Close month, with a confirm that names it and says it never changes
  const row = page.locator(`[data-finance-month="${ym}-01"]`);
  await expect(row).toHaveAttribute('data-state', 'ended');
  await row.locator('[data-close-month]').click();
  const confirm = page.getByRole('alertdialog');
  await expect(confirm).toContainText('It will never change. Later news becomes a dated note.');
  await confirm.getByRole('button', { name: 'Close month' }).click();
  // the toast first: it lives a few seconds and the refreshed page can take longer than that on a busy machine
  const toast = page.locator('[data-sonner-toast]').filter({ hasText: 'closed' });
  await expect(toast, 'closing says so').toBeVisible();
  await expect(toast, 'closing has no Undo (V620)').not.toContainText('Undo');
  await expect(row).toHaveAttribute('data-state', 'closed');
  await expect(row, 'the chip reads Closed with its day').toContainText(`Closed ${today()}`);
  await expect(row.locator('[data-close-month]')).toHaveCount(0);

  // a payment that lands after the close is a dated line under the month; the month's own figures do not change
  await call('finance_row_add', {
    p_table: 'invoice',
    p_fields: {
      ref: ref(),
      kind: 'transaction',
      status: 'Fully Paid',
      created_on: `${ym}-15`,
      paid_on: new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(new Date()),
      total_sar: 300,
      customer_name: 'Made Up Late Payer',
    },
    p_reason: 'made up',
  });
  await page.goto(addressOf(ym));
  await hydrated(page);
  await blocksSettled(page);
  await expect(page.locator(`[data-finance-late-toggle="${ym}-01"]`)).toContainText('Late changes · 1');
  await page.locator(`[data-finance-late-toggle="${ym}-01"]`).click();
  const line = page.locator('[data-finance-late-line="late_paid"]');
  await expect(line).toContainText('Paid late');
  await expect(line).toContainText('+300');
  await expect(row.getByText('1,500').first(), 'the closed month keeps its figures').toBeVisible();
  await expect(tile(page, 'revenue').locator('[data-finance-exact]')).toContainText('1,500 SAR');
});

test('a member reads Finance at Own — the month, its figures and New invoice, no Close month — and a viewer reads the same month with no Close month and no New invoice (the owner, 21 and 26 Nov)', async ({
  page,
}) => {
  const ym = await oldMonth();
  const admin = await makePerson({ admin: true });
  await signIn(page, admin.email, '/');
  await seed(async (fn, args) => {
    const r = await callAs(page.context(), fn, args);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    return r.body as { id?: string };
  }, ym);
  // The owner's decision of 21 Nov (it overrules Landing 34's "members do not see Finance"): everyone sees Finance and
  // everyone adds and edits it. A Team member starts at Full: the month exists (the admin seeded it above), the member
  // reads it — the month row and the figures. Landing 56 (the owner, 26 Nov: "Own clients only" on Finance): the member
  // starts at Own — New invoice is theirs (for their own clients); closing a month asks for Full and is a manager's
  const member = await makePerson();
  await page.context().clearCookies();
  await signIn(page, member.email);
  await page.goto(addressOf(ym));
  await hydrated(page);
  await blocksSettled(page);
  await expect(page.locator('[data-state="no-access"]'), 'a member reads Finance').toHaveCount(0);
  await expect(page.locator(`[data-finance-month="${ym}-01"]`), 'the month row for a member').toHaveCount(1);
  await expect(page.locator('[data-finance-tile]'), 'figures for a member').not.toHaveCount(0);
  await expect(
    page.locator(`[data-finance-month="${ym}-01"] [data-close-month]`),
    'a member, at Own on Finance, has no Close month',
  ).toHaveCount(0);
  await expect(page.locator('[data-new-invoice-link]'), 'a member has New invoice').toHaveCount(1);

  // Only the view-only role reads without editing: a Viewer (View on Finance) sees the same month and figures, and
  // the write controls stay Full-gated — no Close month button and no New invoice link — and the write itself is
  // refused when asked for directly
  const viewer = await makePerson();
  await sql(`update core.person set role_id = (select id from core.role where key = 'viewer') where id = $1`, [
    viewer.id,
  ]);
  await page.context().clearCookies();
  await signIn(page, viewer.email);
  await page.goto(addressOf(ym));
  await hydrated(page);
  await blocksSettled(page);
  await expect(page.locator('[data-state="no-access"]'), 'a viewer reads Finance').toHaveCount(0);
  await expect(page.locator(`[data-finance-month="${ym}-01"]`), 'the month row for a viewer').toHaveCount(1);
  await expect(page.locator('[data-finance-tile]'), 'figures for a viewer').not.toHaveCount(0);
  await expect(page.locator('[data-close-month]'), 'only Full on Finance closes a month').toHaveCount(0);
  await expect(page.locator('[data-new-invoice-link]'), 'no New invoice for a View reader').toHaveCount(0);
  const write = await callAs(page.context(), 'finance_row_add', {
    p_table: 'invoice',
    p_fields: {
      ref: ref(),
      kind: 'transaction',
      status: 'Fully Paid',
      created_on: `${ym}-11`,
      paid_on: `${ym}-13`,
      total_sar: 250,
      customer_name: 'Made Up Trading Co',
    },
    p_reason: 'made up',
  });
  expect(write.status, `a viewer's own write to Finance is refused: ${JSON.stringify(write.body)}`).toBe(403);
});

test('phone 390: nothing scrolls sideways, the Provisional part is directly under its figure, every target is 44 px', async ({
  page,
}) => {
  const ym = await oldMonth();
  await page.setViewportSize({ width: 390, height: 844 });
  const call = await signedInAdmin(page, ym);
  await seed(call, ym);
  await page.goto(addressOf(ym));
  await hydrated(page);
  await blocksSettled(page);

  expect(await page.evaluate(() => document.documentElement.scrollWidth), 'no sideways scroll').toBeLessThanOrEqual(
    390,
  );
  for (const kind of ['revenue', 'cost', 'profit']) {
    const figure = await tile(page, kind).locator('[data-finance-figure]').boundingBox();
    const part = await tile(page, kind).locator('[data-finance-provisional]').boundingBox();
    expect(
      part!.y - (figure!.y + figure!.height),
      `${kind}: the Provisional part is right under its figure`,
    ).toBeLessThan(60);
    expect(part!.x + part!.width, `${kind}: nothing is clipped`).toBeLessThanOrEqual(390);
  }
  // the right edge keeps a 72 px gutter (where the floating + stood before option C): the rows stay clear of it
  const clear = await page.evaluate(() => {
    // How far the row lets its words reach — the inner edge of its padding, whatever the words are today (Landing 81
    // made them short enough to stay clear without it) — or anything in it that reaches further.
    const inner = (root: Element) => {
      const style = getComputedStyle(root);
      return root.getBoundingClientRect().right - parseFloat(style.borderRightWidth) - parseFloat(style.paddingRight);
    };
    const rightmost = (root: Element) =>
      Math.max(
        inner(root),
        ...[...root.querySelectorAll('*')]
          .filter((el) => el.children.length === 0)
          .map((el) => el.getBoundingClientRect().right),
      );
    return {
      attention: rightmost(document.querySelector('[data-finance-attention]')!),
      months: Math.max(
        ...[...document.querySelectorAll('[data-finance-month], [data-finance-month-provisional]')].map(rightmost),
      ),
    };
  });
  expect(clear.attention, 'the Needs attention row stays clear of the + button').toBeLessThanOrEqual(390 - 72);
  expect(clear.months, 'the month rows stay clear of the + button').toBeLessThanOrEqual(390 - 72);
  await expect(
    page.locator(`[data-finance-month="${ym}-01"] [data-finance-month-card]`),
    'the month is a card on a phone',
  ).toBeVisible();
  const targets = await page
    .locator('[data-finance-period] a, [data-close-month], [data-finance-late-toggle]')
    .evaluateAll((els) =>
      els
        .filter((e) => (e as HTMLElement).offsetParent !== null)
        .map((e) => ({ what: (e as HTMLElement).innerText.trim(), h: e.getBoundingClientRect().height }))
        .filter((x) => x.h < 43.5),
    );
  expect(targets, 'every target is 44 px or more').toEqual([]);
});

test('Clear on either custom date resets the period to YTD, and Apply still moves to a new custom range (CR-1594-07)', async ({
  page,
}) => {
  const ym = await oldMonth();
  await page.setViewportSize({ width: 1440, height: 900 });
  const call = await signedInAdmin(page, ym);
  await seed(call, ym);
  await page.goto(addressOf(ym));
  await hydrated(page);
  await blocksSettled(page);

  // the custom figures are only this month's: 1,500 revenue, 600 cost, 400 profit
  await expect(tile(page, 'revenue').locator('[data-finance-exact]')).toContainText('1,500 SAR');
  await expect(page.locator(`[data-finance-month="${ym}-01"]`), 'the custom month is on the page').toHaveCount(1);

  // From Clear resets the period to the default (YTD): the address, the form and the figures all leave the custom range
  const from = page.locator('[data-finance-from]');
  await from.locator('xpath=ancestor::div[@data-date-picker]').locator('[data-date-clear]').click();
  await expect(page, 'From Clear navigates to the default period').toHaveURL(/\/finance\?period=ytd$/);
  await blocksSettled(page);
  await expect(page.locator('[data-finance-period-key="ytd"]'), 'YTD is the current period').toHaveAttribute(
    'aria-current',
    'page',
  );
  await expect(page.locator('[data-finance-from]'), 'the custom date form is gone').toHaveCount(0);
  // the custom month's row is on the page while the custom period is — and leaves with it. (The exact-figure
  // element only renders when the figure has a short form, so a 0 on YTD has no [data-finance-exact] to read;
  // the month row is the deterministic proof the figures left the custom range.)
  await expect(
    page.locator(`[data-finance-month="${ym}-01"]`),
    'the custom month has left with the custom period',
  ).toHaveCount(0);

  // back on the custom range, the figures are its own again
  await page.goto(addressOf(ym));
  await hydrated(page);
  await blocksSettled(page);
  await expect(tile(page, 'revenue').locator('[data-finance-exact]')).toContainText('1,500 SAR');

  // Apply still works: new dates move the address to the new custom range and the figures follow. The dates are
  // typed as 8 digits in 2026 — the date box only parses years 2000–2099, so an old-month year would stay raw text.
  await from.focus();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('20260309');
  await page.keyboard.press('Tab');
  const to = page.locator('[data-finance-to]');
  await to.focus();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('20260328');
  await page.keyboard.press('Tab');
  await page.locator('[data-finance-apply]').click();
  await expect(page, 'Apply moves to the new custom range').toHaveURL(
    /\/finance\?period=custom&from=2026-03-09&to=2026-03-28$/,
  );
  await blocksSettled(page);
  await expect(page.locator(`[data-finance-month="${ym}-01"]`), 'the figures followed Apply').toHaveCount(0);

  // To Clear resets the period too
  await to.locator('xpath=ancestor::div[@data-date-picker]').locator('[data-date-clear]').click();
  await expect(page, 'To Clear navigates to the default period').toHaveURL(/\/finance\?period=ytd$/);
  await blocksSettled(page);
  await expect(page.locator('[data-finance-from]'), 'the custom date form is gone').toHaveCount(0);
});
