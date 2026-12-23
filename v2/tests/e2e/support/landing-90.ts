import type { Page } from '@playwright/test';
import { workbook } from '../../unit/partners/xlsx-of';

const cell = (v: string) => `<c t="inlineStr"><is><t>${v}</t></is></c>`;
/** An Excel file made in the test, chosen on the page. */
export async function chooseFile(page: Page, rows: string[][], name = 'made-up-clients.xlsx') {
  const xml = rows.map((r) => `<row>${r.map(cell).join('')}</row>`).join('');
  await page.locator('[data-load-file]').setInputFiles({
    name,
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(workbook([{ name: 'Clients', xml }])),
  });
}
export const outcomes = (page: Page) =>
  page
    .locator('[data-load-row]')
    .evaluateAll((l) => l.map((e) => `${(e as HTMLElement).dataset.loadRow} ${(e as HTMLElement).dataset.outcome}`));

/** What stands past either side of the screen: the page scrolls inside its own frame, so the document's width hides it. */
export const offSide = (page: Page) =>
  page.locator('[data-load-from-file]').evaluate((root) =>
    [...root.querySelectorAll('*')]
      .filter((e) => {
        const r = e.getBoundingClientRect();
        // a cut line ("…") is wider than its box on purpose
        return (
          r.width > 1 && !e.closest('.truncate, .sr-only, option, select') && (r.left < -1 || r.right > innerWidth + 1)
        );
      })
      .map((e) => e.outerHTML.slice(0, 80)),
  );
