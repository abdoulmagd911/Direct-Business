// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { PastWorkGrid } from '@/ui/grid/PastWorkGrid';
import { readPastedTable } from '@/ui/grid/paste';
import { guessMapping, keyToKeep, readRows, TITLE_MAX, type BackfillRequest } from '@/ui/grid/rows';
import { excelPaste, LABELS, SOURCE, STATUSES, TODAY } from './grid-tools';

/**
 * A long title in a paste of past work (V866). The key of a row holds its title, and the database keeps 300 letters
 * of a key: one title over about 200 refused the whole paste, unexplained. Made-up rows.
 * Sabotages: `grid-a-long-title-makes-a-key-the-database-refuses`, `grid-a-title-over-the-limit-is-called-ready`,
 * `grid-two-long-titles-that-end-differently-are-one-row` (tests/sabotage/grid.mjs).
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const letters = (n: number, end = '') => 'م'.repeat(n - end.length) + end;
const sheet = (...titles: string[]) =>
  excelPaste([['Title', 'Date', 'Status'], ...titles.map((t) => [t, '01/09/2026', 'Done'])]);
const read = (...titles: string[]) => {
  const table = readPastedTable(sheet(...titles));
  return readRows(table, {
    mode: 'tasks',
    mapping: guessMapping(table),
    today: TODAY,
    choices: STATUSES,
    organisations: new Map(),
  });
};

describe('V866 — a long title in a paste', () => {
  it('gives a title of any allowed length a key the database can keep', () => {
    for (const n of [10, 200, 273, TITLE_MAX]) {
      const [row] = read(letters(n));
      expect(row!.problems, `${n} letters`).toEqual([]);
      expect([...row!.key].length, `${n} letters`).toBeLessThanOrEqual(300);
    }
    // letters outside the basic plane count once, as the database counts them, and are never cut in two
    const [row] = read('😀'.repeat(TITLE_MAX));
    expect(row!.problems).toEqual([]);
    expect([...row!.key].length).toBeLessThanOrEqual(300);
    expect(row!.key).not.toMatch(/\p{Surrogate}/u);
  });

  it('two long titles that differ only at the end stay two rows, and the same one twice is still found', () => {
    const rows = read(letters(290, 'a'), letters(290, 'b'), letters(290, 'a'));
    expect(rows.map((r) => r.problems)).toEqual([[], [], ['repeated']]);
  });

  it('leaves a key that fits as it was, so a row saved before is still known', () => {
    expect(keyToKeep('x'.repeat(300))).toBe('x'.repeat(300));
    expect(read('Sent the offer')[0]!.key).toBe('["tasks","","sent the offer","2026-09-01","done",""]');
  });

  it('says by how many letters a title is too long, on its line, and saves the others', async () => {
    const host = document.body.appendChild(document.createElement('div'));
    const root = createRoot(host);
    const save = vi.fn<(r: BackfillRequest) => Promise<{ requestId: string }>>(async () => ({
      requestId: 'req-t-0001',
    }));
    act(() =>
      root.render(
        <PastWorkGrid
          mode="tasks"
          choices={STATUSES}
          defaultKind="done"
          lang="en"
          labels={LABELS}
          today={TODAY}
          source={SOURCE}
          resolveOrganisations={async () => new Map()}
          save={save}
          undo={async () => {}}
        />,
      ),
    );
    const area = host.querySelector<HTMLTextAreaElement>('[data-past-work-paste]')!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(
        area,
        sheet(letters(273), letters(TITLE_MAX + 12)),
      );
      area.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => new Promise((r) => setTimeout(r, 0)));
    const long = host.querySelector('[data-line="3"]');
    expect(long?.textContent).toContain('Title too long by 12 letters (300 at most)');
    act(() => host.querySelector<HTMLButtonElement>('[data-past-work-save]')!.click());
    await act(async () => new Promise((r) => setTimeout(r, 0)));
    expect(save.mock.calls[0]![0].rows.map((r) => r.title.length)).toEqual([273]);
    act(() => root.unmount());
    host.remove();
  });
});
