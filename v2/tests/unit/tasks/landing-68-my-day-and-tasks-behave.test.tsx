// @vitest-environment jsdom
/**
 * Landing 68 — My day and Tasks behaviour (the review of 2 Dec). The screen's part:
 *  1. B1 · A done task's tick unticks it: it asks first, then the database reopens the task (`api.task_reopen`).
 *     A cancelled task's mark stays a picture.
 *  2. B2 · "The rest of today" opens the way the database says this person reads it; the switch is named ("Group
 *     by"); a choice is saved on the person's profile and leaves the browser once saved.
 *  3. B8 · Edit holds the partner, the project, the Responsible (Hand over) and the helpers, and sends only what
 *     changed — with the kind of work that goes with it.
 *  4. B3 · The weekly review lists tasks finished before this week under their own heading, not "Done this week".
 *  5. B4 · "Enter a number" leaves as soon as the number is changed.
 *  6. B5 · A page's own saved views are drawn before the saved ones are read, and stay if that read fails.
 * The database's part (B1, B2, B6): TSK-08, REST-01 and VIEW-02. Every value is made up.
 * Sabotages: tests/sabotage/landing-68.mjs.
 */
import { NextIntlClientProvider } from 'next-intl';
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import { restViewOf } from '../../../src/modules/my-day/logic';
import type { TodayTask } from '../../../src/modules/my-day/types';
import { whereChanges } from '../../../src/modules/tasks/rules';
import type { TaskDetail } from '../../../src/modules/tasks/types';
import type { UnloggedAnswer, WeeklyReviewAnswer } from '../../../src/modules/weekly-review/types';
import { ME, OTHER, STATUSES, row } from './fixtures';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
(globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
(globalThis as { matchMedia?: unknown }).matchMedia = () => ({ matches: false, addListener() {}, removeListener() {} });
Element.prototype.scrollIntoView = () => {};

const TEAM = '33333333-3333-4333-8333-333333333333';
const PARTNER = '44444444-4444-4444-8444-444444444444';
const PROJECT = '66666666-6666-4666-8666-666666666666';
const { rpcMock } = vi.hoisted(() => ({ rpcMock: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
  usePathname: () => '/my-day',
}));
vi.mock('@/core/auth/me-context', () => ({
  useMe: () => ({
    person: { id: ME, team_id: TEAM },
    capabilities: ['tasks.assign'],
    levels: { tasks: 'full', kpis: 'full' },
  }),
  useMaybeMe: () => null,
}));
vi.mock('@/core/db/rpc', () => ({ rpc: rpcMock }));
vi.mock('@/ui/Toast', () => ({ toast: new Proxy({}, { get: () => vi.fn(() => 't1') }) }));

const { DoneTick } = await import('../../../src/modules/tasks/screens/StatusControl');
const { TodayBlock } = await import('../../../src/modules/my-day/screens/TodayBlock');
const { TaskEditForm } = await import('../../../src/modules/tasks/screens/TaskRecord');
const { WeeklyReview } = await import('../../../src/modules/weekly-review/screens/WeeklyReview');
const { SavedViewsBar } = await import('../../../src/ui/SavedViewsBar');

let root: Root | null = null;
let host: HTMLElement | null = null;
afterEach(() => {
  if (root) act(() => root!.unmount());
  host?.remove();
  root = null;
  host = null;
  document.body.innerHTML = '';
  rpcMock.mockReset();
  window.localStorage.clear();
});
const mount = async (node: ReactNode, locale: 'en' | 'ar' = 'en') => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () => {
    root!.render(
      <NextIntlClientProvider locale={locale} messages={locale === 'ar' ? ar : en} timeZone="Asia/Riyadh">
        {node}
      </NextIntlClientProvider>,
    );
  });
  await settle();
  return host;
};
const settle = async () => {
  await act(async () => {
    for (let i = 0; i < 5; i++) await Promise.resolve();
  });
};
const one = <T extends Element = HTMLElement>(sel: string) => document.body.querySelector<T>(sel);
const press = async (sel: string) => {
  await act(async () => {
    (one(sel) as HTMLElement).click();
  });
  await settle();
};
const type = (box: HTMLInputElement, words: string) => {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  act(() => {
    set.call(box, words);
    box.dispatchEvent(new Event('input', { bubbles: true }));
  });
};

