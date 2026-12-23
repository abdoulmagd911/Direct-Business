/**
 * Landing 62d — the appraisal's set-up (the owner's orders of 22 Dec 2026; V669). An admin reads back and changes the
 * cycles, the templates with their sections and items, the grade bands and the points tables by clicks, and sees the
 * starting values a new cycle, item and template take. The plain arithmetic of the screen is tested on its own: the
 * tree in reading order, where a node may sit, what a form sends, whether a list of bands holds together, the dates a
 * new cycle starts from. The pages draw what the database gave and offer only what it will accept (APR-04 holds the
 * rules themselves). Every name and number is made up. Sabotage: tests/sabotage/landing-62d.mjs.
 */
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import type { Me } from '../../../src/core/auth/me';
import { MeProvider } from '../../../src/core/auth/me-context';
import {
  bandForms,
  bandsOf,
  bandsProblem,
  formOf,
  kindsUnder,
  nextCycle,
  nodeProblems,
  nodeValues,
  parentsFor,
  pointsProblems,
  rowsOf,
  sectionTotal,
  setupOf,
  type BandForm,
  type Setup,
  type SetupCycle,
  type SetupNode,
  type SetupTab,
} from '../../../src/modules/appraisal/setup';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {} }),
  usePathname: () => '/appraisal/setup',
}));
const { AppraisalSetup } = await import('../../../src/modules/appraisal/screens/AppraisalSetup');
const { AppraisalTabs } = await import('../../../src/modules/appraisal/screens/AppraisalTabs');
const { SchemaEditor } = await import('../../../src/modules/settings/screens/SchemaEditor');

const node = (over: Partial<SetupNode> & Pick<SetupNode, 'id' | 'kind' | 'code'>): SetupNode => ({
  parent_id: null,
  title_en: `Made-up ${over.code}`,
  title_ar: `مختلق ${over.code}`,
  weight: 50,
  sort: 10,
  definition: null,
  unit: null,
  target: null,
  direction: 'higher',
  source: 'manual',
  scoring: 'ratio',
  points_table: null,
  rating_max: null,
  cap_pct: 120,
  hidden: false,
  ...over,
});
// two sections; the second is hidden with an item under it; the first holds a group with one item, and two items
const NODES: SetupNode[] = [
  node({ id: 's2', kind: 'section', code: 'S2', weight: 30, sort: 20, hidden: true }),
  node({ id: 'b', parent_id: 's1', kind: 'item', code: 'B', weight: 25, sort: 30 }),
  node({ id: 's1', kind: 'section', code: 'S1', weight: 70, sort: 10 }),
  node({ id: 'a', parent_id: 's1', kind: 'item', code: 'A', weight: 75, sort: 20, target: 100, unit: 'deals' }),
  node({ id: 'g', parent_id: 's1', kind: 'group', code: 'G', weight: 100, sort: 10 }),
  node({ id: 'ga', parent_id: 'g', kind: 'item', code: 'GA', weight: 100, sort: 10, scoring: 'rating', rating_max: 5 }),
  node({ id: 'h', parent_id: 's2', kind: 'item', code: 'H', weight: 100, sort: 10 }),
];
const cycle = (over: Partial<SetupCycle> = {}): SetupCycle => ({
  id: 'c1',
  name: 'Made-up 2026-27',
  starts_on: '2026-04-01',
  ends_on: '2027-03-31',
  status: 'open',
  pass_mark: 70,
  template_id: 't1',
  template_name: 'Made-up template',
  appraisals: 0,
  locked: 0,
  nodes: NODES.filter((n) => !['s2', 'h'].includes(n.id)),
  ...over,
});
const setup = (over: Partial<Setup> = {}): Setup => ({
  starting: {
    pass_mark: 70,
    item_cap_pct: 120,
    section_weights: [
      { code: 'KPI', title_en: 'KPIs', title_ar: 'مؤشرات', weight: 70 },
      { code: 'COMP', title_en: 'Competencies', title_ar: 'كفاءات', weight: 25 },
      { code: 'VAL', title_en: 'Values', title_ar: 'قيم', weight: 5 },
    ],
    grade_bands_start: [
      { label: 'Made-up Low', from_pct: 0, to_pct: 69.99 },
      { label: 'Made-up Good', from_pct: 70, to_pct: 100 },
    ],
    can_edit: true,
  },
  bands_saved: false,
  bands: [
    { label: 'Made-up Low', from_pct: 0, to_pct: 69.99 },
    { label: 'Made-up Good', from_pct: 70, to_pct: 100 },
  ],
  points_tables: [
    {
      id: 'p1',
      key: 'made_up',
      name_en: 'Made-up points',
      name_ar: 'نقاط',
      full_marks: 10,
      bands: [
        { from_pct: 0, points: 0 },
        { from_pct: 100, points: 10 },
      ],
      used: 2,
    },
    { id: 'p2', key: 'spare', name_en: 'Made-up spare', name_ar: 'احتياط', full_marks: 5, bands: [], used: 0 },
  ],
  templates: [{ id: 't1', name: 'Made-up template', notes: null, cycles: 1, nodes: NODES }],
  cycles: [cycle()],
  ...over,
});
const ME = (level: string) => ({ levels: { appraisal: level } }) as unknown as Me;
const draw = (s: Setup, part: SetupTab) =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Riyadh">
      <MeProvider me={ME('full')}>
        <AppraisalSetup setup={s} part={part} today="2026-12-22" />
      </MeProvider>
    </NextIntlClientProvider>,
  );
