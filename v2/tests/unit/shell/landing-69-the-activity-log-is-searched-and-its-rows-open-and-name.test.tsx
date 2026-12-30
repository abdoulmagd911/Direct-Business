// @vitest-environment jsdom
/**
 * Landing 69 — the Activity page on screen (the review of 2 Dec):
 *   F-18  a search box: Enter writes the typed words into the address beside the other filters, the box opens with the
 *         words the address holds, and "Show earlier" asks for older pages of the same search; filters that leave
 *         nothing say so with a way out; the Settings log is searched over the words its rows show;
 *   F-21  a contact's, a side's, a note's, a comment's or a file's line opens the record it lives on, where the log
 *         names it — and stays plain text where it does not;
 *   F-22  a changed field that points at another record reads by that record's name in the language on screen, never
 *         "— → —";
 *   F-23  a kind of record with no word of its own reads in plain words, never by the name the code calls it.
 * Every value is made up (rule 7).
 * Sabotage: tests/sabotage/landing-69.mjs.
 */
import { NextIntlClientProvider } from 'next-intl';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import type { HistoryRow } from '../../../src/ui/record/history';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
(globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

type Call = { fn: string; args: Record<string, unknown> };
const seen = vi.hoisted(() => ({ pushed: [] as string[], calls: [] as Call[] }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: (to: string) => void seen.pushed.push(to), refresh: () => {} }),
  usePathname: () => '/activity',
}));
vi.mock('@/core/db/rpc', () => ({
  rpc: async (fn: string, args: Record<string, unknown>) => {
    seen.calls.push({ fn, args });
    return [];
  },
}));
// two kinds of record: one with a word of its own, one the catalog has no word for
vi.mock('@/core/registry', () => ({
  modules: [
    {
      entities: [
        { key: 'task', label: 'entity.task' },
        { key: 'made_up_kind', label: 'entity.made_up_kind' },
      ],
      settings: [{ key: 'app.default_theme', group: 'settings.app' }],
    },
  ],
}));
// The kit's Select and date box open in a layer jsdom cannot press: plain boxes stand in for them here.
vi.mock('@/ui/Select', () => ({
  Select: ({
    value,
    onValueChange,
    options,
    id,
  }: {
    value?: string;
    onValueChange: (v: string) => void;
    options: { value: string; label: string }[];
    id?: string;
  }) => (
    <select id={id} data-stub-select value={value ?? ''} onChange={(e) => onValueChange(e.target.value)}>
      <option value="" />
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  ),
}));
vi.mock('@/ui/DatePicker', () => ({ DatePicker: () => <input data-stub-date readOnly /> }));

const { ActivityScreen } = await import('../../../src/modules/settings/screens/ActivityScreen');

const PERSON = '11111111-1111-4111-8111-111111111111';
const PARTNER = '22222222-2222-4222-8222-222222222222';
const TIER = '33333333-3333-4333-8333-333333333333';
const OTHER = '44444444-4444-4444-8444-444444444444';
const ORG = {
  departments: [],
  teams: [],
  roles: [],
  people: [{ id: PERSON, full_name_en: 'TEST Person A', full_name_ar: 'شخص تجريبي' }],
} as never;
const ME = { person: { id: PERSON }, levels: { activity: 'view', 'settings.app': 'full' }, capabilities: [] } as never;

const row = (request_id: string, changes: HistoryRow['changes'], more: Partial<HistoryRow> = {}): HistoryRow => ({
  request_id,
  at: '2026-12-02T05:30:00Z',
  actor_id: PERSON,
  kind: 'ui',
  label_key: null,
  label_args: null,
  reason: null,
  undone: false,
  undo_of: null,
  changes,
  ...more,
});

let root: Root | null = null;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
  seen.pushed.length = 0;
  seen.calls.length = 0;
});
const draw = (
  over: {
    rows?: HistoryRow[];
    tab?: string;
    filters?: Partial<{ actor: string; entity: string; since: string; person: string; q: string }>;
    earlier?: boolean;
    locale?: 'en' | 'ar';
  } = {},
) => {
  const locale = over.locale ?? 'en';
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  act(() => {
    root!.render(
      <NextIntlClientProvider locale={locale} messages={locale === 'en' ? en : ar} timeZone="Asia/Riyadh">
        <ActivityScreen
          me={ME}
          tab={over.tab ?? 'changes'}
          org={ORG}
          rows={over.rows ?? []}
          signIns={[]}
          deleted={[]}
          filters={{ actor: '', entity: '', since: '', person: '', q: '', ...over.filters }}
          priorities={[]}
          earlier={over.earlier}
          sinceIso={null}
        />
      </NextIntlClientProvider>,
    );
  });
};
const q = (sel: string) => document.querySelector(sel);
const setInput = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
const type = (box: Element, value: string) =>
  act(() => {
    setInput.call(box, value);
    box.dispatchEvent(new Event('input', { bubbles: true }));
  });
const submit = (form: Element) =>
  act(() => {
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  });
const params = (address: string) => Object.fromEntries(new URL(address, 'http://made-up.test').searchParams);

