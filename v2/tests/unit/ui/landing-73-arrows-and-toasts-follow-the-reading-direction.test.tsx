// @vitest-environment jsdom
/**
 * Landing 73 — phone and right-to-left (the November review, R42): "arrow keys in tabs and the date picker do not
 * flip in Arabic; toasts use a physical bottom-right corner". All three were found already fixed on today's code,
 * with no test holding them; these tests hold them.
 *  1. A tab row: in Arabic the next tab is on the left, so the left arrow moves on and the right arrow moves back;
 *     in English the other way round; Home and End are the first and the last tab either way.
 *  2. The date box's calendar: in Arabic the week runs right to left, so the left arrow is the next day; up and down
 *     are a week either way.
 *  3. Toasts sit at the end of the foot of the screen: bottom-right in English, bottom-left in Arabic, and read in
 *     the language's own direction.
 *  4. A choice box and a menu lie the way the page reads: right to left in Arabic, closed and open (V728).
 * The test DOM does not hand the page's direction down to its children as a browser does, so one stylesheet line
 * stands in for the browser's own rule. Every value is made up. Sabotages: tests/sabotage/landing-73.mjs.
 */
import { NextIntlClientProvider } from 'next-intl';
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
(globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
Element.prototype.scrollIntoView = () => {};

const { toaster } = vi.hoisted(() => ({ toaster: { props: null as Record<string, unknown> | null } }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
  usePathname: () => '/my-day',
}));
vi.mock('sonner', () => ({
  Toaster: (props: Record<string, unknown>) => {
    toaster.props = props;
    return null;
  },
  toast: Object.assign(() => 't1', { getToasts: () => [] }),
}));

const { Tabs } = await import('../../../src/ui/Tabs');
const { DatePicker } = await import('../../../src/ui/DatePicker');
const { Toaster } = await import('../../../src/ui/Toast');
const { DirectionProvider } = await import('../../../src/ui/Direction');
const { Select } = await import('../../../src/ui/Select');
const { Menu, MenuContent, MenuItem, MenuTrigger } = await import('../../../src/ui/Menu');

beforeAll(() => {
  // what every browser does by itself: the direction of the page reaches each element on it
  const rule = document.createElement('style');
  rule.textContent = '[dir="rtl"], [dir="rtl"] * { direction: rtl }';
  document.head.appendChild(rule);
});

let root: Root | null = null;
let host: HTMLElement | null = null;
function draw(node: ReactNode, locale: 'en' | 'ar') {
  document.documentElement.setAttribute('dir', locale === 'ar' ? 'rtl' : 'ltr');
  document.documentElement.setAttribute('lang', locale);
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() =>
    root!.render(
      <NextIntlClientProvider locale={locale} messages={locale === 'ar' ? ar : en} timeZone="Asia/Riyadh">
        <DirectionProvider dir={locale === 'ar' ? 'rtl' : 'ltr'}>{node}</DirectionProvider>
      </NextIntlClientProvider>,
    ),
  );
  return host;
}
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
  document.body.innerHTML = '';
  document.documentElement.removeAttribute('dir');
  toaster.props = null;
});

const press = (el: Element, key: string) =>
  act(() => {
    el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  });

const TABS = [
  { value: 'one', label: 'One' },
  { value: 'two', label: 'Two' },
  { value: 'three', label: 'Three' },
];
/** The tab row with `open` open; what a key pressed on the open tab asks for. */
function tabAsks(locale: 'en' | 'ar', open: string, key: string): string | undefined {
  const asked: string[] = [];
  draw(<Tabs tabs={TABS} value={open} onValueChange={(v) => asked.push(v)} label="Made-up tabs" />, locale);
  press(host!.querySelector('[role="tab"][aria-selected="true"]')!, key);
  const said = asked[0];
  act(() => root?.unmount());
  host?.remove();
  return said;
}

/** The date box's calendar open on 14 Oct 2026; the day that holds the keyboard after a key. */
function dayAfter(locale: 'en' | 'ar', key: string): string | null {
  draw(<DatePicker value="2026-10-14" onChange={() => {}} chips="none" />, locale);
  act(() => (document.querySelector('[data-date-calendar]') as HTMLElement).click());
  const grid = document.querySelector('[role="grid"]')!;
  const held = () => [...grid.querySelectorAll<HTMLElement>('[role="gridcell"]')].find((b) => b.tabIndex === 0);
  press(held()!, key);
  const day = held()?.textContent ?? null;
  act(() => root?.unmount());
  host?.remove();
  document.body.innerHTML = '';
  return day;
}

