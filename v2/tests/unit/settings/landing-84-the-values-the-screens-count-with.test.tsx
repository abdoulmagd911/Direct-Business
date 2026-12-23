// @vitest-environment jsdom
/**
 * Landing 84 — nineteen more fixed values are settings (V740 to V749). Each starts at what it was; this is the screens'
 * part of it, from the one read every page makes to the words drawn.
 *  1. The read carries them; what is missing, or is not what it should be, starts as it was.
 *  2. The rules follow them: urgent, three of each, the nudge, the times, the snooze, the first year, the age bands and
 *     how old the Payments figures may be.
 *  3. The screens hand them on: the bell, the time chips, and logging a note as a type that counts as a call.
 *  4. The lists (kinds of commission, activity types, outcomes) are added to, ordered and hidden by clicks; an entry in
 *     use is only hidden, and a type's or an outcome's extra boxes are asked for.
 *  5. A list of times is set in time boxes, inside the setting's own limits; none of the values offers a department's own.
 * The clock is Thursday 5 Nov 2026 in Riyadh. Every value is made up. The database's part: MORE-01 to MORE-08.
 * Sabotages: tests/sabotage/landing-84.mjs.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { NextIntlClientProvider } from 'next-intl';
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import { AppFlagsProvider } from '../../../src/core/settings/app-flags';
import { START_RULES, readRules, type Rules } from '../../../src/core/settings/rules';
import { ageBand } from '../../../src/modules/finance/checks';
import { stampOf } from '../../../src/modules/finance/figures';
import { restByKind, todayBox, todaysThree } from '../../../src/modules/my-day/logic';
import { snoozeForAWeek, snoozeUntilTomorrow, whenFor } from '../../../src/modules/my-day/when';
import type { MyNote, TodayTask } from '../../../src/modules/my-day/types';
import { TIME_PATTERN, inReadingOrder, valueText } from '../../../src/modules/settings/words';
import { achievementStrip } from '../../../src/modules/tasks/rules';
import { periodsFor } from '../../../src/ui/grid/source';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
(globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
Element.prototype.scrollIntoView = () => {};
Element.prototype.hasPointerCapture = () => false;
window.matchMedia = ((query: string) => ({
  matches: false,
  media: query,
  addEventListener: () => {},
  removeEventListener: () => {},
})) as never;

const { asked, answers } = vi.hoisted(() => ({
  asked: [] as { fn: string; args: Record<string, unknown> }[],
  answers: {} as Record<string, unknown>,
}));
vi.mock('@/core/db/rpc', () => ({
  rpc: vi.fn(async (fn: string, args: Record<string, unknown>) => {
    asked.push({ fn, args });
    return answers[fn] ?? null;
  }),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
  usePathname: () => '/my-day',
}));
vi.mock('@/core/auth/me-context', () => ({
  useMe: () => ({ person: { id: 'p1' }, levels: {}, session: { email: 'made.up@example.test' } }),
}));

const { ListEditor } = await import('../../../src/modules/settings/screens/ListEditor');
const { SchemaEditor } = await import('../../../src/modules/settings/screens/SchemaEditor');
const { FOR_EVERYONE } = await import('../../../src/modules/settings/screens/SettingCard');
const { LogFromNoteDialog } = await import('../../../src/modules/my-day/screens/TurnDialogs');
const { WhenPicker } = await import('../../../src/modules/my-day/screens/WhenPicker');
const { NotificationsPanel } = await import('../../../src/ui/shell/NotificationsPanel');

const NOW = new Date('2026-11-05T10:00:00+03:00');
let root: Root | null = null;
beforeEach(() => {
  asked.length = 0;
  for (const k of Object.keys(answers)) delete answers[k];
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
  vi.useRealTimers();
});

async function draw(node: ReactNode, rules: Partial<Rules> = {}, locale: 'en' | 'ar' = 'en') {
  act(() => root?.unmount());
  document.body.innerHTML = '';
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () => {
    root!.render(
      <NextIntlClientProvider locale={locale} messages={locale === 'en' ? en : ar} timeZone="Asia/Riyadh">
        <AppFlagsProvider arabicEnabled={false} rules={{ ...START_RULES, ...rules }}>
          {node}
        </AppFlagsProvider>
      </NextIntlClientProvider>,
    );
  });
  await act(async () => {});
}
const at = (selector: string) => document.querySelector(selector) as HTMLElement | null;
const text = (selector: string) => at(selector)?.textContent?.replace(/\s+/g, ' ').trim() ?? null;
const click = (el: Element | null) => act(async () => (el as HTMLElement).click());
const press = (el: Element | null) =>
  act(async () => {
    el!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  });
const type = (box: Element, value: string) => {
  const proto = box instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  act(() => {
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(box, value);
    box.dispatchEvent(new Event('input', { bubbles: true }));
  });
};
const boxOf = (label: string) => {
  const l = [...document.querySelectorAll('label')].find((x) => x.textContent?.trim().startsWith(label));
  return document.getElementById(l!.getAttribute('for')!)!;
};
/** Opens a select and picks one of its choices by its words. */
async function choose(select: Element | null, words: string) {
  await press(select);
  const option = [...document.querySelectorAll('[role="option"]')].find((o) => o.textContent?.trim() === words);
  await press(option ?? null);
}

