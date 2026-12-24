/**
 * Landing 62c — the appraisal's screens (the owner's order of 22 Dec 2026; V668, V667, V515). One appraisal's page
 * draws the template in reading order with the person's own column and, only when it was sent, the manager's; it
 * offers a reader what the database said they may do and nothing else; a locked appraisal offers nothing. The list
 * shows a figure only for a column that is fully scored, offers Start only when someone can be started and the HR file
 * only when something is locked. The plain arithmetic of the form and the HR file is tested on its own. Scores and
 * permissions are the database's (APR-02, APR-03): the pages draw what they were given. Every name and number is made up.
 * Sabotage: tests/sabotage/landing-62c.mjs.
 */
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import {
  csvCell,
  gapOf,
  gradeCounts,
  hrCsv,
  pointsOf,
  settled,
  sharesOf,
  stepCounts,
  treeOf,
  valuesOf,
  type Appraisal,
  type Can,
  type Home,
  type ListRow,
  type ScoredNode,
} from '../../../src/modules/appraisal/scoring';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));
const { AppraisalRecord } = await import('../../../src/modules/appraisal/screens/AppraisalRecord');
const { AppraisalScoring } = await import('../../../src/modules/appraisal/screens/AppraisalScoring');

const node = (over: Partial<ScoredNode> & Pick<ScoredNode, 'id' | 'kind' | 'code'>): ScoredNode => ({
  parent_id: null,
  title_en: `Made-up ${over.code}`,
  title_ar: `مختلق ${over.code}`,
  weight: 50,
  actual: null,
  target: null,
  pct: null,
  ...over,
});
const selfNodes: ScoredNode[] = [
  node({ id: 's1', kind: 'section', code: 'S1', weight: 100, pct: 85 }),
  node({ id: 'a', parent_id: 's1', kind: 'item', code: 'A', actual: 90, target: 100, pct: 90 }),
  node({ id: 'b', parent_id: 's1', kind: 'item', code: 'B', actual: 4, pct: 80 }),
];
const NOTHING: Can = {
  self: false,
  manager: false,
  target: false,
  next: null,
  send_back: false,
  acknowledge: false,
  lock: false,
};
const appraisal = (over: Partial<Appraisal> = {}): Appraisal => ({
  id: '00000000-0000-4000-8000-000000000001',
  cycle_id: '00000000-0000-4000-8000-0000000000c1',
  person_id: 'p1',
  evaluator_id: 'e1',
  step: 'self',
  reader: 'person',
  mine: true,
  version: 3,
  cycle: { name: 'Made-up 2026-27', starts_on: '2026-04-01', ends_on: '2027-03-31', pass_mark: 70 },
  person: { full_name_en: 'Test Person One', full_name_ar: 'شخص تجريبي ١', job_title_en: null, job_title_ar: null },
  evaluator: { full_name_en: 'Test Boss Two', full_name_ar: 'مدير تجريبي ٢' },
  self_closing_note: null,
  lead_closing_note: null,
  employee_signed_at: null,
  evaluator_signed_at: null,
  locked_at: null,
  final_pct_locked: null,
  grade_locked: null,
  self: { nodes: selfNodes, final_pct: 85, grade: 'Made-up Good', missing: 0 },
  manager: null,
  comments: { a: { self: 'Made-up self comment', manager: null } },
  meta: {
    a: {
      scoring: 'ratio',
      unit: 'deals',
      definition: 'Made-up definition',
      source: 'manual',
      direction: 'higher',
      rating_max: null,
      cap_pct: 120,
    },
    b: {
      scoring: 'rating',
      unit: null,
      definition: null,
      source: 'manual',
      direction: 'higher',
      rating_max: 5,
      cap_pct: 120,
    },
  },
  bands: [
    { label: 'Made-up Low', from_pct: 0, to_pct: 69.99 },
    { label: 'Made-up Good', from_pct: 70, to_pct: 100 },
  ],
  can: { ...NOTHING, self: true, next: 'manager_review' },
  ...over,
});
const managerColumn = {
  nodes: [
    node({ id: 's1', kind: 'section', code: 'S1', weight: 100, pct: 60 }),
    node({ id: 'a', parent_id: 's1', kind: 'item', code: 'A', actual: 60, target: 100, pct: 60 }),
    node({ id: 'b', parent_id: 's1', kind: 'item', code: 'B', actual: 3, pct: 60 }),
  ],
  final_pct: 60,
  grade: 'Made-up Low',
  missing: 0,
};