describe('Landing 73 · arrows and toasts follow the reading direction (R42)', () => {
  it('a tab row: in Arabic the next tab is on the left, in English on the right; Home and End either way', () => {
    expect(tabAsks('en', 'two', 'ArrowRight'), 'English: right moves on').toBe('three');
    expect(tabAsks('en', 'two', 'ArrowLeft'), 'English: left moves back').toBe('one');
    expect(tabAsks('ar', 'two', 'ArrowLeft'), 'in Arabic the next tab is on the left').toBe('three');
    expect(tabAsks('ar', 'two', 'ArrowRight'), 'and the right arrow moves back').toBe('one');
    // past the last tab comes the first, in the row's own direction
    expect(tabAsks('ar', 'three', 'ArrowLeft'), 'Arabic: past the last is the first').toBe('one');
    expect(tabAsks('en', 'three', 'ArrowRight'), 'English: past the last is the first').toBe('one');
    for (const locale of ['en', 'ar'] as const) {
      expect(tabAsks(locale, 'two', 'Home'), `${locale}: Home`).toBe('one');
      expect(tabAsks(locale, 'two', 'End'), `${locale}: End`).toBe('three');
      expect(tabAsks(locale, 'two', 'a'), `${locale}: any other key asks for nothing`).toBeUndefined();
    }
  });

  it("the date box's calendar: in Arabic the week runs right to left, so the left arrow is the next day", () => {
    expect(dayAfter('en', 'ArrowRight'), 'English: right is the next day').toBe('15');
    expect(dayAfter('en', 'ArrowLeft'), 'English: left is the day before').toBe('13');
    expect(dayAfter('ar', 'ArrowLeft'), 'in Arabic the week runs right to left: left is the next day').toBe('15');
    expect(dayAfter('ar', 'ArrowRight'), 'and right is the day before').toBe('13');
    for (const locale of ['en', 'ar'] as const) {
      expect(dayAfter(locale, 'ArrowDown'), `${locale}: down is a week on`).toBe('21');
      expect(dayAfter(locale, 'ArrowUp'), `${locale}: up is a week back`).toBe('7');
    }
  });

  it("toasts sit at the end of the screen's foot: bottom-right in English, bottom-left in Arabic", () => {
    draw(<Toaster />, 'en');
    expect(toaster.props, 'the English corner').toMatchObject({ position: 'bottom-right', dir: 'ltr' });
    act(() => root?.unmount());
    draw(<Toaster />, 'ar');
    expect(toaster.props?.position, "the toasts' corner in Arabic").toBe('bottom-left');
    expect(toaster.props?.dir, 'and they read right to left').toBe('rtl');
  });

  it('a choice box and a menu lie the way the page reads: right to left in Arabic, left to right in English', () => {
    const options = [{ value: 'a', label: 'Made-up choice' }];
    for (const [locale, dir] of [
      ['ar', 'rtl'],
      ['en', 'ltr'],
    ] as const) {
      draw(<Select value="a" onValueChange={() => {}} options={options} aria-label="Made-up box" />, locale);
      const box = host!.querySelector('[role="combobox"]')!;
      expect(box.getAttribute('dir'), `${locale}: the choice box`).toBe(dir);
      press(box, 'Enter');
      expect(document.querySelector('[role="listbox"]')?.getAttribute('dir'), `${locale}: its open list`).toBe(dir);
      act(() => root?.unmount());
      host?.remove();
      draw(
        <Menu open>
          <MenuTrigger>Made-up menu</MenuTrigger>
          <MenuContent>
            <MenuItem>Made-up action</MenuItem>
          </MenuContent>
        </Menu>,
        locale,
      );
      expect(document.querySelector('[role="menu"]')?.getAttribute('dir'), `${locale}: the open menu`).toBe(dir);
      act(() => root?.unmount());
      host?.remove();
      document.body.innerHTML = '';
    }
  });
});