describe('Landing 84 · 1. the read', () => {
  it('carries every value, and what is missing or not what it should be starts as it was', () => {
    expect(readRules({})).toEqual(START_RULES);
    expect(
      readRules({
        'work.todays_three_each': 0,
        'work.urgent_within_days': '4',
        'work.quick_times': { chips: ['25:00'], morning: 'nine', later_hours: 0 },
        'notify.snooze': [],
        'work.achievement_nudge': null,
        'perf.appraisal_start': 'April',
        'finance.payments_stale_days': 1.5,
      }),
    ).toEqual(START_RULES);
    expect(
      readRules({
        'work.todays_three_each': 5,
        'work.urgent_within_days': 0,
        'work.achievement_nudge': { partner: false, priorities: ['low'] },
        'work.quick_times': { chips: ['16:00', '07:30'], morning: '08:30', day_ends: '18:00', later_hours: 2 },
        'notify.snooze': { back_at: '10:00', week_days: 5, longest_days: 40 },
        'overview.first_year': 2023,
        'perf.appraisal_start': '2026-07-01',
        'finance.payments_stale_days': 9,
      }),
    ).toEqual({
      three_each: 5,
      urgent_days: 0,
      nudge: { partner: false, priorities: ['low'] },
      times: { chips: ['07:30', '16:00'], morning: '08:30', day_ends: '18:00', later_hours: 2 },
      snooze: { back_at: '10:00', week_days: 5, longest_days: 40 },
      first_year: 2023,
      appraisal_start: '2026-07-01',
      stale_days: 9,
    });
  });
});