describe('B1 · a done task is unticked', () => {
  const done = row({ id: 't1', number: 'TSK-2026-0201', title: 'Made-up call', status: 'done', meaning: 'done' });

  it('> the tick of a done task is a button; it asks first, then reopens the task through the database', async () => {
    rpcMock.mockResolvedValue({ request_id: 'r1' });
    await mount(<DoneTick task={done} statuses={STATUSES} title={done.title} />);
    const tick = one<HTMLButtonElement>('[data-undone-tick]')!;
    expect(tick, 'a done task has an untick').not.toBeNull();
    expect(tick.getAttribute('aria-label')).toBe('Mark “Made-up call” not done');
    expect(rpcMock, 'nothing is written by drawing it').not.toHaveBeenCalled();
    await press('[data-undone-tick]');
    expect(document.body.textContent, 'it asks before it reopens').toContain('Not done after all?');
    expect(rpcMock).not.toHaveBeenCalled();
    const confirm = [...document.body.querySelectorAll('button')].find((b) => b.textContent === 'Reopen')!;
    await act(async () => {
      confirm.click();
    });
    await settle();
    expect(rpcMock.mock.calls, 'the database reopens it: the screen names no status').toEqual([
      ['task_reopen', { p_id: 't1' }],
    ]);
  });

  it('> a cancelled task’s mark is a picture, and an open task keeps its tick', async () => {
    const cancelled = row({ id: 't2', title: 'Made-up dropped', status: 'cancelled', meaning: 'cancelled' });
    await mount(<DoneTick task={cancelled} statuses={STATUSES} title={cancelled.title} />);
    expect(one('button'), 'a cancelled task has nothing to press').toBeNull();
    act(() => root!.unmount());
    host!.remove();
    await mount(<DoneTick task={row({ id: 't3', title: 'Made-up open' })} statuses={STATUSES} title="Made-up open" />);
    expect(one('[data-done-tick]')).not.toBeNull();
    expect(one('[data-undone-tick]')).toBeNull();
  });

  it('> the untick reads in Arabic', async () => {
    await mount(<DoneTick task={done} statuses={STATUSES} title={done.title} />, 'ar');
    expect(one('[data-undone-tick]')!.getAttribute('aria-label')).toBe('إلغاء إنجاز “Made-up call”');
  });
});

describe('B2 · the rest of today opens as the person chose', () => {
  const task = (n: number, extra: Partial<TodayTask> = {}): TodayTask =>
    ({
      id: `id-${n}`,
      number: `TSK-${n}`,
      title: `Made-up task ${n}`,
      due_on: '2026-12-23',
      partner_id: null,
      partner_name: null,
      group: 'today',
      role: 'owner',
      type: 'call',
      type_en: 'Call',
      type_ar: 'مكالمة',
      ...extra,
    }) as TodayTask;
  const block = (view: 'kind' | 'priority') => (
    <TodayBlock
      tasks={[task(1), task(2, { starred: true })]}
      day="2026-12-23"
      statuses={STATUSES}
      due={{ due: [], next_at: null }}
      initialView={view}
      switchable
    />
  );

  it('> it opens on what the database says for this person, and an answer that says nothing reads by kind', async () => {
    expect(restViewOf('priority')).toBe('priority');
    expect(restViewOf('kind')).toBe('kind');
    expect(restViewOf(undefined)).toBe('kind');
    expect(restViewOf('made-up')).toBe('kind');
    await mount(block('priority'));
    expect(one('[data-today-block]')!.getAttribute('data-rest-view'), 'the four boxes, as this person chose').toBe(
      'priority',
    );
    expect(one('[data-today-group="do_now"]'), 'the Do now box is drawn').not.toBeNull();
    expect(
      rpcMock.mock.calls.some((c) => c[0] === 'my_day_view_set'),
      'opening it saves nothing',
    ).toBe(false);
  });

  it('> the switch is named, in both languages', async () => {
    await mount(block('kind'));
    expect(one('[data-rest-switch-name]')!.textContent).toBe('Group by');
    expect(one('[data-rest-switch]')!.getAttribute('aria-labelledby')).toBe(one('[data-rest-switch-name]')!.id);
    act(() => root!.unmount());
    host!.remove();
    await mount(block('kind'), 'ar');
    expect(one('[data-rest-switch-name]')!.textContent).toBe('التجميع حسب');
  });

  it('> a choice is saved for the person, and leaves this browser once the database holds it', async () => {
    let saved: (v: unknown) => void = () => {};
    rpcMock.mockImplementation((name: string) =>
      name === 'my_day_view_set' ? new Promise((ok) => (saved = ok)) : Promise.resolve([]),
    );
    await mount(block('kind'));
    await press('[data-rest-view-option="priority"]');
    expect(one('[data-today-block]')!.getAttribute('data-rest-view')).toBe('priority');
    expect(
      rpcMock.mock.calls.filter((c) => c[0] === 'my_day_view_set'),
      'the choice goes to the person’s profile',
    ).toEqual([['my_day_view_set', { p_view: 'priority' }]]);
    expect(window.localStorage.getItem('my-day-rest-view'), 'kept here while the save is on its way').toBe('priority');
    await act(async () => {
      saved({ view: 'priority', request_id: 'r1' });
    });
    await settle();
    expect(window.localStorage.getItem('my-day-rest-view'), 'and gone once it is saved').toBeNull();
    // pressing the view already open saves nothing
    await press('[data-rest-view-option="priority"]');
    expect(rpcMock.mock.calls.filter((c) => c[0] === 'my_day_view_set').length).toBe(1);
  });
});