/** The tag of the button (or link) that carries a mark, counted from the mark's nth appearance. */
const tagOf = (html: string, mark: string, nth = 0) => {
  let at = -1;
  for (let i = 0; i <= nth; i++) at = html.indexOf(mark, at + 1);
  expect(at, `${mark} is drawn`).toBeGreaterThan(-1);
  return html.slice(html.lastIndexOf('<', at), html.indexOf('>', at));
};
const shut = (html: string, mark: string, nth = 0) => /\sdisabled=""/.test(tagOf(html, mark, nth));
/** The piece of the page that draws one node of the tree. */
const rowOf = (html: string, code: string) => {
  const at = html.indexOf(`data-setup-node="${code}"`);
  expect(at, `node ${code} is drawn`).toBeGreaterThan(-1);
  const next = html.indexOf('data-setup-node="', at + 1);
  return html.slice(at, next === -1 ? undefined : next);
};

/** One row of the tree by its code; the test stops when it is not there. */
const rowsBy = (nodes: SetupNode[]) => {
  const rows = rowsOf(nodes);
  return (code: string) => {
    const r = rows.find((x) => x.node.code === code);
    if (!r) throw new Error(`no row ${code}`);
    return r;
  };
};
const nodeBy = (id: string) => {
  const n = NODES.find((x) => x.id === id);
  if (!n) throw new Error(`no node ${id}`);
  return n;
};

