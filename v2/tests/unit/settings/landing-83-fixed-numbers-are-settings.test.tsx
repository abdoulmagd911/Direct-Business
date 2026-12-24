// @vitest-environment jsdom
/**
 * Landing 83 — three fixed numbers became settings (V735 to V737): the weekend days, the weekly review day and the
 * sign-in lock. Each starts at what it was.
 *  1. The one read every page makes carries them; what the screens do not know, or no answer, is the start value.
 *  2. The day rules (Tomorrow, Next week, For a week, a day's name) step over the weekend they are given.
 *  3. Every screen that names a day hands them the workspace's weekend: the When chips, quick capture, the reminder
 *     dialog, the reminder alert's Snooze, the date box, Wrap up and the bell.
 *  4. My day marks the workspace's review day, and "Later" names it.
 *  5. The sign-in page, Choose a new password and My profile say the minutes that were set.
 *  6. The three settings have one value for everyone, and the lock's boxes say how low and how high they go.
 *     The days off are kept in the week's order, and the Settings log says every change in words.
 * The clock is Thursday 5 Nov 2026 in Riyadh. Every value is made up. The database's part: DAYS-01, RVDAY-01, LOCK-04.
 * Sabotages: tests/sabotage/landing-83.mjs.
 */
import { NextIntlClientProvider } from 'next-intl';
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import { AppFlagsProvider } from '../../../src/core/settings/app-flags';
import { LockMinutesProvider } from '../../../src/core/settings/lock-minutes';
import type { WeekDay, Weekend } from '../../../src/core/settings/week';
import { nextWorkingDay } from '../../../src/modules/my-day/logic';
import { snoozeChoices } from '../../../src/modules/my-day/reminder-alert';
import type { MyNote } from '../../../src/modules/my-day/types';
import {
  nextWeekDay,
  snoozeForAWeek,
  snoozeUntilTomorrow,
  tomorrowDayNameOf,
  weekOutDay,
  whenFor,
} from '../../../src/modules/my-day/when';
import type { ReviewItem } from '../../../src/modules/weekly-review/types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
(globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
Element.prototype.scrollIntoView = () => {};

const { settings, rpcAnswers, door } = vi.hoisted(() => ({
  settings: { data: null as unknown, error: null as unknown },
  rpcAnswers: {} as Record<string, unknown>,
  door: { answer: { ok: false, error: 'rate_limited' } as unknown },
}));
vi.mock('server-only', () => ({}));
vi.mock('react', async (real) => ({ ...(await real<typeof import('react')>()), cache: (fn: unknown) => fn }));
vi.mock('@/core/db/service', () => ({ serviceDb: () => ({ rpc: () => Promise.resolve(settings) }) }));
vi.mock('@/core/db/rpc', () => ({ rpc: vi.fn(async (fn: string) => rpcAnswers[fn] ?? null) }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
  usePathname: () => '/my-day',
}));
vi.mock('@/core/auth/me-context', () => ({
  useMe: () => ({ person: { id: 'p1' }, levels: {}, session: { email: 'made.up@example.test' } }),
  useMaybeMe: () => null,
}));
vi.mock('@/core/auth/password-actions', () => ({
  signInWithPassword: async () => door.answer,
  setOwnPassword: async () => door.answer,
  changePassword: async () => door.answer,
}));

const { getAppSettings } = await import('../../../src/core/settings/app');
const { openQuickCapture, QuickCapture } = await import('../../../src/modules/my-day/screens/QuickCapture').then(
  async (m) => ({ ...m, ...(await import('../../../src/modules/my-day/quick-capture')) }),
);
const { ReminderDialog } = await import('../../../src/modules/my-day/screens/TurnDialogs');
const { ReminderAlert } = await import('../../../src/modules/my-day/screens/ReminderAlert');
const { WhenPicker } = await import('../../../src/modules/my-day/screens/WhenPicker');
const { WrapUpDialog } = await import('../../../src/modules/my-day/screens/WrapUpDialog');
const { WeekDoor } = await import('../../../src/modules/weekly-review/screens/WeekDoor');
const { NotificationsPanel } = await import('../../../src/ui/shell/NotificationsPanel');
const { DatePicker } = await import('../../../src/ui/DatePicker');
const { PasswordDoor } = await import('../../../src/modules/org/screens/PasswordDoor');
const { SetPassword } = await import('../../../src/modules/org/screens/SetPassword');
const { PasswordSection } = await import('../../../src/modules/org/screens/MyProfile');
const { SettingCard } = await import('../../../src/modules/settings/screens/SettingCard');