describe('Landing 84 · 2. the rules follow the values', () => {
  const task = (id: string, due_on: string | null = null, more: object = {}) =>
    ({ id, number: id, title: id, due_on, starred: false, ...more }) as unknown as TodayTask;

  it('a task is urgent from the days set', () => {
    expect(todayBox(task('t', '2026-11-08'), '2026-11-05')).toBe('later');
    expect(todayBox(task('t', '2026-11-08'), '2026-11-05', 3)).toBe('quick');
    expect(todayBox(task('t', '2026-11-06'), '2026-11-05', 0)).toBe('later');
  });

  it('a group of Today’s Three holds as many as set', () => {
    const rows = ['a', 'b', 'c', 'd'].map((x) => task(x));
    const three = { important: rows, short: [], maintenance: [] } as never;
    expect(todaysThree(three, []).important).toHaveLength(3);
    expect(todaysThree(three, [], 4).important).toHaveLength(4);
  });

  it('the kinds of task stand in the order of the list in Settings', () => {
    const rows = [task('1', null, { type: 'b_kind', type_en: 'B' }), task('2', null, { type: 'a_kind', type_en: 'A' })];
    const order = (kinds: string[]) => restByKind(rows, [], kinds).map((k) => k.key);
    expect(order(['b_kind', 'a_kind'])).toEqual(['b_kind', 'a_kind']);
    expect(order(['a_kind', 'b_kind'])).toEqual(['a_kind', 'b_kind']);
  });

  it('a done task is asked to be logged by the partner and the priorities set', () => {
    const done = {
      meaning: 'done' as const,
      closed_at: '2026-11-20T09:00:00Z',
      partner_id: 'p' as string | null,
      priority: 'low',
      dismissed_from_nudge: false,
      has_achievement: false,
    };
    expect(achievementStrip(done)).toBe('show');
    expect(achievementStrip({ ...done, partner_id: null })).toBe('hide');
    expect(achievementStrip({ ...done, partner_id: null }, { partner: true, priorities: ['low'] })).toBe('show');
    expect(achievementStrip(done, { partner: false, priorities: ['high'] })).toBe('hide');
  });

  it('Later today, the morning and the snooze take the times set', () => {
    const times = { chips: ['07:30'], morning: '08:30', day_ends: '18:00', later_hours: 2 };
    expect(whenFor('later_today', NOW)?.time).toBe('13:00');
    expect(whenFor('later_today', NOW, undefined, 0, undefined, times)?.time).toBe('12:00');
    expect(whenFor('tomorrow', NOW, undefined, 0, undefined, times)?.time).toBe('08:30');
    const rule = { back_at: '10:00', week_days: 3, longest_days: 40 };
    expect(snoozeUntilTomorrow(NOW).toISOString()).toBe('2026-11-08T05:00:00.000Z');
    expect(snoozeUntilTomorrow(NOW, undefined, rule).toISOString()).toBe('2026-11-08T07:00:00.000Z');
    expect(snoozeForAWeek(NOW, undefined, rule).toISOString()).toBe('2026-11-08T07:00:00.000Z');
  });

  it('past work is offered from the first year set', () => {
    const first = (year?: number) => periodsFor('bd_monthly', '2026-11-05', year).map(String).sort()[0]!.slice(0, 4);
    expect(first()).toBe('2024');
    expect(first(2025)).toBe('2025');
  });

  it('the bands and the age of the Payments figures follow the days set', () => {
    const steps = { first: 5, second: 15, third: 40 };
    expect((['days_0_30', 'days_31_60', 'days_61_90', 'days_over_90'] as const).map((b) => ageBand(b, steps))).toEqual([
      { from: 0, to: 5 },
      { from: 6, to: 15 },
      { from: 16, to: 40 },
      { from: 40, to: 40 },
    ]);
    const asOf = { as_of: '2026-11-02', files: {} } as never;
    expect(stampOf(asOf, '2026-11-05').stale, 'three days old is not refreshed').toBe(true);
    expect(stampOf(asOf, '2026-11-05', 3).stale).toBe(false);
  });
});