const record = (a: Appraisal, locale: 'en' | 'ar' = 'en') =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale={locale} messages={locale === 'ar' ? ar : en} timeZone="Asia/Riyadh">
      <AppraisalRecord a={a} />
    </NextIntlClientProvider>,
  );

const listRow = (over: Partial<ListRow> = {}): ListRow => ({
  id: '00000000-0000-4000-8000-000000000001',
  cycle_id: 'c1',
  person_id: 'p1',
  evaluator_id: 'e1',
  step: 'calibration',
  reader: 'evaluator',
  mine: false,
  person_en: 'Test Person One',
  person_ar: null,
  evaluator_en: 'Test Boss Two',
  evaluator_ar: null,
  self_pct: 85,
  self_missing: 0,
  manager_pct: 60,
  manager_missing: 0,
  grade: 'Made-up Low',
  final_pct_locked: null,
  grade_locked: null,
  locked_at: null,
  ...over,
});
const home = (over: Partial<Home> = {}): Home => ({
  me: 'e1',
  admin: false,
  me_has_manager: true,
  cycles: [
    {
      id: 'c1',
      name: 'Made-up 2026-27',
      starts_on: '2026-04-01',
      ends_on: '2027-03-31',
      status: 'open',
      pass_mark: 70,
      sections: [
        { code: 'S1', title_en: 'Made-up personal', title_ar: 'شخصي مختلق', weight: 70 },
        { code: 'S2', title_en: 'Made-up shared', title_ar: 'مشترك مختلق', weight: 30 },
      ],
    },
  ],
  appraisals: [listRow()],
  startable: [],
  ...over,
});
const list = (h: Home, cycle = 'c1') =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Riyadh">
      <AppraisalScoring home={h} cycle={cycle} me={{ full_name_en: 'Made-up Reader', full_name_ar: null }} />
    </NextIntlClientProvider>,
  );

/** Whether the button that carries a mark is drawn disabled. */
const shut = (html: string, mark: string) => {
  const at = html.indexOf(mark);
  expect(at, `${mark} is drawn`).toBeGreaterThan(-1);
  return /\sdisabled=""/.test(html.slice(html.lastIndexOf('<button', at), html.indexOf('>', at)));
};