const THURSDAY = new Date('2026-11-05T10:00:00+03:00');
const SAT_SUN: readonly WeekDay[] = ['saturday', 'sunday'];
const SAT_SUN_NUMBERS: Weekend = [6, 0];

let root: Root | null = null;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(THURSDAY);
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
  window.localStorage.clear();
  vi.useRealTimers();
});

/** A piece of screen, with what the workspace set. */
async function draw(
  node: ReactNode,
  set: { weekend?: readonly WeekDay[]; review?: WeekDay; minutes?: number; locale?: 'en' | 'ar' } = {},
) {
  const locale = set.locale ?? 'en';
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () => {
    root!.render(
      <NextIntlClientProvider locale={locale} messages={locale === 'en' ? en : ar} timeZone="Asia/Riyadh">
        <AppFlagsProvider arabicEnabled={false} weekendDays={set.weekend} reviewDay={set.review}>
          <LockMinutesProvider minutes={set.minutes}>{node}</LockMinutesProvider>
        </AppFlagsProvider>
      </NextIntlClientProvider>,
    );
  });
  await act(async () => {});
}
const text = (selector: string) => document.querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim() ?? null;
const openMenu = (selector: string) =>
  act(async () => {
    document
      .querySelector(selector)!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  });
const type = (box: Element, value: string) => {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  act(() => {
    set.call(box, value);
    box.dispatchEvent(new Event('input', { bubbles: true }));
  });
};

describe('Landing 83 · 1. the settings read', () => {
  it('carries the weekend, the review day and the minutes of the lock, and starts where it was', async () => {
    settings.error = null;
    settings.data = {
      'work.weekend_days': ['saturday', 'sunday'],
      'work.review_day': 'tuesday',
      'auth.sign_in_lock_minutes': 40,
    };
    const told = await getAppSettings();
    expect([...told.weekend_days!].sort()).toEqual(['saturday', 'sunday']);
    expect(told).toMatchObject({ review_day: 'tuesday', lock_minutes: 40 });
    const start = { weekend_days: ['friday', 'saturday'], review_day: 'thursday', lock_minutes: 15 };
    for (const said of [
      {},
      { 'work.weekend_days': [], 'work.review_day': 'someday', 'auth.sign_in_lock_minutes': 0 },
    ]) {
      settings.data = said;
      expect(await getAppSettings(), 'nothing the screens know: the start values').toMatchObject(start);
    }
    settings.data = null;
    settings.error = { message: 'made up: not reached' };
    expect(await getAppSettings(), 'not reached: the start values').toMatchObject(start);
  });
});

describe('Landing 83 · 2. the day rules', () => {
  it('step over the weekend they are given, as the database does (DAYS-01)', () => {
    expect(nextWorkingDay('2026-11-05'), 'Friday and Saturday off').toBe('2026-11-08');
    expect(nextWorkingDay('2026-11-05', SAT_SUN_NUMBERS)).toBe('2026-11-06');
    expect(nextWorkingDay('2026-11-06', SAT_SUN_NUMBERS)).toBe('2026-11-09');
    expect(nextWeekDay('2026-11-03', 0, SAT_SUN_NUMBERS), 'the Sunday is off: its Monday').toBe('2026-11-09');
    expect(weekOutDay('2026-11-01', SAT_SUN_NUMBERS), 'a week from Sunday is a Sunday: the Monday').toBe('2026-11-09');
    expect(tomorrowDayNameOf('2026-11-05', 'en', SAT_SUN_NUMBERS), 'a Thursday’s Tomorrow is plain').toBeNull();
    expect(tomorrowDayNameOf('2026-11-06', 'en', SAT_SUN_NUMBERS)).toBe('Monday');
    expect(tomorrowDayNameOf('2026-11-06', 'ar', SAT_SUN_NUMBERS)).toBe('الاثنين');
    expect(whenFor('tomorrow', THURSDAY, undefined, 0, SAT_SUN_NUMBERS)?.day).toBe('2026-11-06');
    expect(whenFor('next_week', THURSDAY, undefined, 0, SAT_SUN_NUMBERS)?.day).toBe('2026-11-09');
    expect(snoozeChoices(THURSDAY, 0, SAT_SUN_NUMBERS).find((c) => c.key === 'tomorrow')?.when.day).toBe('2026-11-06');
    expect(snoozeUntilTomorrow(THURSDAY, SAT_SUN_NUMBERS).toISOString()).toBe('2026-11-06T05:00:00.000Z');
    expect(snoozeForAWeek(new Date('2026-11-01T10:00:00+03:00'), SAT_SUN_NUMBERS).toISOString()).toBe(
      '2026-11-09T05:00:00.000Z',
    );
  });
});

