// @vitest-environment jsdom
/**
 * Landing 71 — wrong numbers and dates (the November review, R31). "Week starts on" (Settings › Work,
 * work.week_starts_on) was read by the database's own week and by no screen: the calendars, the Next week choice and
 * the weekly review's door always counted from Sunday.
 *  1. The month grid starts its weeks on the workspace's day, and still holds every day of the month once.
 *  2. The Tasks calendar and the date box's calendar draw that grid, from the setting the page was handed.
 *  3. The weekly review's door is remembered by the day the week starts on.
 *  4. Next week is the day the database works out (my.next_week_day), on every day of the week.
 *  5. The setting is read as stored; anything the screens do not know reads as Sunday.
 * The database's part: WEEK-01 (api.app_settings carries the week start). Every value is made up.
 * Sabotages: tests/sabotage/landing-71.mjs.
 */
import { NextIntlClientProvider } from 'next-intl';
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { AppFlagsProvider } from '../../../src/core/settings/app-flags';
import { readWeekStart, weekStartDay, WEEK_STARTS, type WeekStart } from '../../../src/core/settings/week';
import { nextWeek, nextWeekDay, tomorrow, whenFor } from '../../../src/modules/my-day/when';
import { snoozeChoices } from '../../../src/modules/my-day/reminder-alert';
import { monthWeeks } from '../../../src/modules/tasks/rules';
import { weekStartOf } from '../../../src/modules/weekly-review/logic';
import { STATUSES, row } from './fixtures';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
(globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
Element.prototype.scrollIntoView = () => {};

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
  usePathname: () => '/tasks',
}));

const { TaskCalendar } = await import('../../../src/modules/tasks/screens/TaskCalendar');
const { DatePicker } = await import('../../../src/ui/DatePicker');
const { WeekDoor } = await import('../../../src/modules/weekly-review/screens/WeekDoor');

let root: Root | null = null;
let host: HTMLElement | null = null;
function draw(node: ReactNode, weekStartsOn?: WeekStart) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() =>
    root!.render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Riyadh">
        {weekStartsOn ? (
          <AppFlagsProvider arabicEnabled={false} weekStartsOn={weekStartsOn}>
            {node}
          </AppFlagsProvider>
        ) : (
          node
        )}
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
  window.localStorage.clear();
});

const LOOKUPS = { statuses: STATUSES, priorities: [], org: null, partners: [], projects: [], failed: [] };
const calendar = (weekStartsOn?: WeekStart) =>
  draw(
    <TaskCalendar
      rows={[row({ due_on: '2026-10-05' })]}
      lookups={LOOKUPS}
      today="2026-10-05"
      filters={{ scope: 'my_work', layout: 'calendar', month: '2026-10' }}
    />,
    weekStartsOn,
  );
const firstDay = (el: ParentNode) => el.querySelector('[data-calendar-day]')!.getAttribute('data-calendar-day');