describe('Landing 84 · 3. the screens hand them on', () => {
  it('the bands are named in their order, whatever order the database keeps them in', () => {
    const kept = { first: 30, third: 90, second: 60 };
    expect(inReadingOrder(Object.entries(kept)).map(([k]) => k)).toEqual(['first', 'second', 'third']);
    const t = Object.assign((k: string) => k, { has: () => false });
    expect(valueText(t as never, 'finance.ageing_days', kept).match(/\d+/g)).toEqual(['30', '60', '90']);
  });

  it('the Settings log names each part of a value, in both languages', async () => {
    const { createTranslator } = await import('next-intl');
    const { settingValueWords } = await import('../../../src/ui/record/diff-words');
    const say = (locale: 'en' | 'ar', key: string, value: unknown) =>
      settingValueWords(
        createTranslator({ locale, messages: (locale === 'en' ? en : ar) as never }) as never,
        key,
        value,
        (f, v) => (f === 'priorities' ? `the name of ${v}` : String(v)),
      );
    expect(say('en', 'finance.ageing_days', { first: 10, third: 45, second: 20 })).toBe(
      'First band ends, in days: 10 · Second band ends, in days: 20 · Third band ends, in days: 45',
    );
    expect(say('en', 'notify.snooze', { back_at: '07:30', week_days: 7, longest_days: 30 })).toMatch(
      /^Comes back at: 07:30 · /,
    );
    expect(say('ar', 'notify.snooze', { back_at: '07:30', week_days: 7, longest_days: 30 })).not.toMatch(/[a-z]/i);
    expect(say('en', 'work.achievement_nudge', { partner: true, priorities: ['high'] })).toContain('the name of high');
  });

  it('the chips under Pick a day', async () => {
    await draw(
      <WhenPicker
        value="pick"
        onChange={() => {}}
        pick={{ day: '2026-11-09', time: '09:00' }}
        onPick={() => {}}
        now={NOW}
      />,
      { times: { ...START_RULES.times, chips: ['07:30', '16:00'] } },
    );
    expect(document.body.textContent).toContain('07:30');
    expect(document.body.textContent).not.toContain('12:00');
  });

  it('the bell’s Snooze says the hour and the days set', async () => {
    const noop = async () => {};
    const row = {
      id: 'a1',
      kind: 'assigned',
      entity: 'task',
      entity_id: 'task-1',
      request_id: null,
      actor_id: null,
      actor_name_en: 'TEST Person',
      actor_name_ar: null,
      label_key: null,
      label_args: null,
      created_at: NOW.toISOString(),
      read_at: null,
    };
    await draw(
      <NotificationsPanel
        {...({
          open: true,
          onOpenChange: () => {},
          tab: 'all',
          onTabChange: () => {},
          items: [row],
          tabUnread: () => 0,
          older: 0,
          failed: false,
          reload: noop,
          markRead: noop,
          snooze: noop,
        } as unknown as Parameters<typeof NotificationsPanel>[0])}
      />,
      { snooze: { back_at: '10:30', week_days: 4, longest_days: 20 } },
    );
    await press(at('[data-notification-snooze]'));
    expect(text('[role="menu"]')).toContain('10:30');
    expect(text('[role="menu"]'), 'four days on from Thursday').toMatch(/9 Nov/);
  });

  it('a note is logged as any type that counts as a call or a meeting, and as no other', async () => {
    const entry = (id: string, key: string, name_en: string, counts_as: string | null) => ({
      id,
      key,
      name_en,
      name_ar: name_en,
      sort: 1,
      active: true,
      version: 1,
      counts_as,
    });
    const types = [
      entry('1', 'video', 'Video call', 'call'),
      entry('2', 'site', 'Site meeting', 'meeting'),
      entry('3', 'mail', 'Letter', null),
    ];
    const note = {
      id: 'n1',
      kind: 'note',
      title: 'Made-up',
      body: '',
      happened_on: '2026-11-05',
      meeting_on: null,
      meeting_partner: null,
      links: [],
      items: [],
    } as unknown as MyNote;
    await draw(<LogFromNoteDialog note={note} open onOpenChange={() => {}} types={types} outcomes={[]} />);
    const dialog = document.querySelector('[role="dialog"]')!;
    expect(dialog.textContent, 'it opens on the first call type').toContain('Video call');
    await press(boxOf(en.pages.myDay.turn.type));
    const offered = [...document.querySelectorAll('[role="option"]')].map((o) => o.textContent);
    expect(offered, 'and offers every type that counts, by its name').toEqual(['Video call', 'Site meeting']);
  });
});