describe('B8 · Edit holds where the task belongs and who works on it', () => {
  it('> only what changed is sent, with the kind of work that goes with it', () => {
    const none = { partner: '', project: '' };
    expect(whereChanges(none, none), 'nothing changed, nothing sent').toEqual({});
    expect(whereChanges(none, { partner: PARTNER, project: '' })).toEqual({
      partner_id: PARTNER,
      work_type: 'client',
    });
    expect(whereChanges({ partner: PARTNER, project: '' }, none), 'the partner taken off: internal work').toEqual({
      partner_id: '',
      work_type: 'internal',
    });
    expect(
      whereChanges({ partner: PARTNER, project: '' }, { partner: '', project: PROJECT }),
      'a project brings its own partner: the partner is left to the database',
    ).toEqual({ project_id: PROJECT, work_type: 'client' });
    expect(
      whereChanges({ partner: PARTNER, project: PROJECT }, { partner: PARTNER, project: '' }),
      'taken off its project, the task keeps its partner',
    ).toEqual({ project_id: '', work_type: 'client' });
    expect(whereChanges({ partner: '', project: PROJECT }, none), 'off its project with no partner: internal').toEqual({
      project_id: '',
      partner_id: '',
      work_type: 'internal',
    });
  });

  const person = (id: string, name: string) => ({
    id,
    full_name_en: name,
    full_name_ar: null,
    badge_kind: 'none',
    badge_value: null,
    team_id: TEAM,
  });
  const lookups = {
    statuses: STATUSES,
    priorities: [],
    org: {
      departments: [],
      teams: [],
      roles: [],
      people: [person(ME, 'Made-up Lama'), person(OTHER, 'Made-up Nawaf')],
    },
    partners: [{ id: PARTNER, number: 'ORG-1', name_en: 'Made-up Travel House', name_ar: null }],
    projects: [{ id: PROJECT, number: 'PRJ-1', name_en: 'Made-up Launch', name_ar: null }],
    failed: [],
  } as never;
  const detail = {
    ...row({ id: 't9', number: 'TSK-2026-0209', title: 'Made-up visit', owner_id: ME }),
    notes: null,
    helpers: [OTHER],
    deputy_id: null,
    partner_id: null,
    project_id: null,
    version: 4,
    action_items: [],
    refs: [],
    contacts: [],
    status_history: [],
  } as unknown as TaskDetail;

  it('> the form offers the partner, the project, the Responsible with Hand over, and the helpers', async () => {
    let handed = 0;
    await mount(
      <TaskEditForm
        task={detail}
        lookups={lookups}
        mayHelp
        mayPlace={false}
        onHandOver={() => (handed += 1)}
        onClose={() => {}}
      />,
    );
    const form = one('[data-edit-task]')!;
    const labels = [...form.querySelectorAll('label')].map((l) => l.textContent);
    expect(labels).toEqual(['Title', 'Responsible', 'Helpers', 'Due', 'Partner', 'Project', 'Notes']);
    expect(one('[data-edit-responsible]')!.textContent).toContain('Made-up Lama');
    expect(one('[data-helper]')!.textContent, 'the helper is listed, to remove or add to').toContain('Made-up Nawaf');
    await press('[data-edit-hand-over]');
    expect(handed, 'Hand over opens its own box, with its reason').toBe(1);
  });

  it('> someone who may not hand over or change helpers is offered neither, and still edits the rest', async () => {
    await mount(<TaskEditForm task={detail} lookups={lookups} mayHelp={false} mayPlace={false} onClose={() => {}} />);
    expect(one('[data-edit-hand-over]')).toBeNull();
    expect(one('[data-helpers]')).toBeNull();
    expect(one('[data-edit-responsible]')!.textContent).toBe('Made-up Lama');
  });
});