describe('the appraisal’s arithmetic (Landing 62c)', () => {
  it('reads the template in order: a section, then what is under it; a node with no parent in the list stays on top', () => {
    const rows = treeOf([
      node({ id: 's1', kind: 'section', code: 'S1' }),
      node({ id: 's2', kind: 'section', code: 'S2' }),
      node({ id: 'g', parent_id: 's1', kind: 'group', code: 'G' }),
      node({ id: 'x', parent_id: 'g', kind: 'item', code: 'X' }),
      node({ id: 'y', parent_id: 's2', kind: 'item', code: 'Y' }),
      node({ id: 'z', parent_id: 'gone', kind: 'item', code: 'Z' }),
    ]);
    expect(rows.map((r) => `${r.node.code}:${r.depth}`)).toEqual(['S1:0', 'G:1', 'X:2', 'S2:0', 'Y:1', 'Z:0']);
  });

  it('gives each node its share of the whole, and the points a % earns of it', () => {
    const shares = sharesOf([
      node({ id: 's1', kind: 'section', code: 'S1', weight: 70 }),
      node({ id: 's2', kind: 'section', code: 'S2', weight: 30 }),
      node({ id: 'g', parent_id: 's1', kind: 'group', code: 'G', weight: 40 }),
      node({ id: 'x', parent_id: 'g', kind: 'item', code: 'X', weight: 25 }),
      node({ id: 'y', parent_id: 'g', kind: 'item', code: 'Y', weight: 15 }),
      node({ id: 'z', parent_id: 's2', kind: 'item', code: 'Z', weight: 7 }),
    ]);
    expect([...shares.entries()].map(([k, v]) => `${k}:${Math.round(v * 100) / 100}`)).toEqual([
      's1:70',
      'g:70',
      'x:43.75',
      'y:26.25',
      's2:30',
      'z:30',
    ]);
    expect(pointsOf(90, 25)).toBe(22.5);
    expect(pointsOf(null, 25)).toBeNull();
    expect(stepCounts([{ step: 'self' }, { step: 'locked' }, { step: 'self' }])).toMatchObject({
      self: 2,
      locked: 1,
      draft: 0,
    });
  });

  it('sends only what was typed: a cleared score as nothing, a cleared target not at all, and no value that is not a number', () => {
    expect(valuesOf({ self_value: ' 90 ', self_comment: ' Made-up ' })).toEqual({
      self_value: 90,
      self_comment: 'Made-up',
    });
    expect(valuesOf({ manager_value: '', manager_comment: '' })).toEqual({
      manager_value: null,
      manager_comment: null,
    });
    expect(valuesOf({ target: '' })).toEqual({});
    expect(valuesOf({ target: '12.5' })).toEqual({ target: 12.5 });
    expect(valuesOf({ self_value: 'ninety' })).toBeNull();
    expect(valuesOf({ self_value: '1e3' })).toBeNull();
  });

  it('treats a part-filled column as no score yet, and gives a gap only between two whole scores', () => {
    const part = settled(listRow({ manager_missing: 1, manager_pct: 30 }));
    expect(part).toEqual({ self: 85, manager: null, grade: null });
    expect(gapOf(part)).toBeNull();
    expect(gapOf(settled(listRow()))).toBe(-25);
    expect(settled(listRow({ final_pct_locked: 61, grade_locked: 'Made-up Locked' }))).toMatchObject({
      manager: 61,
      grade: 'Made-up Locked',
    });
  });

  it('counts the grades of whole scores only', () => {
    expect(
      gradeCounts([listRow(), listRow({ grade: 'Made-up Good' }), listRow(), listRow({ manager_missing: 2 })]),
    ).toEqual([
      { grade: 'Made-up Low', count: 2 },
      { grade: 'Made-up Good', count: 1 },
    ]);
  });

  it('writes the HR file with one column for each section, and no cell that a spreadsheet would run', () => {
    const csv = hrCsv(
      [
        {
          hr_number: '0042',
          name_en: 'Test Person, One',
          name_ar: null,
          cycle: 'Made-up 2026-27',
          sections: [
            { code: 'S1', title_en: 'Made-up section', pct: 60 },
            { code: 'S2', title_en: 'Made-up other', pct: 100 },
          ],
          final_pct: 68,
          grade: 'Made-up Low',
          // half past one at night in Riyadh: the day is Riyadh's, as on the appraisal's own page
          locked_at: '2027-04-01T22:30:00Z',
          evidence: '2026-05-01 · Made-up win · ACH-2026-0001',
        },
        {
          hr_number: null,
          name_en: '=Test Person Two',
          name_ar: null,
          cycle: 'Made-up 2026-27',
          sections: [{ code: 'S1', title_en: 'Made-up section', pct: 70 }],
          final_pct: 70,
          grade: 'Made-up Good',
          locked_at: null,
          evidence: '',
        },
      ],
      {
        number: 'HR number',
        name: 'Name',
        nameAr: 'Name (Arabic)',
        cycle: 'Cycle',
        final: 'Final %',
        grade: 'Grade',
        locked: 'Locked on',
        evidence: 'Evidence',
      },
    ).split('\r\n');
    expect(csv[0]).toBe(
      'HR number,Name,Name (Arabic),Cycle,Made-up section %,Made-up other %,Final %,Grade,Locked on,Evidence',
    );
    expect(csv[1]).toBe(
      '0042,"Test Person, One",,Made-up 2026-27,60,100,68,Made-up Low,2027-04-02,2026-05-01 · Made-up win · ACH-2026-0001',
    );
    expect(csv[2]).toBe(",'=Test Person Two,,Made-up 2026-27,70,,70,Made-up Good,,");
    expect(csvCell('a "quoted" word')).toBe('"a ""quoted"" word"');
  });
});