describe('the arithmetic of the set-up', () => {
  it('reads the tree in order: each parent, then what is under it, by its order', () => {
    const rows = rowsOf(NODES);
    expect(rows.map((r) => r.node.code)).toEqual(['S1', 'G', 'GA', 'A', 'B', 'S2', 'H']);
    expect(rows.map((r) => r.depth)).toEqual([0, 1, 2, 1, 1, 0, 1]);
  });

  it('knows the first and the last of each parent, so a move stops at the ends', () => {
    const at = rowsBy(NODES);
    expect([at('S1').first, at('S1').last]).toEqual([true, false]);
    expect([at('S2').first, at('S2').last]).toEqual([false, true]);
    expect([at('G').first, at('A').first, at('B').last]).toEqual([true, false, true]);
    expect([at('GA').first, at('GA').last]).toEqual([true, true]);
  });

  it('marks what is under a hidden node as left out with it', () => {
    const at = rowsBy(NODES);
    expect(at('S2').out).toBe(true);
    expect(at('H').out).toBe(true);
    expect(at('H').node.hidden).toBe(false);
    expect(at('A').out).toBe(false);
  });

  it('gives each node its share of its siblings', () => {
    const at = rowsBy(NODES);
    expect(at('S1').share).toBe(70);
    expect(at('G').share).toBe(50);
    expect(at('A').share).toBe(37.5);
    expect(at('B').share).toBe(12.5);
    expect(rowsBy([node({ id: 'x', kind: 'section', code: 'X', weight: 0 })])('X').share).toBeNull();
  });

  it('adds up the sections without the hidden ones', () => {
    expect(sectionTotal(NODES)).toBe(70);
    expect(sectionTotal(NODES.map((n) => ({ ...n, hidden: false })))).toBe(100);
  });

  it('says what may be added where', () => {
    expect(kindsUnder(null)).toEqual(['section']);
    expect(kindsUnder('section')).toEqual(['group', 'item']);
    expect(kindsUnder('group')).toEqual(['item']);
    expect(kindsUnder('item')).toEqual([]);
  });

  it('offers a node only the parents it may sit under, never itself or what is under it', () => {
    expect(parentsFor('section', NODES)).toEqual([]);
    expect(parentsFor('group', NODES).map((n) => n.code)).toEqual(['S1', 'S2']);
    expect(parentsFor('item', NODES).map((n) => n.code)).toEqual(['S1', 'G', 'S2']);
    expect(parentsFor('group', NODES, 'g').map((n) => n.code)).toEqual(['S1', 'S2']);
    expect(parentsFor('item', NODES, 'a').map((n) => n.code)).toEqual(['S1', 'G', 'S2']);
    // a node is never offered itself: were a group allowed under a group, G would not be offered to G
    expect(parentsFor('item', NODES, 'g').map((n) => n.code)).toEqual(['S1', 'S2']);
  });

  it('starts a new item with the starting cap, and an old one with its own', () => {
    expect(formOf(null, 'item', 'S1', 120).cap_pct).toBe('120');
    expect(formOf(node({ id: 'z', kind: 'item', code: 'Z', cap_pct: 150 }), 'item', 'S1', 120).cap_pct).toBe('150');
    expect(formOf(null, 'item', 'S1', 120).parent).toBe('S1');
  });

  it('names the boxes that cannot be sent', () => {
    const ok = { ...formOf(null, 'item', 'S1', 120), code: 'N1', title_en: 'Made-up', title_ar: 'مختلق', weight: '10' };
    expect(nodeProblems(ok)).toEqual([]);
    expect(nodeProblems({ ...ok, code: 'has space' })).toEqual(['code']);
    expect(nodeProblems({ ...ok, title_ar: ' ' })).toEqual(['title_ar']);
    expect(nodeProblems({ ...ok, weight: '-1' })).toEqual(['weight']);
    expect(nodeProblems({ ...ok, weight: 'ten' })).toEqual(['weight']);
    expect(nodeProblems({ ...ok, target: 'many' })).toEqual(['target']);
    expect(nodeProblems({ ...ok, cap_pct: '99' })).toEqual(['cap_pct']);
    expect(nodeProblems({ ...ok, scoring: 'rating' })).toEqual(['rating_max']);
    expect(nodeProblems({ ...ok, scoring: 'points' })).toEqual(['points_table']);
    expect(nodeProblems({ ...ok, parent: '' })).toEqual(['parent']);
    // a section has no parent, no cap and no target to check
    expect(nodeProblems({ ...ok, kind: 'section', parent: '', cap_pct: '', target: 'x' })).toEqual([]);
  });

  it('sends a new node whole, and clears what its scoring rule does not use', () => {
    const f = {
      ...formOf(null, 'item', 'S1', 120),
      code: ' N1 ',
      title_en: ' Made-up ',
      title_ar: 'مختلق',
      weight: '10',
      target: '',
      points_table: 'made_up',
      rating_max: '5',
    };
    expect(nodeValues(f, true)).toEqual({
      kind: 'item',
      code: 'N1',
      parent: 'S1',
      title_en: 'Made-up',
      title_ar: 'مختلق',
      weight: 10,
      definition: '',
      unit: '',
      target: null,
      direction: 'higher',
      cap_pct: 120,
      source: 'manual',
      scoring: 'ratio',
      points_table: '',
      rating_max: null,
    });
    expect(nodeValues({ ...f, scoring: 'points' }, true).points_table).toBe('made_up');
    expect(nodeValues({ ...f, scoring: 'rating' }, true).rating_max).toBe(5);
    expect(nodeValues(f, false)).not.toHaveProperty('code');
    expect(nodeValues({ ...f, kind: 'section' }, true)).toEqual({
      kind: 'section',
      code: 'N1',
      title_en: 'Made-up',
      title_ar: 'مختلق',
      weight: 10,
      definition: '',
    });
  });

  it("sends only what may still be corrected for a cycle's item", () => {
    const f = { ...formOf(nodeBy('a'), 'item', 'S1', 120), target: '200', cap_pct: '150' };
    expect(nodeValues(f, false, true)).toEqual({
      title_en: 'Made-up A',
      title_ar: 'مختلق A',
      weight: 75,
      definition: '',
      unit: 'deals',
      target: 200,
      direction: 'higher',
      cap_pct: 150,
    });
    // its code and its scoring rule are not asked there, so they are not checked either
    expect(nodeProblems({ ...f, code: '', scoring: 'rating', rating_max: '' }, true)).toEqual([]);
  });

  it('says why a list of grade bands does not hold together', () => {
    const [low, high] = bandForms(setup().bands) as [BandForm, BandForm];
    const good = [low, high];
    expect(bandsProblem(good)).toBeNull();
    expect(bandsProblem([])).toEqual({ problem: 'empty', row: -1 });
    expect(bandsProblem([low, { ...high, label: ' ' }])).toEqual({ problem: 'label', row: 1 });
    expect(bandsProblem([{ ...low, to_pct: 'x' }, high])).toEqual({ problem: 'number', row: 0 });
    expect(bandsProblem([low, { ...high, to_pct: '60' }])).toEqual({ problem: 'order', row: 1 });
    expect(bandsProblem([low, { ...high, from_pct: '69.99' }])).toEqual({ problem: 'overlap', row: 1 });
    expect(bandsProblem([{ ...low, from_pct: '5' }, high])).toEqual({ problem: 'start', row: 0 });
    // the order they are typed in does not matter: they are read lowest first
    expect(bandsProblem([high, low])).toBeNull();
    expect(bandsOf([high, low]).map((b) => b.label)).toEqual(['Made-up Low', 'Made-up Good']);
  });

  it('holds the eight starting bands together', () => {
    const start = [
      ['Fail', 0, 64.99],
      ['D', 65, 69.99],
      ['C', 70, 74.99],
      ['C+', 75, 79.99],
      ['B', 80, 84.99],
      ['B+', 85, 89.99],
      ['A', 90, 94.99],
      ['A+', 95, 100],
    ].map(([label, from_pct, to_pct]) => ({
      label: String(label),
      from_pct: Number(from_pct),
      to_pct: Number(to_pct),
    }));
    expect(bandsProblem(bandForms(start))).toBeNull();
  });

  it('names every box of a points table that cannot be sent', () => {
    const rows = [{ from_pct: '0', points: '0' }];
    expect(pointsProblems('made_up', 'Made-up', 'مختلق', '10', rows)).toEqual([]);
    expect(pointsProblems('Made Up', 'Made-up', 'مختلق', '10', rows)).toEqual(['key']);
    expect(pointsProblems('made_up', 'Made-up', ' ', '10', rows)).toEqual(['name_ar']);
    expect(pointsProblems('made_up', '', 'مختلق', '10', rows)).toEqual(['name_en']);
    expect(pointsProblems('made_up', 'Made-up', 'مختلق', '0', rows)).toEqual(['full']);
    expect(pointsProblems('made_up', 'Made-up', 'مختلق', '10', [])).toEqual(['rows']);
    expect(pointsProblems('made_up', 'Made-up', 'مختلق', '10', [{ from_pct: '0', points: '' }])).toEqual(['rows']);
    // an empty form names all of them at once, not only the first
    expect(pointsProblems('', '', '', '', [])).toEqual(['key', 'name_en', 'name_ar', 'full', 'rows']);
  });

  it('starts a new cycle at 1 April to 31 March of the first appraisal year not yet covered', () => {
    expect(nextCycle('2026-12-22', [])).toEqual({ name: '2026-27', starts_on: '2026-04-01', ends_on: '2027-03-31' });
    // before April the appraisal year that holds today began last year
    expect(nextCycle('2027-02-10', [])).toEqual({ name: '2026-27', starts_on: '2026-04-01', ends_on: '2027-03-31' });
    expect(nextCycle('2027-04-01', []).name).toBe('2027-28');
    // a year that already has its cycle is passed over
    expect(nextCycle('2026-12-22', [{ starts_on: '2026-04-01' }])).toEqual({
      name: '2027-28',
      starts_on: '2027-04-01',
      ends_on: '2028-03-31',
    });
    expect(nextCycle('2026-12-22', [{ starts_on: '2026-04-01' }, { starts_on: '2027-04-01' }]).name).toBe('2028-29');
    expect(nextCycle('2099-12-22', []).name).toBe('2099-00');
  });

  it('takes an answer that is not a set-up as no answer', () => {
    expect(setupOf(null)).toBeNull();
    expect(setupOf({ templates: [] })).toBeNull();
    expect(setupOf(setup())?.cycles).toHaveLength(1);
  });
});