const aTask = row('r-task', [
  { entity: 'task', id: 't1', action: 'update', fields: ['title'], before: { title: 'A' }, after: { title: 'B' } },
]);

describe('F-18 — the Activity page has a search', () => {
  it('a search box sits with the filters on Changes', () => {
    draw({ rows: [aTask] });
    const box = q('[data-activity-filters] [data-activity-search]') as HTMLInputElement;
    expect(box, 'the search box').not.toBeNull();
    expect(box.type).toBe('search');
    expect(box.placeholder).toBe('Search the log…');
  });
  it('Enter writes the typed words into the address, beside the filters already on', () => {
    draw({ rows: [aTask], filters: { actor: PERSON, since: '2026-12-02' } });
    type(q('[data-activity-search]')!, '  Made   up Org ');
    expect(seen.pushed, 'typing alone asks for nothing').toEqual([]);
    submit(q('[data-activity-search-form]')!);
    expect(seen.pushed).toHaveLength(1);
    expect(params(seen.pushed[0]!)).toEqual({ tab: 'changes', actor: PERSON, since: '2026-12-02', q: 'Made up Org' });
  });
  it('the box opens with the words the address holds, and emptying it asks for everything again', () => {
    draw({ rows: [aTask], filters: { q: 'made up' } });
    const box = q('[data-activity-search]') as HTMLInputElement;
    expect(box.value).toBe('made up');
    type(box, '');
    expect(params(seen.pushed[0]!), 'the search is off the address').toEqual({ tab: 'changes' });
  });
  it('"Show earlier" asks for older pages of the same search', async () => {
    draw({ rows: [aTask], filters: { q: 'made up' }, earlier: true });
    await act(async () => {
      (q('[data-activity-load-earlier]') as HTMLButtonElement).click();
    });
    const asked = seen.calls.find((c) => c.fn === 'activity');
    expect(asked?.args.p_q).toBe('made up');
    expect(asked?.args.p_before_id).toBe('r-task');
    expect(asked?.args.p_limit, 'one more than a page: it says whether older ones wait (V790)').toBe(501);
    expect(q('[data-activity-load-earlier]'), 'the last page was read, so nothing older is offered').toBeNull();
  });
  it('filters that leave nothing say so, with the way back to the whole log', () => {
    draw({ rows: [], filters: { q: 'nothing says this', actor: PERSON } });
    expect(document.body.textContent).toContain('Nothing in the log matches');
    expect(document.body.textContent).not.toContain('No changes yet');
    act(() => (q('[data-activity-clear]') as HTMLButtonElement).click());
    expect(params(seen.pushed[0]!)).toEqual({ tab: 'changes' });
  });
  it('an empty log with no filter on still says there are no changes yet', () => {
    draw({ rows: [] });
    expect(document.body.textContent).toContain('No changes yet');
    expect(q('[data-activity-clear]')).toBeNull();
  });
  it('says it in Arabic', () => {
    draw({ rows: [], filters: { q: 'لا شيء' }, locale: 'ar' });
    expect(document.body.textContent).toContain(ar.activity.noMatch);
    expect((q('[data-activity-search]') as HTMLInputElement).placeholder).toBe(ar.activity.filters.searchPlaceholder);
  });
  it('the Settings log is searched over the words its rows show', () => {
    const setting = (id: string, value: string, reason: string) =>
      row(
        id,
        [
          {
            entity: 'setting',
            id,
            action: 'insert',
            fields: ['key', 'value'],
            before: null,
            after: { key: 'app.default_theme', value },
          },
        ],
        { reason },
      );
    const rows = [setting('s1', 'dark', 'made up: the night shift'), setting('s2', 'light', 'made up: the day shift')];
    draw({ tab: 'settings', rows });
    expect(document.querySelectorAll('[data-setting-log-title]')).toHaveLength(2);
    act(() => root?.unmount());
    document.body.innerHTML = '';
    draw({ tab: 'settings', rows, filters: { q: 'night' } });
    expect(document.querySelectorAll('[data-setting-log-title]')).toHaveLength(1);
    expect(document.body.textContent).toContain('the night shift');
    expect(document.body.textContent).not.toContain('the day shift');
  });
});