describe('Landing 84 · 4. the lists', () => {
  const entry = (id: string, key: string, name_en: string, sort: number, more: object = {}) => ({
    id,
    key,
    name_en,
    name_ar: 'اسم',
    sort,
    active: true,
    version: 3,
    ...more,
  });
  const kinds = [entry('k1', 'airlines', 'Airlines', 10), entry('k2', 'other', 'Other', 50)];
  const types = [
    entry('t1', 'call', 'Call', 10, { counts_as: 'call' }),
    entry('t2', 'visit', 'Visit', 20, { counts_as: null }),
  ];
  const saved = (fn: string) => asked.find((a) => a.fn === fn)?.args;

  it('a kind in use is hidden without moving a record; another list still asks where its records go', async () => {
    answers.list_usage = { total: 4 };
    for (const [entity, moves] of [
      ['commission_kind', false],
      ['activity_type', false],
      ['activity_outcome', false],
      ['priority', true],
    ] as const) {
      asked.length = 0;
      await draw(<ListEditor entity={entity} label="Made up" rows={kinds} />);
      await click(at('[data-list-entry="airlines"] [data-list-archive]'));
      const go = at('[data-list-archive-confirm]') as HTMLButtonElement;
      if (moves) {
        expect(go.disabled, `${entity}: its records need another entry first`).toBe(true);
        continue;
      }
      expect(go.disabled, entity).toBe(false);
      await click(go);
      expect(saved('list_save'), `${entity} is hidden, and nothing moves`).toMatchObject({
        p_id: 'k1',
        p_values: { active: false },
      });
      expect(saved('list_retire')).toBeUndefined();
    }
  });

  it('a new entry goes last, with its two names', async () => {
    await draw(<ListEditor entity="commission_kind" label="Made up" rows={kinds} />);
    await click(at('[data-list-add]'));
    type(boxOf(en.settings.list.nameEn), 'Made-up kind');
    type(boxOf(en.settings.list.nameAr), 'نوع متخيل');
    await click(at('[data-list-save]'));
    expect(saved('list_save')?.p_values).toEqual({
      key: 'made_up_kind',
      name_en: 'Made-up kind',
      name_ar: 'نوع متخيل',
      sort: 60,
    });
  });

  it('an activity type says what it counts as, and may be told so later', async () => {
    await draw(<ListEditor entity="activity_type" label="Made up" rows={types} />);
    expect(text('[data-list-entry="call"] [data-list-extra]')).toBe(en.settings.list.values.counts_as.call);
    expect(text('[data-list-entry="visit"] [data-list-extra]')).toBe('—');
    await click(at('[data-list-entry="visit"] button'));
    await choose(boxOf(en.settings.list.counts_as), en.settings.list.values.counts_as.meeting);
    await click(at('[data-list-save]'));
    expect(saved('list_save')).toMatchObject({ p_id: 't2', p_values: { counts_as: 'meeting' } });
  });

  it('an outcome is asked its type; its meaning is chosen when it is added, and never after', async () => {
    const outcomes = [entry('o1', 'demo', 'Demo held', 10, { activity_type_id: 't1', meaning: 'demo_held' })];
    await draw(
      <ListEditor entity="activity_outcome" label="Made up" rows={outcomes} others={{ activity_type: types }} />,
    );
    await click(at('[data-list-entry="demo"] button'));
    expect(boxOf(en.settings.list.meaning).hasAttribute('disabled'), 'fixed on an entry that exists').toBe(true);
    await draw(
      <ListEditor entity="activity_outcome" label="Made up" rows={outcomes} others={{ activity_type: types }} />,
    );
    await click(at('[data-list-add]'));
    type(boxOf(en.settings.list.nameEn), 'Made-up outcome');
    type(boxOf(en.settings.list.nameAr), 'نتيجة');
    expect((at('[data-list-save]') as HTMLButtonElement).disabled, 'not without its type').toBe(true);
    await choose(boxOf(en.settings.list.activity_type_id), 'Visit');
    await choose(boxOf(en.settings.list.meaning), en.settings.list.values.meaning.demo_set);
    await click(at('[data-list-save]'));
    expect(saved('list_save')?.p_values).toMatchObject({ activity_type_id: 't2', meaning: 'demo_set', sort: 20 });
  });
});

describe('Landing 84 · 5. changing the values', () => {
  it('a list of times is time boxes, added and removed inside its limits', async () => {
    const chosen: unknown[] = [];
    const schema = { type: 'array', items: { type: 'string', pattern: TIME_PATTERN }, minItems: 1, maxItems: 2 };
    const editor = (value: string[]) => (
      <SchemaEditor
        settingKey="work.quick_times.chips"
        label="Times"
        schema={schema as never}
        value={value}
        onChange={(v) => chosen.push(v)}
      />
    );
    await draw(editor(['08:00']));
    const remove = () => at('[data-setting-times] li button') as HTMLButtonElement;
    expect(remove().disabled, 'the last one stays').toBe(true);
    await click(at('[data-setting-time-add]'));
    expect(chosen.pop()).toEqual(['08:00', '']);
    await draw(editor(['08:00', '09:00']));
    expect((at('[data-setting-time-add]') as HTMLButtonElement).disabled, 'no more than the limit').toBe(true);
    await click(remove());
    expect(chosen.pop()).toEqual(['09:00']);
  });

  it('only a screen drawn in the browser asks for the values: a page drawn on the server is handed them', () => {
    const files = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.tsx'));
    const ask = files.filter((f) => /[^n] useRules\(\)/.test(readFileSync(join('src', f), 'utf8')));
    expect(ask.length, 'the screens that ask').toBeGreaterThan(10);
    expect(ask.filter((f) => !/^'use client';/.test(readFileSync(join('src', f), 'utf8')))).toEqual([]);
  });

  it('each is one value for everyone', () => {
    for (const key of [
      'work.todays_three_each',
      'work.streak_tasks_a_day',
      'work.urgent_within_days',
      'work.today_ahead_days',
      'work.achievement_nudge',
      'work.quick_times',
      'notify.snooze',
      'perf.appraisal_year_start',
      'perf.repeat_rule',
      'perf.years_back',
      'overview.first_year',
      'finance.ageing_days',
      'finance.payments_stale_days',
    ])
      expect(FOR_EVERYONE, key).toContain(key);
  });
});
