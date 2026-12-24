// @vitest-environment jsdom
/**
 * An Edit window opened and left alone closes with Escape; once something in it is changed, Escape keeps it, so typed
 * words are never lost. Its fields are filled when it opens, so "not empty" is no sign of a change. Every value is made
 * up. Sabotages: tests/sabotage/escape-and-back.mjs.
 */
import { NextIntlClientProvider } from 'next-intl';
import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import type { Me } from '../../../src/core/auth/me';
import { SetupCycles } from '../../../src/modules/appraisal/screens/setup/SetupCycles';
import { SetupPoints } from '../../../src/modules/appraisal/screens/setup/SetupScales';
import { NodeDialog } from '../../../src/modules/appraisal/screens/setup/SetupTree';
import { OrgAccess } from '../../../src/modules/org/screens/OrgAccess';
import type { OrgAnswer } from '../../../src/modules/org/types';
import {
  ContactDialog,
  ContractDialog,
  ReferenceDialog,
} from '../../../src/modules/partners/screens/record/RailDialogs';
import { FiguresDialog } from '../../../src/modules/reports/screens/FiguresDialog';
import { LinesDialog } from '../../../src/modules/reports/screens/LinesDialog';
import { ListEditor } from '../../../src/modules/settings/screens/ListEditor';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: () => {}, push: () => {} }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/core/db/rpc', () => ({ rpc: vi.fn(async () => null) }));

const names = { name_en: 'Made up', name_ar: 'مختلق' };
const org = {
  departments: [{ id: 'd1', code: 'dep', ...names, head_person_id: null, active: true, version: 1 }],
  teams: [
    {
      id: 't1',
      department_id: 'd1',
      code: 'team',
      ...names,
      lead_person_id: null,
      active: true,
      retired_at: null,
      retired_into_team_id: null,
      version: 1,
    },
  ],
  roles: [{ id: 'r1', key: 'made_up', ...names, sort: 1, is_admin: false, version: 1 }],
  people: [],
} as unknown as OrgAnswer;
const access = (tab: string) => (
  <OrgAccess
    me={{ person: { id: 'p1', role: { is_admin: true } } } as unknown as Me}
    tab={tab}
    org={org}
    people={[]}
    matrix={{ roles: org.roles, pages: [], capabilities: [], role_levels: [], role_capabilities: [] }}
    settings={[]}
    canEdit
    today="2026-10-26"
  />
);
const rail = { open: true, partnerId: 'p', onDone: () => {} };

const setup = {
  points_tables: [
    { key: 'made_up', ...names, full_marks: 5, bands: [{ from_pct: 0, points: 0 }], used: 0, locked: false },
  ],
  categories: [],
  templates: [],
  cycles: [
    {
      id: 'y1',
      name: 'Made up',
      starts_on: '2026-04-01',
      ends_on: '2027-03-31',
      status: 'open',
      pass_mark: 60,
      template_id: 't',
      template_name: 'Made up',
      appraisals: 0,
      locked: 0,
      nodes: [],
    },
  ],
  next_cycle: null,
} as never;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  window.matchMedia ??= ((q: string) => ({
    matches: false,
    media: q,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});
const draw = (locale: 'en' | 'ar', el: ReactElement) =>
  act(() =>
    root.render(
      <NextIntlClientProvider locale={locale} messages={locale === 'ar' ? ar : en} timeZone="Asia/Riyadh">
        {el}
      </NextIntlClientProvider>,
    ),
  );
const escape = () =>
  act(() => {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  });
const box = () => document.querySelector('[role="dialog"]');
/** The first text box of the window that already holds something. */
const type = () => {
  const input = [...box()!.querySelectorAll<HTMLInputElement>('input, textarea')].find((i) => i.value !== '')!;
  const kind = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement;
  act(() => {
    Object.getOwnPropertyDescriptor(kind.prototype, 'value')!.set!.call(input, `${input.value} more`);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
};
const press = (n: number, word: string) => () =>
  act(() => [...host.querySelectorAll('button')].filter((b) => b.textContent === word)[n]!.click());

describe('Escape on an Edit window', () => {
  const pages: [string, ReactElement, number][] = [
    [
      'a list entry',
      <ListEditor
        key="l"
        entity="source"
        label="Made up"
        rows={[{ id: 'e1', key: 'made_up', ...names, sort: 10, active: true, version: 1 } as never]}
      />,
      0,
    ],
    ['a team', access('teams'), 0],
    ['a department', access('teams'), 1],
    ['a role', access('access'), 0],
    ['an appraisal cycle', <SetupCycles key="c" setup={setup} today="2026-10-26" />, 0],
    ['a points table', <SetupPoints key="p" setup={setup} />, 0],
  ];
  for (const locale of ['en', 'ar'] as const)
    it.each(pages)(`${locale}: %s closes untouched, and stays once changed`, (_name, el, nth) => {
      draw(locale, el);
      const open = press(nth, (locale === 'ar' ? ar : en).common.edit);
      open();
      expect(box(), 'the window opened').not.toBeNull();
      escape();
      expect(box(), 'Escape closes a window nobody changed').toBeNull();
      open();
      type();
      escape();
      expect(box(), 'Escape keeps typed words').not.toBeNull();
    });

  const contact = { id: 'c1', version: 1, partner_id: 'p', name_en: 'Made up', sides: ['client'] } as never;
  const reference = { id: 'x1', version: 1, side: null, system: 's', value: 'R-1', url: null } as never;
  const contract = { id: 'k1', version: 1, side: 'client', title: 'Made up', start_on: '2026-01-01' } as never;
  it.each([
    ['contact', (o: (v: boolean) => void) => <ContactDialog {...rail} onOpenChange={o} current={contact} roles={[]} />],
    [
      'reference',
      (o: (v: boolean) => void) => (
        <ReferenceDialog {...rail} onOpenChange={o} current={reference} systems={[]} sidesOn={[]} />
      ),
    ],
    [
      'contract',
      (o: (v: boolean) => void) => <ContractDialog {...rail} onOpenChange={o} current={contract} sidesOn={[]} />,
    ],
    [
      'section of a report',
      (o: (v: boolean) => void) => (
        <LinesDialog
          report={{ id: 'r' } as never}
          section={{ id: 's', type: 'challenges' } as never}
          name="Made up"
          lines={[{ id: 'l1', body: 'Made up', person_id: null, on: null, open: true }]}
          people={[]}
          names={{}}
          onClose={() => o(false)}
        />
      ),
    ],
    [
      'figure of a report',
      (o: (v: boolean) => void) => (
        <FiguresDialog
          report={{ id: 'r' } as never}
          rows={[{ id: 'i1', source: 'typed', ...names, target: 10, actual: 5, hidden: false } as never]}
          onClose={() => o(false)}
        />
      ),
    ],
    [
      'appraisal section',
      (o: (v: boolean) => void) => (
        <NodeDialog
          ask={{
            node: { id: 'n1', kind: 'section', code: 'A', title_en: 'Made up', title_ar: 'مختلق', weight: 50 } as never,
            kind: 'section',
            parent: null,
          }}
          nodes={[]}
          tables={[]}
          categories={[]}
          cap={120}
          busy={false}
          onClose={() => o(false)}
          onSave={() => {}}
        />
      ),
    ],
  ] as const)('a %s does the same', (_name, el) => {
    const asked = vi.fn();
    draw('en', el(asked));
    escape();
    expect(asked, 'Escape closes a window nobody changed').toHaveBeenCalledWith(false);
    asked.mockClear();
    type();
    escape();
    expect(asked, 'Escape keeps typed words').not.toHaveBeenCalled();
  });
});