describe('F-21 — a line opens the record it lives on', () => {
  const contact = (home: HistoryRow['home']) =>
    row(
      'r-contact',
      [
        {
          entity: 'contact',
          id: 'c1',
          action: 'update',
          fields: ['phone'],
          before: { phone: '0500000001' },
          after: { phone: '0500000002' },
        },
      ],
      { home },
    );
  const title = () => q('[data-history-row] .font-medium') as HTMLElement;

  it('a contact’s line is a link to its organisation', () => {
    draw({ rows: [contact({ entity: 'partner', id: PARTNER })] });
    expect(title().tagName).toBe('A');
    expect(title().getAttribute('href')).toBe(`/partners/${PARTNER}`);
    expect(title().textContent).toContain('Contact changed');
  });
  it('so are a side’s, a note’s, a comment’s and a file’s, each to the record the log names', () => {
    for (const [entity, home, href] of [
      ['partner_side', { entity: 'partner', id: PARTNER }, `/partners/${PARTNER}`],
      ['note', { entity: 'partner', id: PARTNER }, `/partners/${PARTNER}`],
      ['comment', { entity: 'task', id: 'TSK-1' }, '/tasks/TSK-1'],
      ['file_link', { entity: 'achievement', id: 'a1' }, '/kpis/achievements/a1'],
    ] as const) {
      draw({
        rows: [
          row(
            'r',
            [{ entity, id: 'x1', action: 'update', fields: ['body'], before: { body: 'a' }, after: { body: 'b' } }],
            {
              home,
            },
          ),
        ],
      });
      expect(title().getAttribute('href'), entity).toBe(href);
      act(() => root?.unmount());
      root = null;
      document.body.innerHTML = '';
    }
  });
  it('a line with no home named stays plain text — never a link to nowhere', () => {
    draw({ rows: [contact(null)] });
    expect(title().tagName).toBe('SPAN');
    expect(q('[data-history-row] a[href^="/partners/"]')).toBeNull();
  });
  it('a home of a kind with no page is no link either', () => {
    draw({ rows: [contact({ entity: 'stage', id: 's1' })] });
    expect(title().tagName).toBe('SPAN');
  });
  it('a home on the Pipeline opens there (V700)', () => {
    draw({ rows: [contact({ entity: 'opportunity', id: 'o1' })] });
    expect(title().getAttribute('href')).toBe('/pipeline?card=o1');
  });
  it('and a home in Reports opens the report (V727)', () => {
    draw({ rows: [contact({ entity: 'report', id: 'r1' })] });
    expect(title().getAttribute('href')).toBe('/reports/r1');
  });
  it('a record with a page of its own still opens itself, whatever home is named', () => {
    draw({ rows: [{ ...aTask, home: { entity: 'partner', id: PARTNER } }] });
    expect(title().getAttribute('href')).toBe('/tasks/t1');
  });
});

describe('F-22 — a field that points at another record reads by its name', () => {
  const tierChange = (names: HistoryRow['names']) =>
    row(
      'r-side',
      [
        {
          entity: 'partner_side',
          id: 's1',
          action: 'update',
          fields: ['tier_id'],
          before: { tier_id: null },
          after: { tier_id: TIER },
        },
      ],
      { names },
    );
  const chip = () => q('[data-history-field="tier_id"]')!.textContent;

  it('names the tier, never "— → —"', () => {
    draw({ rows: [tierChange({ [TIER]: { en: 'Made Up Tier', ar: 'فئة تجريبية' } })] });
    expect(chip()).toBe('Tier: — → Made Up Tier');
  });
  it('in Arabic by its Arabic name, and by the English one where it has no Arabic', () => {
    draw({ rows: [tierChange({ [TIER]: { en: 'Made Up Tier', ar: 'فئة تجريبية' } })], locale: 'ar' });
    expect(chip()).toContain('فئة تجريبية');
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = '';
    draw({ rows: [tierChange({ [TIER]: { en: 'Made Up Tier', ar: null } })], locale: 'ar' });
    expect(chip()).toContain('Made Up Tier');
  });
  it('a name one line carries serves the other lines of the page too', () => {
    draw({
      rows: [tierChange({ [TIER]: { en: 'Made Up Tier', ar: null } }), { ...tierChange(null), request_id: 'r2' }],
    });
    const chips = [...document.querySelectorAll('[data-history-field="tier_id"]')].map((c) => c.textContent);
    expect(chips).toEqual(['Tier: — → Made Up Tier', 'Tier: — → Made Up Tier']);
  });
  it('an id the log gives no name for stays a dash — never the id itself', () => {
    draw({ rows: [tierChange({ [OTHER]: { en: 'Made Up Other', ar: null } })] });
    expect(chip()).toBe('Tier: — → —');
    expect(document.body.textContent).not.toContain(TIER);
  });
  it('a person’s id still reads by the person’s name', () => {
    draw({
      rows: [
        row('r-owner', [
          {
            entity: 'task',
            id: 't1',
            action: 'update',
            fields: ['owner_id'],
            before: { owner_id: null },
            after: { owner_id: PERSON },
          },
        ]),
      ],
    });
    expect(q('[data-history-field="owner_id"]')!.textContent).toContain('TEST Person A');
  });
});

describe('F-23 — the What filter says words, never the code’s names', () => {
  const what = () =>
    [...document.querySelectorAll('[data-stub-select]')]
      .map((s) => [...(s as HTMLSelectElement).options].map((o) => o.textContent))
      .find((labels) => labels.includes('Task'))!;

  it('a kind with no word of its own reads in plain words', () => {
    draw({ rows: [aTask] });
    expect(what()).toContain('Made up kind');
    expect(what().join(' ')).not.toContain('made_up_kind');
  });
  it('no choice carries an underscore', () => {
    draw({ rows: [aTask] });
    for (const label of what()) expect(label, label ?? '').not.toMatch(/_/);
  });
});
