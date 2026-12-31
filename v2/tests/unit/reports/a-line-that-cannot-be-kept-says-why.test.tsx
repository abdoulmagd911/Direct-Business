// @vitest-environment jsdom
/**
 * V895 — in a report's typed list nothing typed is left out while the page says "saved": a line with a day, a person or
 * Solved and no words, one whose words were taken out, and a day that cannot be read are each said at their box, and
 * nothing is saved. A line nobody touched is left out. Every value is made up.
 * Sabotages: tests/sabotage/phone-walk-faults.mjs.
 */
import { NextIntlClientProvider } from 'next-intl';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import { LinesDialog } from '../../../src/modules/reports/screens/LinesDialog';
import type { Line } from '../../../src/modules/reports/types';

const saved = vi.hoisted(() =>
  vi.fn<(...sent: unknown[]) => Promise<{ id: string }>>(() => Promise.resolve({ id: 'r1' })),
);
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: () => {}, push: () => {} }),
  usePathname: () => '/',
}));
vi.mock('../../../src/modules/reports/save', () => ({ saveLines: saved }));

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  saved.mockClear();
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const line = (l: Partial<Line>): Line => ({ id: null, body: '', person_id: null, on: null, open: true, ...l });
const draw = (lines: Line[], locale: 'en' | 'ar' = 'en') =>
  act(() =>
    root.render(
      <NextIntlClientProvider locale={locale} messages={locale === 'ar' ? ar : en} timeZone="Asia/Riyadh">
        <LinesDialog
          report={{ id: 'r1', version: 1 } as never}
          section={{ id: 's1', type: 'challenges' } as never}
          name="Challenges"
          lines={lines}
          people={[]}
          names={{}}
          onClose={() => {}}
        />
      </NextIntlClientProvider>,
    ),
  );
const box = () => document.querySelector('[role="dialog"]')!;
const save = async (word: string = en.common.save) => {
  await act(async () => {
    [...box().querySelectorAll('button')].find((b) => b.textContent === word)!.click();
  });
};
const says = () => [...box().querySelectorAll('[role="alert"]')].map((x) => x.textContent);
const write = (input: HTMLInputElement | HTMLTextAreaElement, value: string) =>
  act(() => {
    const kind = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement;
    Object.getOwnPropertyDescriptor(kind.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
const words = en.pages.numberedReports;

describe('a typed list of a report', () => {
  it.each([
    ['a day', { on: '2026-12-20' }],
    ['a person', { person_id: 'p1' }],
    ['Solved', { open: false }],
    ['its words taken out', { id: 'l1' }],
  ])('a line with %s and no words is not saved, and says so', async (_what, l) => {
    draw([line({ id: 'l0', body: 'Made up' }), line(l)]);
    expect(says(), 'nothing is said before Save').toEqual([]);
    await save();
    expect(saved).not.toHaveBeenCalled();
    expect(says()).toEqual([words.lineNeedsWords]);
  });

  it('a day that cannot be read is not saved, and says how to write one', async () => {
    draw([line({ body: 'Made up' })]);
    write(box().querySelector('input')!, 'next week');
    await save();
    expect(saved).not.toHaveBeenCalled();
    expect(says()).toEqual([words.notADay]);
    const day = box().querySelector('input')!;
    expect(document.getElementById(day.getAttribute('aria-describedby')!.split(' ').at(-1)!)?.textContent).toBe(
      words.notADay,
    );
  });

  it('says it in Arabic', async () => {
    draw([line({ on: '2026-12-20' })], 'ar');
    await save(ar.common.save);
    expect(says()).toEqual([ar.pages.numberedReports.lineNeedsWords]);
  });

  it('saves the rest, without a line nobody touched', async () => {
    draw([line({ body: 'Made up', on: '2026-12-20' }), line({})]);
    await save();
    expect(says()).toEqual([]);
    expect(saved).toHaveBeenCalledTimes(1);
    expect(saved.mock.calls[0]![2]).toEqual([line({ body: 'Made up', on: '2026-12-20' })]);
  });
});