describe('Landing 71 · the week starts on the day the workspace set (R31)', () => {
  it('the month grid starts its weeks on that day, and still holds every day of the month once', () => {
    // 1 Oct 2026 is a Thursday: the week holding it starts Sun 27 Sep, Mon 28 Sep or Sat 26 Sep
    expect(monthWeeks('2026-10')[0]![0], 'Sunday when nothing is said').toEqual({ day: '2026-09-27', inMonth: false });
    expect(monthWeeks('2026-10', weekStartDay('sunday'))[0]![0]!.day).toBe('2026-09-27');
    expect(monthWeeks('2026-10', weekStartDay('monday'))[0]![0]!.day).toBe('2026-09-28');
    expect(monthWeeks('2026-10', weekStartDay('saturday'))[0]![0]!.day).toBe('2026-09-26');
    for (const start of WEEK_STARTS) {
      for (const month of ['2026-02', '2026-03', '2026-08', '2026-10', '2027-01']) {
        const weeks = monthWeeks(month, weekStartDay(start));
        expect(
          weeks.every((w) => w.length === 7),
          `${start} ${month}: whole weeks`,
        ).toBe(true);
        for (const w of weeks)
          expect(new Date(`${w[0]!.day}T12:00:00Z`).getUTCDay(), `${start} ${month}: each week starts on it`).toBe(
            weekStartDay(start),
          );
        const inMonth = weeks.flat().filter((d) => d.inMonth);
        const days = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate();
        expect(
          inMonth.map((d) => d.day),
          `${start} ${month}: every day once`,
        ).toEqual(Array.from({ length: days }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`));
        // a month that begins on the week's first day has no empty week before it
        expect(
          weeks[0]!.some((d) => d.inMonth),
          `${start} ${month}: no empty first week`,
        ).toBe(true);
      }
    }
  });

  it('the Tasks calendar draws the week from the setting the page was handed; Sunday when it was handed none', () => {
    expect(firstDay(calendar()), 'no setting: Sunday first').toBe('2026-09-27');
    act(() => root?.unmount());
    expect(firstDay(calendar('monday')), 'Monday first').toBe('2026-09-28');
    const heads = [...host!.querySelectorAll('[aria-hidden="true"].grid-cols-7 span')].map((s) => s.textContent);
    expect(heads[0], 'the weekday headings start on it too').toBe('Mon');
    expect(heads).toHaveLength(7);
    act(() => root?.unmount());
    expect(firstDay(calendar('saturday')), 'Saturday first').toBe('2026-09-26');
    // the task is still on its own day, whatever the week starts on
    expect(host!.querySelector('[data-calendar-day="2026-10-05"]')!.getAttribute('data-count')).toBe('1');
  });

  it("the date box's calendar starts its weeks on the same day", () => {
    const open = (weekStartsOn?: WeekStart) => {
      draw(<DatePicker value="2026-10-05" onChange={() => {}} chips="none" />, weekStartsOn);
      act(() => (document.querySelector('[data-date-calendar]') as HTMLElement).click());
      const grid = document.querySelector('[role="grid"]')!;
      // the first weekday heading, and the number of the first day drawn (October 2026 opens on 27 or 28 September)
      return [
        grid.querySelector('[aria-hidden="true"].grid-cols-7 span')!.textContent,
        grid.querySelector('[role="row"]')!.firstElementChild!.textContent,
      ];
    };
    expect(open('monday'), 'Monday first').toEqual(['Mon', '28']);
    act(() => root?.unmount());
    document.body.innerHTML = '';
    expect(open(), 'Sunday when the page was handed none').toEqual(['Sun', '27']);
  });

  it("the weekly review's door is remembered by the day the week starts on", () => {
    // Sun 8 Nov 2026 … Sat 14 Nov 2026
    for (const d of ['2026-11-08', '2026-11-12', '2026-11-14']) expect(weekStartOf(d), d).toBe('2026-11-08');
    expect(weekStartOf('2026-11-08', weekStartDay('monday')), 'a Sunday is the last day of a Monday week').toBe(
      '2026-11-02',
    );
    for (const d of ['2026-11-09', '2026-11-12', '2026-11-15'])
      expect(weekStartOf(d, weekStartDay('monday')), d).toBe('2026-11-09');
    for (const d of ['2026-11-07', '2026-11-08', '2026-11-13'])
      expect(weekStartOf(d, weekStartDay('saturday')), d).toBe('2026-11-07');
    // the door: put away on Sunday 8 Nov in a workspace whose week starts on Monday, it is kept under Monday 2 Nov
    draw(<WeekDoor day="2026-11-08" unloggedCount={0} />, 'monday');
    act(() => (host!.querySelector('[data-week-door-dismiss]') as HTMLElement).click());
    expect(window.localStorage.getItem('week-door-dismissed:2026-11-02'), 'kept under the Monday').toBe('1');
    expect(window.localStorage.getItem('week-door-dismissed:2026-11-08'), 'not under the Sunday').toBeNull();
  });

  it('Next week is the day the database works out (my.next_week_day), on every day of the week', () => {
    // Sun 11 – Sat 17 Oct 2026; Friday and Saturday are the weekend. [day, Monday week, Saturday week, Sunday week]
    const table = [
      ['2026-10-11', '2026-10-19', '2026-10-18', '2026-10-18'],
      ['2026-10-12', '2026-10-19', '2026-10-18', '2026-10-18'],
      ['2026-10-13', '2026-10-19', '2026-10-18', '2026-10-18'],
      ['2026-10-14', '2026-10-19', '2026-10-18', '2026-10-18'],
      ['2026-10-15', '2026-10-19', '2026-10-25', '2026-10-25'],
      ['2026-10-16', '2026-10-19', '2026-10-25', '2026-10-25'],
      ['2026-10-17', '2026-10-19', '2026-10-25', '2026-10-25'],
    ] as const;
    for (const [day, monday, saturday, sunday] of table) {
      expect(nextWeekDay(day, weekStartDay('monday')), `${day}: Monday week`).toBe(monday);
      // a week that starts on a weekend day begins its work on the first working day after it
      expect(nextWeekDay(day, weekStartDay('saturday')), `${day}: Saturday week`).toBe(saturday);
      expect(nextWeekDay(day, weekStartDay('sunday')), `${day}: Sunday week`).toBe(sunday);
      expect(nextWeekDay(day), `${day}: nothing said is Sunday`).toBe(sunday);
      const now = new Date(`${day}T06:00:00Z`);
      for (const start of WEEK_STARTS)
        expect(
          nextWeek(now, weekStartDay(start)).day > tomorrow(now).day,
          `${day} ${start}: Next week is later than Tomorrow`,
        ).toBe(true);
    }
    // the chips and Snooze hand the same day on
    const now = new Date('2026-10-14T06:00:00Z');
    expect(whenFor('next_week', now, undefined, weekStartDay('monday'))!.day).toBe('2026-10-19');
    expect(snoozeChoices(now, weekStartDay('monday')).find((c) => c.key === 'next_week')!.when.day).toBe('2026-10-19');
    expect(snoozeChoices(now).find((c) => c.key === 'next_week')!.when.day).toBe('2026-10-18');
  });

  it('the setting is read as stored; anything the screens do not know reads as Sunday', () => {
    expect(readWeekStart('monday')).toBe('monday');
    expect(readWeekStart('saturday')).toBe('saturday');
    expect(readWeekStart('sunday')).toBe('sunday');
    for (const odd of [undefined, null, '', 'wednesday', 1, { day: 'monday' }])
      expect(readWeekStart(odd)).toBe('sunday');
    expect(WEEK_STARTS.map(weekStartDay)).toEqual([6, 0, 1]);
  });
});