describe('one appraisal’s page (Landing 62c)', () => {
  it('gives the person their own column to fill in the self step, and no manager column', () => {
    const html = record(appraisal());
    expect(html).toContain('data-appraisal-side="self"');
    expect(html).not.toContain('data-appraisal-side="manager"');
    expect(html).toContain('aria-label="Self: Made-up A"');
    expect(html).toContain('data-appraisal-save');
    expect(html).toContain('data-appraisal-next="manager_review"');
    expect(html).toContain('Send to Test Boss Two');
    expect(html).toContain('Made-up definition');
    expect(html, 'each item says what it earns of its share').toContain('45 of 50');
    expect(html, 'and the section adds up').toContain('85 of 100');
    expect(html).toContain('Higher is better');
    expect(html).toContain('Rating out of 5');
  });

  it('offers nothing the database did not allow', () => {
    const html = record(appraisal({ can: NOTHING, step: 'manager_review' }));
    expect(html).not.toContain('data-appraisal-actions');
    expect(html).not.toContain('aria-label="Self: Made-up A"');
    expect(html).toContain('90 deals');
    expect(html).toContain('Made-up self comment');
  });

  it('shows the manager column only when it was sent, and lets the evaluator fill it', () => {
    const html = record(
      appraisal({
        reader: 'evaluator',
        mine: false,
        step: 'manager_review',
        manager: managerColumn,
        can: { ...NOTHING, manager: true, target: true, next: 'calibration' },
      }),
    );
    expect(html).toContain('data-appraisal-side="manager"');
    expect(html).toContain('aria-label="Manager: Made-up A"');
    expect(html).toContain('aria-label="Target: Made-up A"');
    expect(html).not.toContain('aria-label="Self: Made-up A"');
    expect(html).toContain('data-appraisal-next="calibration"');
  });

  it('offers the acknowledgement to the person and the lock to the evaluator, never both', () => {
    const person = record(
      appraisal({ step: 'calibration', manager: managerColumn, can: { ...NOTHING, acknowledge: true } }),
    );
    expect(person).toContain('data-appraisal-acknowledge');
    expect(person).not.toContain('data-appraisal-lock');
    const boss = record(
      appraisal({
        step: 'acknowledged',
        reader: 'evaluator',
        mine: false,
        manager: managerColumn,
        can: { ...NOTHING, lock: true },
      }),
    );
    expect(boss).toContain('data-appraisal-lock');
    expect(boss).not.toContain('data-appraisal-acknowledge');
  });

  it('says a column with nothing in it has no score, and what a part-filled one still misses', () => {
    const empty = record(
      appraisal({
        reader: 'evaluator',
        mine: false,
        step: 'manager_review',
        manager: { ...managerColumn, final_pct: 0, grade: 'Made-up Low', missing: 2 },
        can: { ...NOTHING, manager: true },
      }),
    );
    const tile = empty.slice(empty.indexOf('data-total="manager"'), empty.indexOf('data-appraisal-scored'));
    expect(tile).toContain('—');
    expect(tile).not.toContain('0%');
    expect(empty).toContain('0 of 2 scored');
    expect(empty).not.toContain('Made-up Low');
  });

  it('shows a locked appraisal with its fixed score, both signatures, and nothing to press', () => {
    const html = record(
      appraisal({
        step: 'locked',
        manager: managerColumn,
        can: NOTHING,
        final_pct_locked: 60,
        grade_locked: 'Made-up Low',
        employee_signed_at: '2027-04-01T09:00:00Z',
        locked_at: '2027-04-02T09:00:00Z',
        self_closing_note: 'Made-up acknowledgement',
        lead_closing_note: 'Made-up sign-off',
      }),
    );
    expect(html).not.toContain('data-appraisal-actions');
    expect(html).toContain('Final result');
    expect(html).toContain('Locked on 2 Apr 2027');
    expect(html).toContain('Nothing can be scored after locking.');
    expect(html, 'the grade reached is marked among the bands in force').toMatch(
      /aria-current="true"[^>]*>\s*<(?:span|bdi)[^>]*>Made-up Low/,
    );
    expect(html).toContain('Acknowledged by Test Person One on 1 Apr 2027');
    expect(html).toContain('Locked by Test Boss Two on 2 Apr 2027');
    expect(html).toContain('Made-up sign-off');
  });

  it('keeps the acknowledgement and the lock shut while an item has no manager score, and says why', () => {
    const part = { ...managerColumn, missing: 1 };
    const boss = record(
      appraisal({
        step: 'acknowledged',
        reader: 'evaluator',
        mine: false,
        manager: part,
        can: { ...NOTHING, lock: true },
      }),
    );
    expect(shut(boss, 'data-appraisal-lock')).toBe(true);
    expect(boss).toContain('1 item has no manager score yet.');
    const person = record(appraisal({ step: 'calibration', manager: part, can: { ...NOTHING, acknowledge: true } }));
    expect(shut(person, 'data-appraisal-acknowledge')).toBe(true);
    const whole = record(
      appraisal({
        step: 'acknowledged',
        reader: 'evaluator',
        mine: false,
        manager: managerColumn,
        can: { ...NOTHING, lock: true },
      }),
    );
    expect(shut(whole, 'data-appraisal-lock')).toBe(false);
    expect(whole).not.toContain('data-appraisal-unscored');
  });

  it('reads in Arabic with the Arabic names', () => {
    const html = record(appraisal(), 'ar');
    expect(html).toContain('شخص تجريبي ١');
    expect(html).toContain('مختلق A');
    expect(html).not.toContain('Made-up A');
  });
});