describe('Landing 83 · 3. the screens name the day after the workspace’s weekend', () => {
  const chips = () => (
    <WhenPicker
      value="tomorrow"
      onChange={() => {}}
      pick={{ day: '', time: '09:00' }}
      onPick={() => {}}
      now={THURSDAY}
    />
  );
  it('the When chips', async () => {
    await draw(chips());
    expect(text('[data-when-chip="tomorrow"]'), 'until it is set').toBe('Sunday');
    act(() => root!.unmount());
    await draw(chips(), { weekend: SAT_SUN });
    expect(text('[data-when-chip="tomorrow"]')).toBe('Tomorrow');
    expect(text('[data-when]'), 'and the line under them').toContain('6 Nov');
  });

  it('quick capture', async () => {
    await draw(<QuickCapture />, { weekend: SAT_SUN });
    await act(async () => openQuickCapture({ kind: 'reminder' }));
    expect(text('[data-when-chip="tomorrow"]')).toBe('Tomorrow');
    expect(text('[data-when]')).toContain('6 Nov');
    await act(async () => (document.querySelector('[data-when-chip="pick"]') as HTMLElement).click());
    expect(
      (document.querySelector('[data-when-pick] input') as HTMLInputElement).value,
      'Pick a day starts there',
    ).toBe('6 Nov 2026');
  });

  it('the reminder dialog', async () => {
    const note = { id: 'n1', title: 'Made-up call', body: '' } as unknown as MyNote;
    await draw(<ReminderDialog note={note} open onOpenChange={() => {}} />, { weekend: SAT_SUN });
    expect([...document.querySelectorAll('input')].map((i) => i.value)).toContain('6 Nov 2026');
  });

  it('the reminder alert’s Snooze', async () => {
    rpcAnswers.reminders_due = {
      due: [
        { id: 'r1', note_id: 'n1', text: 'Made-up call', remind_at: '2026-11-05T06:00:00Z', notification_id: 'x1' },
      ],
      next_at: null,
    };
    await draw(<ReminderAlert />, { weekend: SAT_SUN });
    await openMenu('[data-alert-snooze]');
    expect(text('[data-alert-snooze-to="tomorrow"]')).toMatch(/^Tomorrow · .*6 Nov/);
    expect(text('[data-alert-snooze-to="next_week"]')).toMatch(/9 Nov/);
  });

  it('the date box', async () => {
    await draw(<DatePicker value={undefined} onChange={() => {}} chips="due" />, { weekend: SAT_SUN });
    expect(document.body.textContent).toContain('Tomorrow');
    expect(document.body.textContent).not.toContain('Sunday');
  });

  it('Wrap up', async () => {
    rpcAnswers.my_day = {
      tasks: [],
      notes: [{ id: 'n1', kind: 'note', title: 'Made-up note', body: '', mine: true, finished_at: null, links: [] }],
    };
    await draw(<WrapUpDialog day="2026-11-05" open onOpenChange={() => {}} />, { weekend: SAT_SUN });
    const sheet = text('[data-wrap-item]');
    expect(sheet).toContain('Tomorrow');
    expect(sheet).toMatch(/6 Nov/);
  });

  it('the bell’s Snooze', async () => {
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
      created_at: THURSDAY.toISOString(),
      read_at: null,
    };
    vi.setSystemTime(new Date('2026-11-01T10:00:00+03:00')); // a Sunday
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
      { weekend: ['sunday', 'monday'] },
    );
    await openMenu('[data-notification-snooze]');
    const menu = text('[role="menu"]');
    expect(menu, 'Sunday and Monday off: Tuesday comes next').toContain('Tuesday');
    expect(menu, 'and a week out is the Tuesday after').toMatch(/10 Nov/);
  });
});