describe('B3 and B4 · the weekly review', () => {
  const answer = {
    today: '2026-12-23',
    week: { from: '2026-12-20', to: '2026-12-26' },
    next_week: { from: '2026-12-27', to: '2027-01-02' },
    done: {
      total: 1,
      rows: [
        {
          kind: 'task',
          id: 'w1',
          number: 'TSK-2026-0301',
          title: 'Made-up done this week',
          day: '2026-12-22',
          partner_name_en: null,
          partner_name_ar: null,
          times: 0,
        },
      ],
    },
    slipped: { total: 0, rows: [] },
    next: { total: 0, rows: [] },
    notes: { total: 0, rows: [] },
  } as unknown as WeeklyReviewAnswer;
  const u = (id: string, title: string, day: string, this_week: boolean) => ({
    task_id: id,
    task_number: `TSK-${id}`,
    title,
    closed_at: `${day}T09:00:00+03:00`,
    owner_id: ME,
    day,
    this_week,
    partner_id: null,
    partner_name_en: null,
    partner_name_ar: null,
    routine: false,
  });
  const unlogged: UnloggedAnswer = {
    total: 3,
    rows: [
      u('w1', 'Made-up done this week', '2026-12-22', true),
      u('w2', 'Made-up done this week, past the list', '2026-12-21', true),
      u('o1', 'Made-up done in November', '2026-11-30', false),
    ],
  };
  const category = {
    id: 'c1',
    code: 'deal',
    name_en: 'Made-up deals',
    name_ar: 'صفقات',
    active: true,
    parent_id: null,
  };

  it('> a task finished before this week sits under its own heading, never under "Done this week"', async () => {
    await mount(<WeeklyReview answer={answer} unlogged={unlogged} categories={[category as never]} />);
    const week = one('[data-done-this-week]')!;
    expect(week.textContent).toContain('Made-up done this week');
    expect(week.textContent).toContain('Made-up done this week, past the list');
    expect(week.textContent, 'the November task is not in the week’s list').not.toContain('Made-up done in November');
    expect(one('[data-done-earlier-title]')!.textContent).toBe('Done before this week, not yet logged 1');
    expect(one('[data-done-earlier]')!.textContent).toContain('Made-up done in November');
    expect(
      one('[data-nudge-note]')!.textContent,
      'the note above counts them all, and no longer says "this week"',
    ).toContain('Not yet logged as an achievement');
  });

  it('> with nothing from earlier weeks there is no second heading; and it reads in Arabic', async () => {
    await mount(
      <WeeklyReview
        answer={answer}
        unlogged={{ total: 1, rows: [unlogged.rows[0]!] }}
        categories={[category as never]}
      />,
    );
    expect(one('[data-done-earlier-title]')).toBeNull();
    act(() => root!.unmount());
    host!.remove();
    await mount(<WeeklyReview answer={answer} unlogged={unlogged} categories={[category as never]} />, 'ar');
    expect(one('[data-done-earlier-title]')!.textContent).toContain('أُنجز قبل هذا الأسبوع ولم يُسجَّل بعد');
  });

  it('> "Enter a number" leaves as soon as a refused number is changed', async () => {
    await mount(
      <WeeklyReview
        answer={answer}
        unlogged={{ total: 1, rows: [unlogged.rows[0]!] }}
        categories={[category as never]}
      />,
    );
    await press('[data-nudge-log]');
    const form = one<HTMLFormElement>('[data-nudge-form]')!;
    const number = form.querySelector<HTMLInputElement>('input[inputmode="numeric"]')!;
    type(number, '0');
    await act(async () => {
      form.requestSubmit();
    });
    await settle();
    expect(form.textContent, 'a number outside what is allowed is refused in words').toContain('Enter a number');
    expect(rpcMock.mock.calls.some((c) => c[0] === 'achievement_log')).toBe(false);
    type(number, '500');
    expect(form.textContent, 'the refusal leaves when the number is changed to a valid one').not.toContain(
      'Enter a number',
    );
  });
});

describe('B5 · a page’s own saved views do not wait for the saved ones', () => {
  const bar = (
    <SavedViewsBar
      page="tasks"
      fixed={[{ key: 'all', label: 'All' }]}
      current="all"
      query={{}}
      onOpen={() => {}}
      canShare={false}
    />
  );
  const pills = () =>
    [
      ...document.body.querySelectorAll(
        '[data-saved-views] > button[data-view], [data-saved-view] > button:first-child',
      ),
    ].map((b) => b.textContent);

  it('> Starred, Need help and Mine are drawn while the saved views are still being read', async () => {
    rpcMock.mockImplementation(() => new Promise(() => {}));
    await mount(bar);
    expect(pills()).toEqual(['All', 'Starred', 'Need help', 'Mine']);
  });

  it('> and they stay when that read fails, beside the line that says so', async () => {
    rpcMock.mockRejectedValue(new Error('made up: no answer'));
    await mount(bar);
    expect(pills()).toEqual(['All', 'Starred', 'Need help', 'Mine']);
    expect(one('[data-views-failed]')).not.toBeNull();
  });

  it('> a saved view is listed after them once read', async () => {
    rpcMock.mockResolvedValue([
      {
        id: 'v1',
        name: 'Made-up view',
        query: {},
        shared: false,
        sort: 0,
        owner_id: ME,
        mine: true,
        default: false,
        version: 1,
      },
    ]);
    await mount(bar);
    expect(pills()).toEqual(['All', 'Starred', 'Need help', 'Mine', 'Made-up view']);
  });
});
