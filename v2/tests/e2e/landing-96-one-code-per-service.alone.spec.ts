/**
 * Landing 96 — one live discount code per organisation per service, by clicks (V471, V781, V782). On a record a code is
 * added with the services and channels it covers; a second one for the same service is refused by name and one for
 * another service is taken. On the code's page the terms are read and changed, a taken service is refused, and a last
 * day lets a new code follow. An Undo that would bring two codes onto one service is refused in words when it is saved.
 * The page and its forms hold on a phone and read in Arabic. The database decides (CODE-05). Every value is made up.
 * Sabotage: tests/sabotage/landing-96.mjs.
 */
import { expect, test, type Page } from '@playwright/test';
import { readsArabic, withArabicOn } from './support/arabic';
import { doorOf, hydrated, personAs, signedInAs, tag, today } from './support/landing-32';
import { PHONE, sideways } from './support/landing-34';
import { callAs, sql } from './support/stack';

const DESK = { width: 1440, height: 900 };
const SHOTS = process.env.L96_SHOTS;

async function look(page: Page, name: string) {
  expect(await sideways(page), `${name} does not scroll sideways`).toBeLessThanOrEqual(0);
  if (!SHOTS) return;
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: false });
}

type Service = { id: string; name_en: string; name_ar: string };
const twoServices = () =>
  sql<Service>(
    `select id, name_en, name_ar from finance.service where active and deleted_at is null order by sort, name_en limit 2`,
  );