describe('the Scoring tab (Landing 62c)', () => {
  it('sets each person’s own score beside their manager’s, with the gap and the grade', () => {
    const html = list(home());
    const row = html.slice(
      html.indexOf('data-appraisal-row'),
      html.indexOf('</tr>', html.indexOf('data-appraisal-row')),
    );
    expect(row).toContain('85%');
    expect(row).toContain('60%');
    expect(row).toContain('-25');
    expect(row).toContain('Made-up Low');
  });

  it('lists who is not started, with Start only in their own cycle, and the HR file only once something is locked', () => {
    const plain = list(home());
    expect(plain).not.toContain('data-appraisal-start=');
    expect(shut(plain, 'data-appraisal-export')).toBe(true);
    expect(plain).toContain('No appraisal is locked yet.');
    const more = list(
      home({
        appraisals: [listRow({ step: 'locked', final_pct_locked: 60, grade_locked: 'Made-up Low' })],
        startable: [
          { cycle_id: 'c1', person_id: 'p9', person_en: 'Test Person Nine', person_ar: null, has_manager: true },
        ],
      }),
    );
    expect(more).toContain('data-appraisal-start="p9"');
    expect(more).toContain('Not started');
    expect(shut(more, 'data-appraisal-export')).toBe(false);
    const elsewhere = list(
      home({
        startable: [
          { cycle_id: 'c2', person_id: 'p9', person_en: 'Test Person Nine', person_ar: null, has_manager: true },
        ],
      }),
    );
    expect(elsewhere, 'a person who can be started in another cycle is not offered here').not.toContain(
      'data-appraisal-start=',
    );
  });

  it('says in plain words why a person with no manager cannot be started, and where to set one', () => {
    const html = list(
      home({
        admin: true,
        startable: [
          { cycle_id: 'c1', person_id: 'p8', person_en: 'Test Person Eight', person_ar: null, has_manager: false },
        ],
      }),
    );
    expect(html).toContain('Test Person Eight has no manager. Set their manager first, then start the appraisal.');
    expect(html).toContain('href="/people/p8"');
    expect(html).not.toContain('data-appraisal-start="p8"');
    expect(list(home({ me_has_manager: false, appraisals: [] }))).toContain(
      'You have no manager set, so your appraisal cannot be started.',
    );
  });

  it('shows the cycle’s section weights as shares of the whole, and counts the appraisals at each step', () => {
    const html = list(home());
    expect(html).toMatch(/data-section-weight="S1"[^>]*>Made-up personal <span[^>]*>70%/);
    expect(html).toMatch(/data-appraisal-only="calibration"[^>]*>Calibration<span[^>]*>1</);
    expect(html).toMatch(/data-appraisal-only="locked"[^>]*>Locked<span[^>]*>0</);
  });

  it('says so when no cycle has been opened, and when the reader’s own appraisal has not started', () => {
    expect(list(home({ cycles: [], appraisals: [] }), '')).toContain('No appraisal cycle has been opened yet');
    expect(list(home())).toContain('Your appraisal for this cycle has not been started yet');
  });
});