describe('the Set-up view', () => {
  it('is in the tab row only for a person with Full on Appraisal', () => {
    const tabs = (level: string) =>
      renderToStaticMarkup(
        <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Riyadh">
          <MeProvider me={ME(level)}>
            <AppraisalTabs value="scoring" />
          </MeProvider>
        </NextIntlClientProvider>,
      );
    expect(tabs('full')).toContain('href="/appraisal/setup"');
    expect(tabs('own')).not.toContain('href="/appraisal/setup"');
  });

  it('names its five parts and marks the one that is open', () => {
    const html = draw(setup(), 'bands');
    for (const p of ['cycles', 'templates', 'bands', 'points', 'starting'])
      expect(html).toContain(`href="/appraisal/setup?part=${p}"`);
    expect(tagOf(html, 'data-setup-goto="bands"')).toContain('aria-current="page"');
    expect(tagOf(html, 'data-setup-goto="cycles"')).not.toContain('aria-current');
    expect(html).toContain('data-setup-part="bands"');
    expect(html).not.toContain('data-setup-part="cycles"');
  });

  it('reads a cycle back: its name, dates, pass mark, template and how many are started and locked', () => {
    const html = draw(setup({ cycles: [cycle({ appraisals: 3, locked: 1, pass_mark: 65 })] }), 'cycles');
    expect(html).toContain('data-setup-cycle="Made-up 2026-27"');
    expect(html).toContain('1 Apr 2026');
    expect(html).toContain('31 Mar 2027');
    expect(html).toMatch(/data-setup-pass="true">65%/);
    expect(html).toContain('Template: Made-up template');
    expect(html).toContain('3 started · 1 locked');
    expect(html).toContain('data-setup-status="open"');
  });

  it('offers to take the template again or remove a cycle only while nobody is started', () => {
    const free = draw(setup(), 'cycles');
    expect(free).toContain('data-setup-act="refresh"');
    expect(free).toContain('data-setup-act="remove-cycle"');
    const started = draw(setup({ cycles: [cycle({ appraisals: 1 })] }), 'cycles');
    expect(started).not.toContain('data-setup-act="refresh"');
    expect(started).not.toContain('data-setup-act="remove-cycle"');
    expect(started).toContain('data-setup-act="edit-cycle"');
  });

  it('keeps Open a cycle shut, with the reason, while there is no template', () => {
    const none = draw(setup({ templates: [], cycles: [] }), 'cycles');
    expect(shut(none, 'data-setup-add="cycle"')).toBe(true);
    expect(none).toContain('Add a template first.');
    expect(none).toContain('No appraisal cycle has been opened yet');
    const some = draw(setup(), 'cycles');
    expect(shut(some, 'data-setup-add="cycle"')).toBe(false);
    expect(some).not.toContain('data-setup-need-template');
  });

  it("draws a template's tree in reading order with what each node is worth", () => {
    const html = draw(setup(), 'templates');
    const order = [...html.matchAll(/data-setup-node="([^"]+)"/g)].map((m) => m[1]);
    expect(order).toEqual(['S1', 'G', 'GA', 'A', 'B', 'S2', 'H']);
    const a = rowOf(html, 'A');
    expect(a).toMatch(/data-setup-weight="true">75</);
    expect(a).toContain('37.5%');
    expect(a).toMatch(/data-setup-target="true">100 deals</);
    expect(a).toContain('Capped at 120%');
    expect(rowOf(html, 'GA')).toContain('Rating out of 5');
    expect(html).toMatch(/Sections add up to <span[^>]*>70</);
    expect(html).toContain('Used by 1 cycle');
  });

  it('marks a hidden node, and what is under it, as left out', () => {
    const html = draw(setup(), 'templates');
    expect(rowOf(html, 'S2')).toContain('data-setup-hidden');
    expect(tagOf(html, 'data-setup-node="S2"')).toContain('data-setup-out="true"');
    expect(tagOf(html, 'data-setup-node="H"')).toContain('data-setup-out="true"');
    expect(rowOf(html, 'H')).not.toContain('data-setup-hidden');
    expect(tagOf(html, 'data-setup-node="A"')).not.toContain('data-setup-out');
    // a hidden node is offered Show, a shown one Hide
    expect(rowOf(html, 'S2')).toContain('data-setup-act="show"');
    expect(rowOf(html, 'A')).toContain('data-setup-act="hide"');
  });

  it('offers every node edit, move, hide and remove, with the moves shut at the ends', () => {
    const html = draw(setup(), 'templates');
    for (const code of ['S1', 'G', 'GA', 'A', 'B', 'S2', 'H'])
      for (const act of ['edit', 'remove', 'up', 'down'])
        expect(rowOf(html, code)).toContain(`data-setup-act="${act}"`);
    const up = (code: string) => shut(rowOf(html, code), 'data-setup-act="up"');
    const down = (code: string) => shut(rowOf(html, code), 'data-setup-act="down"');
    expect([up('S1'), down('S1')]).toEqual([true, false]);
    expect([up('S2'), down('S2')]).toEqual([false, true]);
    expect([up('A'), down('A')]).toEqual([false, false]);
    expect([up('B'), down('B')]).toEqual([false, true]);
    expect([up('GA'), down('GA')]).toEqual([true, true]);
  });

  it('offers to add under a node only what may sit there', () => {
    const html = draw(setup(), 'templates');
    expect(rowOf(html, 'S1')).toContain('data-setup-act="add-group"');
    expect(rowOf(html, 'S1')).toContain('data-setup-act="add-item"');
    expect(rowOf(html, 'G')).toContain('data-setup-act="add-item"');
    expect(rowOf(html, 'G')).not.toContain('data-setup-act="add-group"');
    expect(rowOf(html, 'A')).not.toContain('data-setup-act="add-');
    expect(html).toContain('data-setup-add="section"');
  });

  it('says so when there is no template, or a template has no section', () => {
    expect(draw(setup({ templates: [] }), 'templates')).toContain('No template yet. Add one to start.');
    const bare = draw(
      setup({ templates: [{ id: 't1', name: 'Made-up bare', notes: null, cycles: 0, nodes: [] }] }),
      'templates',
    );
    expect(bare).toContain('This template has no section yet.');
    expect(bare).toContain('No cycle uses it');
  });

  it('reads the grade bands back as rows, and says when they are still the starting ones', () => {
    const html = draw(setup(), 'bands');
    expect(html).toContain('data-setup-bands-starting');
    expect(html).toContain('value="Made-up Low"');
    expect(html).toContain('value="69.99"');
    expect(html).toContain('value="Made-up Good"');
    expect([...html.matchAll(/data-setup-band="\d+"/g)]).toHaveLength(2);
    // the starting bands can be saved as they are: that makes them the bands in force
    expect(shut(html, 'data-setup-save="bands"')).toBe(false);
    const saved = draw(setup({ bands_saved: true }), 'bands');
    expect(saved).not.toContain('data-setup-bands-starting');
    // nothing changed, nothing to save
    expect(shut(saved, 'data-setup-save="bands"')).toBe(true);
  });

  it('keeps Save shut, with the reason in words, while the bands do not hold together', () => {
    const html = draw(
      setup({
        bands: [
          { label: 'Made-up Low', from_pct: 0, to_pct: 80 },
          { label: 'Made-up Good', from_pct: 70, to_pct: 100 },
        ],
      }),
      'bands',
    );
    expect(shut(html, 'data-setup-save="bands"')).toBe(true);
    expect(html).toContain('data-setup-bands-problem="overlap"');
    expect(html).toContain('Two bands run into each other');
    expect(tagOf(html, 'data-setup-band="1"')).toContain('data-setup-band-bad="overlap"');
  });

  it('reads a points table back and keeps Remove shut while an item is scored by it', () => {
    const html = draw(setup(), 'points');
    expect(html).toContain('data-setup-points="made_up"');
    expect(html).toContain('0% → 0 · 100% → 10');
    expect(html).toContain('Used by 2 items');
    expect(html).toContain('No item uses it');
    expect(shut(html, 'data-setup-act="remove-points"', 0)).toBe(true);
    expect(shut(html, 'data-setup-act="remove-points"', 1)).toBe(false);
    expect(draw(setup({ points_tables: [] }), 'points')).toContain('No points table yet.');
  });

  it('reads the starting values back, and sends an admin to Settings to change them', () => {
    const html = draw(setup(), 'starting');
    expect(html).toMatch(/data-setup-start="pass_mark">70%/);
    expect(html).toMatch(/data-setup-start="item_cap_pct">120%/);
    for (const w of ['KPIs', 'Competencies', 'Values', 'Made-up Low', 'Made-up Good']) expect(html).toContain(w);
    expect(html).toMatch(/Total <span[^>]*>100</);
    expect(tagOf(html, 'data-setup-change-starting')).toContain('href="/settings/performance"');
    const cannot = draw(setup({ starting: { ...setup().starting, can_edit: false } }), 'starting');
    expect(cannot).not.toContain('data-setup-change-starting');
  });
});