describe('Landing 83 · 4. the weekly review day', () => {
  const marked = () => document.querySelector('[data-week-door]')?.getAttribute('data-week-door-thursday');
  it('My day marks the day the workspace set, and Thursday until it sets one', async () => {
    await draw(<WeekDoor day="2026-11-05" />);
    expect(marked(), 'a Thursday').toBe('true');
    act(() => root!.unmount());
    await draw(<WeekDoor day="2026-11-05" />, { review: 'tuesday' });
    expect(marked(), 'a Thursday when the review is on Tuesday').toBe('false');
    act(() => root!.unmount());
    await draw(<WeekDoor day="2026-11-03" />, { review: 'tuesday' });
    expect(marked(), 'a Tuesday').toBe('true');
    expect(document.body.textContent).toContain(en.pages.weeklyReview.reviewDay);
  });

  it('Later names that day, in both languages', async () => {
    const { rpc } = await import('@/core/db/rpc');
    const { NudgeItemRow } = await import('../../../src/modules/weekly-review/screens/WeeklyReview');
    const { Toaster } = await import('../../../src/ui/Toast');
    const item = {
      kind: 'task',
      id: 't1',
      number: 990001,
      title: 'Made-up call',
      day: '2026-11-05',
    } as unknown as ReviewItem;
    rpcAnswers.task_nudge_later = { request_id: null };
    for (const [locale, said] of [
      ['en', 'Put off until next Tuesday'],
      ['ar', 'أُجّلت إلى الثلاثاء القادم'],
    ] as const) {
      await draw(
        <>
          <NudgeItemRow
            item={item}
            task={{ id: 't1', title: 'Made-up call', day: '2026-11-05' } as never}
            categories={[]}
          />
          <Toaster />
        </>,
        { review: 'tuesday', locale },
      );
      await act(async () => (document.querySelector('[data-nudge-later]') as HTMLElement).click());
      await act(async () => new Promise((r) => setTimeout(r, 60)));
      expect(rpc).toHaveBeenCalledWith('task_nudge_later', { p_id: 't1' });
      expect(document.body.textContent).toContain(said);
      act(() => root!.unmount());
      document.body.innerHTML = '';
    }
  });
});