const later = (days: number) =>
  new Date(Date.parse(`${today()}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** Fills the Add identifier form with a code for one service. */
async function addCode(page: Page, code: string, service: string, approver: string) {
  await page.locator('[data-identifier-add]').first().click();
  const form = page.locator('[data-identifier-form]');
  await form.getByRole('combobox', { name: 'Kind' }).click();
  await page.getByRole('option', { name: 'Discount code' }).click();
  await form.getByLabel('Value').fill(code);
  const services = form.locator('[data-code-scope="services"]');
  await expect(
    services.getByRole('checkbox', { name: 'All services' }),
    'a new code covers every service',
  ).toBeChecked();
  await services.getByRole('checkbox', { name: service, exact: true }).click();
  await expect(services.getByRole('checkbox', { name: 'All services' })).not.toBeChecked();
  await form.locator('[data-code-scope="channels"]').getByRole('checkbox', { name: 'Website' }).click();
  await form.getByLabel('Reason').fill('Made-up reason');
  await expect(page.locator('[data-identifier-save]'), 'a scope waits for its discount and approver').toBeDisabled();
  await form.getByLabel('Discount %').fill('7.5');
  await form.getByRole('combobox', { name: 'Approved by' }).click();
  await page.getByRole('option', { name: approver }).first().click();
  await look(page, `add-${code.slice(0, 5)}`);
  await page.locator('[data-identifier-save]').click();
}

test('codes are added by service, a shared service is refused, and a last day lets a new code follow', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const head = await personAs('head');
  const [first, second] = await twoServices();
  const me = await signedInAs(browser, head, '/partners');
  const { page } = me;
  await hydrated(page);
  const call = doorOf(me.context);
  const made = await call('partner_create', {
    p_partner: { trade_name_en: `Made Up Codes ${tag()}`, sides: [{ side: 'client', type: 'corporate' }] },
  });
  const org = made.id!;
  const word = tag().toUpperCase();
  const [one, two, three] = [`ONE${word}`, `TWO${word}`, `THREE${word}`];
  const approver = (await sql<{ n: string }>(`select full_name_en as n from core.person where id = $1`, [head.id]))[0]!
    .n;

  await page.goto(`/partners/${org}`);
  await hydrated(page);
  await addCode(page, one, first!.name_en, approver);
  await expect(page.locator('[data-identifier-form]'), 'the first code is added').toHaveCount(0);
  await addCode(page, two, first!.name_en, approver);
  await expect(
    page.getByText(`${one} already covers one of these services on the same dates.`, { exact: false }).first(),
    'a second code for the same service is refused, naming the first',
  ).toBeVisible();
  const services = page.locator('[data-identifier-form] [data-code-scope="services"]');
  await services.getByRole('checkbox', { name: first!.name_en, exact: true }).click();
  await services.getByRole('checkbox', { name: second!.name_en, exact: true }).click();
  await page.locator('[data-identifier-save]').click();
  await expect(page.locator('[data-identifier-form]'), 'a code for another service is taken').toHaveCount(0);

  const ids = Object.fromEntries(
    (
      await sql<{ id: string; v: string }>(
        `select id, value_raw as v from partner.identifier where partner_id = $1 and kind = 'discount_code' and deleted_at is null`,
        [org],
      )
    ).map((r) => [r.v, r.id]),
  );
  expect(Object.keys(ids).sort()).toEqual([one, two].sort());

  // the code's page: its terms, and a change that takes the other's service is refused
  await page.goto(`/codes?code=${ids[two]}`);
  await hydrated(page);
  const terms = page.locator('[data-code-terms]');
  await expect(terms.locator('[data-code-terms-services]')).toHaveText(second!.name_en);
  await expect(terms.locator('[data-code-terms-channels]')).toHaveText('Website');
  await expect(terms).toContainText('7.5%');
  await expect(terms).toContainText(`approved by ${approver}`);
  await look(page, 'code-page');
  await terms.locator('[data-code-terms-change]').click();
  const form = page.locator('[data-code-terms-form]');
  await form.getByRole('checkbox', { name: 'All services' }).click();
  await form.getByRole('combobox', { name: 'Approved by' }).click();
  await page.getByRole('option', { name: approver }).first().click();
  await page.locator('[data-code-terms-save]').click();
  await expect(
    page.getByText(`${one} already covers one of these services`, { exact: false }).first(),
    'new terms cannot take a service the other code covers',
  ).toBeVisible();
  await form.getByRole('checkbox', { name: second!.name_en, exact: true }).click();
  await form.getByLabel('Discount %').fill('9');
  await page.locator('[data-code-terms-save]').click();
  await expect(form).toHaveCount(0);
  await expect(terms.locator('[data-code-terms-row]'), 'the old terms stay under the new ones').toHaveCount(2);
  await expect(terms.locator('[data-code-terms-row]').first()).toContainText('9%');

  // the first code's last day, and a new code for its service the day after
  await page.goto(`/codes?code=${ids[one]}`);
  await hydrated(page);
  await page.locator('[data-code-end]').click();
  const end = page.locator('[data-code-end-form]');
  await expect(end.locator('[data-code-end-warning]'), 'today is no past day').toHaveCount(0);
  await end.getByLabel('Last day').fill(later(-3));
  await end.getByLabel('Last day').press('Enter');
  await expect(end.locator('[data-code-end-warning]'), 'a past day says revenue can change').toContainText(
    'its revenue can change',
  );
  await look(page, 'end-past-day');
  await end.getByLabel('Last day').fill(today());
  await end.getByLabel('Last day').press('Enter');
  await expect(end.locator('[data-code-end-warning]')).toHaveCount(0);
  await page.locator('[data-code-end-form]').getByLabel('Reason').fill('Made-up: replaced');
  await page.locator('[data-code-end-save]').click();
  await expect(page.locator('[data-code-validity]'), 'the last day is on the code').toBeVisible();
  await call('identifier_add', {
    p_partner: org,
    p_kind: 'discount_code',
    p_value: three,
    p_reason: 'made up',
    p_valid_from: later(1),
    p_services: [first!.id],
    p_fee_percent: 5,
    p_approved_by: head.id,
  });

  // the Undo of that last day would bring two codes onto one service: refused when it is saved, and nothing moved
  const request = (
    await sql<{ id: string }>(
      `select q.id from audit.request q join audit.change c on c.request_id = q.id
       where c.table_name = 'partner.identifier' and c.row_id = $1 and q.label_key = 'identifier.code_ended'`,
      [ids[one]],
    )
  )[0]!.id;
  const undone = await callAs(me.context, 'undo', { p_request: request });
  expect(undone.status, 'the Undo is refused').toBe(400);
  expect(JSON.stringify(undone.body)).toContain('identifier.one_code_per_service');
  expect(
    (
      await sql<{ to: string | null }>(`select valid_to::text as to from partner.identifier where id = $1`, [ids[one]])
    )[0]!.to,
    'and the last day stays',
  ).toBe(today());
  await me.context.close();
});

test('the terms hold on a phone and read in Arabic', async ({ browser }) => {
  test.setTimeout(240_000);
  const head = await personAs('head');
  const [first] = await twoServices();
  const me = await signedInAs(browser, head, '/partners');
  const { page } = me;
  await hydrated(page);
  const call = doorOf(me.context);
  const org = await call('partner_create', {
    p_partner: { trade_name_en: `Made Up Phone ${tag()}`, sides: [{ side: 'client', type: 'corporate' }] },
  });
  const code = await call('identifier_add', {
    p_partner: org.id,
    p_kind: 'discount_code',
    p_value: `PHONE${tag()}`.toUpperCase(),
    p_reason: 'made up',
    p_services: [first!.id],
    p_fee_percent: 5,
    p_approved_by: head.id,
  });
  await page.setViewportSize(PHONE);
  await page.goto(`/codes?code=${code.id}`);
  await hydrated(page);
  await expect(page.locator('[data-code-terms-services]')).toBeVisible();
  await look(page, 'phone-en');
  await withArabicOn(head.id, 'Landing 96 in Arabic', async () => {
    await readsArabic(head.id);
    for (const [size, name] of [
      [PHONE, 'phone'],
      [DESK, 'desk'],
    ] as const) {
      await page.setViewportSize(size);
      await page.goto(`/codes?code=${code.id}`);
      await hydrated(page);
      await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
      const terms = page.locator('[data-code-terms]');
      await expect(terms.locator('[data-code-terms-services]')).toHaveText(first!.name_ar);
      await expect(terms.locator('[data-code-terms-channels]')).toHaveText('كل القنوات');
      await terms.scrollIntoViewIfNeeded();
      await look(page, `${name}-ar`);
      await terms.locator('[data-code-terms-change]').click();
      const form = page.locator('[data-code-terms-form]');
      await expect(form.getByRole('checkbox', { name: 'الموقع الإلكتروني' })).toBeVisible();
      await look(page, `${name}-ar-form`);
      await page.keyboard.press('Escape');
      await expect(form).toHaveCount(0);
    }
  });
  await me.context.close();
});
