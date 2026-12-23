/** Landing 94's steps, in either language: a month's report issued, corrected, and issued again. Values are made up. */
import { expect, type Page } from '@playwright/test';
import { hydrated } from './landing-32';

const REPORT = /\/reports\/[0-9a-f-]{36}$/;

/** The challenges of a draft, one line: the first is written over. */
export async function typeChallenge(page: Page, body: string) {
  const section = page.locator('[data-report-section="challenges"]');
  await section.getByRole('button').first().click();
  await page.locator('[data-edit-line] textarea').first().fill(body);
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /^(Save|حفظ)$/ })
    .click();
  await expect(section.locator('[data-report-line]')).toContainText(body);
}

export async function issue(page: Page, says?: string) {
  await page.locator('[data-report-issue]').click();
  const box = page.getByRole('alertdialog');
  if (says) await expect(box).toContainText(says);
  await box.getByRole('button', { name: /^(Issue report|إصدار التقرير)$/ }).click();
  await expect(page.locator('[data-report-issue]')).toHaveCount(0);
}

/** The last month that is over, started from the list, typed in and issued. */
export async function issuedMonth(page: Page, challenge: string): Promise<{ number: string; url: string }> {
  await hydrated(page);
  await page.getByRole('button', { name: /^(New report|تقرير جديد)$/ }).click();
  await page.getByRole('button', { name: /^(Start report|بدء التقرير)$/ }).click();
  await expect(page).toHaveURL(REPORT);
  await hydrated(page);
  await typeChallenge(page, challenge);
  await issue(page);
  await expect(page.locator('[data-report-number]')).toHaveText(/\d$/);
  return { number: (await page.locator('[data-report-number]').textContent())!, url: new URL(page.url()).pathname };
}

/** From an issued report to the draft of its next version. */
export async function correct(page: Page, reason: string) {
  const from = page.url();
  await page.locator('[data-report-correct]').click();
  await page.locator('[data-reason]').fill(reason);
  await page.locator('[data-reason-save]').click();
  await expect(page).not.toHaveURL(from);
  await expect(page.locator('[data-report-version]')).toBeVisible();
  await hydrated(page);
}