describe('Landing 83 · 5. a locked e-mail is told the minutes that were set', () => {
  const submit = async () => {
    await act(async () => {
      document.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    await act(async () => {});
  };
  const EN = 'Too many attempts. Try again in 40 minutes or ask your admin.';

  it('on the sign-in page, in both languages', async () => {
    for (const [locale, minutes, said] of [
      ['en', 40, EN],
      ['en', undefined, 'Too many attempts. Try again in 15 minutes or ask your admin.'],
      ['ar', 40, 'محاولات كثيرة. حاول مجددًا بعد 40 دقيقة أو اطلب المساعدة من أحد المسؤولين.'],
      ['ar', 10, 'محاولات كثيرة. حاول مجددًا بعد 10 دقائق أو اطلب المساعدة من أحد المسؤولين.'],
    ] as const) {
      await draw(<PasswordDoor next={null} refusal={null} />, { minutes, locale });
      const [mail, password] = [...document.querySelectorAll('input')];
      type(mail!, 'made.up@example.test');
      type(password!, 'made-up-password');
      await submit();
      expect(text('[data-door-alert]')).toContain(said);
      act(() => root!.unmount());
      document.body.innerHTML = '';
    }
  });

  it('on Choose a new password and on My profile', async () => {
    await draw(<SetPassword next="/" />, { minutes: 40 });
    for (const box of document.querySelectorAll('input')) type(box, 'made-up-password');
    await submit();
    expect(document.body.textContent).toContain(EN);
    act(() => root!.unmount());
    document.body.innerHTML = '';
    await draw(<PasswordSection />, { minutes: 40 });
    for (const box of document.querySelectorAll('input')) type(box, 'made-up-password');
    await act(async () => (document.querySelector('[data-password-save]') as HTMLElement).click());
    await act(async () => {});
    expect(document.body.textContent).toContain(EN);
  });
});

describe('Landing 83 · 6. changing them', () => {
  const lock = {
    key: 'auth.sign_in_lock',
    label_key: 'setting.auth.sign_in_lock',
    schema: {
      type: 'object',
      required: ['tries', 'minutes', 'checks'],
      properties: {
        tries: { type: 'integer', minimum: 3, maximum: 10 },
        minutes: { type: 'integer', minimum: 10, maximum: 60 },
        checks: { type: 'integer', minimum: 10, maximum: 40 },
      },
    },
    default: { tries: 5, minutes: 15, checks: 20 },
    effective_dated: false,
    value: { tries: 5, minutes: 15, checks: 20 },
    rows: [],
  };
  const department = [{ id: 'd1', name_en: 'Test department', name_ar: 'قسم تجريبي' }];
  const card = (def: object, locale: 'en' | 'ar' = 'en') =>
    draw(<SettingCard def={def as never} departments={department} canEdit today="2026-11-05" />, { locale });
  const change = () => act(async () => (document.querySelector('[data-setting-change]') as HTMLElement).click());

  it('the lock reads in words, its boxes say how far they go, and a number past them cannot be saved', async () => {
    await card(lock);
    expect(text('[data-setting-value]')).toBe('Wrong passwords: 5 · Minutes locked: 15 · Attempts at most: 20');
    await change();
    const dialog = document.querySelector('[role="dialog"]')!;
    for (const label of ['Wrong passwords (3 to 10)', 'Minutes locked (10 to 60)', 'Attempts at most (10 to 40)'])
      expect(dialog.textContent, label).toContain(label);
    const save = () => document.querySelector('[data-setting-save]') as HTMLButtonElement;
    const reason = dialog.querySelector('textarea')!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(reason, 'made up');
      reason.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const tries = dialog.querySelector('input[inputmode="decimal"]')!;
    for (const [value, off] of [
      ['4', false],
      ['2', true],
      ['11', true],
      ['4,5', true], // the browser's number box made it 45
      ['٤', false],
      ['', true],
    ] as const) {
      type(tries, value);
      expect(save().disabled, `tries "${value}"`).toBe(off);
    }
  });

  it('none of the three offers a department of its own; another setting still does', async () => {
    const weekend = {
      ...lock,
      key: 'work.weekend_days',
      label_key: 'setting.work.weekend_days',
      schema: { type: 'array', items: { enum: ['friday', 'saturday', 'sunday'] }, minItems: 1, maxItems: 6 },
      value: ['friday', 'saturday'],
    };
    const review = {
      ...lock,
      key: 'work.review_day',
      label_key: 'setting.work.review_day',
      schema: { enum: ['thursday', 'tuesday'] },
      value: 'thursday',
    };
    const other = { ...review, key: 'work.week_starts_on', label_key: 'setting.work.week_starts_on' };
    for (const [def, offered] of [
      [lock, false],
      [weekend, false],
      [review, false],
      [other, true],
    ] as const) {
      await card(def);
      await change();
      const labels = [...document.querySelectorAll('[role="dialog"] label')].map((l) => l.textContent);
      expect(labels.includes(en.settings.setting.department), def.key).toBe(offered);
      act(() => root!.unmount());
      document.body.innerHTML = '';
    }
    await card(weekend, 'ar');
    expect(text('[data-setting-value]'), 'the days read in Arabic').toBe('الجمعة · السبت');
  });

  it('the days off are kept in the order of the week, whatever order they are ticked in', async () => {
    const chosen: unknown[] = [];
    const { SchemaEditor } = await import('../../../src/modules/settings/screens/SchemaEditor');
    await draw(
      <SchemaEditor
        id="w"
        settingKey="work.weekend_days"
        label="Weekend days"
        schema={{ type: 'array', items: { enum: ['sunday', 'thursday', 'friday', 'saturday'] } } as never}
        value={['friday', 'saturday']}
        onChange={(v) => chosen.push(v)}
      />,
    );
    const box = (n: number) => document.querySelectorAll('[role="checkbox"]')[n] as HTMLElement;
    await act(async () => box(1).click());
    await act(async () => box(3).click());
    expect(chosen).toEqual([['thursday', 'friday', 'saturday'], ['friday']]);
  });

  it('the Settings log says the three in words, in both languages', async () => {
    const { createTranslator } = await import('next-intl');
    const { settingValueWords } = await import('../../../src/ui/record/diff-words');
    const say = (locale: 'en' | 'ar', key: string, value: unknown) =>
      settingValueWords(
        createTranslator({ locale, messages: (locale === 'en' ? en : ar) as never }) as never,
        key,
        value,
        (_f, v) => `raw ${JSON.stringify(v)}`,
      );
    expect(say('en', 'work.review_day', 'tuesday')).toBe('Tuesday');
    expect(say('ar', 'work.review_day', 'tuesday')).toBe('الثلاثاء');
    expect(say('ar', 'work.weekend_days', ['friday', 'saturday'])).toBe('الجمعة · السبت');
    expect(say('en', 'auth.sign_in_lock', { tries: 3, checks: 20, minutes: 25 })).toBe(
      'Wrong passwords: 3 · Attempts at most: 20 · Minutes locked: 25',
    );
    expect(say('en', 'made.up', 'as_it_is'), 'a value with no words is left to the screen').toBe('raw "as_it_is"');
  });
});