describe('a setting that is a list of rows', () => {
  const schema = {
    type: 'array' as const,
    maxItems: 3,
    items: {
      type: 'object' as const,
      properties: { code: { type: 'string' as const }, weight: { type: 'number' as const } },
      required: ['code', 'weight'],
    },
  };
  const editor = (value: unknown) =>
    renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Riyadh">
        <SchemaEditor
          settingKey="appraisal.section_weights"
          schema={schema}
          value={value}
          onChange={() => {}}
          label="Made-up"
        />
      </NextIntlClientProvider>,
    );

  it('is edited as rows of boxes, one row per entry, never as lines of text', () => {
    const html = editor([
      { code: 'KPI', weight: 70 },
      { code: 'VAL', weight: 30 },
    ]);
    expect(html).toContain('data-setting-rows="appraisal.section_weights"');
    expect([...html.matchAll(/data-setting-row="\d+"/g)]).toHaveLength(2);
    expect(html).toContain('value="KPI"');
    expect(html).toContain('value="70"');
    expect(html).not.toContain('<textarea');
    // each row is removed and moved by its own buttons; the first does not move up, the last not down
    expect(html).toContain('data-setting-row-remove="1"');
    expect(shut(html, 'aria-label="Move up row 1"')).toBe(true);
    expect(shut(html, 'aria-label="Move up row 2"')).toBe(false);
    expect(shut(html, 'aria-label="Move down row 2"')).toBe(true);
  });

  it('adds a row until the list is full', () => {
    expect(shut(editor([{ code: 'A', weight: 1 }]), 'data-setting-row-add')).toBe(false);
    const full = editor([
      { code: 'A', weight: 1 },
      { code: 'B', weight: 1 },
      { code: 'C', weight: 1 },
    ]);
    expect(shut(full, 'data-setting-row-add')).toBe(true);
  });
});
