// @vitest-environment jsdom
/**
 * Activity and History in plain words (V871 to V874), found by a walk of the pages on 31 December 2026.
 *  1. Every kind of record a module registers has its own word in both languages, so a new kind can't be shown by the
 *     name the code calls it ("appraisal_score added"). Its field names and its choices read in words too.
 *  2. Marking somebody as left reads as that and opens the person, not the first task handed over; so does its Undo.
 *  3. A window with a reason stays open, with the reason, when the save was refused.
 *  4. The weekly review does not say "Everything this week is logged." over a task that is not.
 * Every value is made up. Sabotages: tests/sabotage/activity-plain-words.mjs.
 */
import { NextIntlClientProvider } from 'next-intl';
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import { modules } from '../../../src/core/registry/index';
import type { WeeklyReviewAnswer } from '../../../src/modules/weekly-review/types';
import { historyRows, type HistoryRow, type RecordChange } from '../../../src/ui/record/history';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const ADMIN = '11111111-1111-4111-8111-111111111111';
const LEAVER = '22222222-2222-4222-8222-222222222222';
const TASK = '33333333-3333-4333-8333-333333333333';
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
  usePathname: () => '/activity',
}));
vi.mock('@/core/auth/me-context', () => ({ useMe: () => ({ person: { id: ADMIN } }), useMaybeMe: () => null }));
vi.mock('@/core/db/rpc', () => ({ rpc: vi.fn() }));

const { ActivityTimeline } = await import('../../../src/ui/record/ActivityTimeline');
const { ReasonDialog } = await import('../../../src/ui/ReasonDialog');
const { WeeklyReview } = await import('../../../src/modules/weekly-review/screens/WeeklyReview');

let root: Root | null = null;
afterEach(() => {
  if (root) act(() => root!.unmount());
  root = null;
  document.body.innerHTML = '';
});
const mount = async (node: ReactNode, locale: 'en' | 'ar' = 'en') => {
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () => {
    root!.render(
      <NextIntlClientProvider locale={locale} messages={locale === 'ar' ? ar : en} timeZone="Asia/Riyadh">
        {node}
      </NextIntlClientProvider>,
    );
  });
  return host;
};
const people = {
  [ADMIN]: { displayName: 'Test Admin' },
  [LEAVER]: { displayName: 'Test Leaver' },
} as never;
const row = (over: Partial<HistoryRow>): HistoryRow => ({
  request_id: 'r1',
  at: '2026-12-31T09:00:00+03:00',
  actor_id: ADMIN,
  kind: 'ui',
  label_key: null,
  label_args: null,
  reason: null,
  undone: false,
  undo_of: null,
  changes: [],
  ...over,
});

describe('Activity reads in plain words', () => {
  it('has a word of its own for every kind of record, in both languages', () => {
    const kinds = modules.flatMap((m) => (m.entities ?? []).map((e) => e.key));
    expect(kinds.length).toBeGreaterThan(100);
    const missing = kinds.flatMap((k) =>
      Object.entries({ en, ar }).flatMap(([name, words]) =>
        typeof (words.entity as Record<string, unknown>)[k] === 'string' ? [] : [`${name}: entity.${k}`],
      ),
    );
    expect(missing, 'add the word to messages/en.json and messages/ar.json').toEqual([]);
  });

  const step = row({
    label_key: 'appraisal.step_changed',
    changes: [
      {
        entity: 'appraisal',
        id: TASK,
        action: 'update',
        fields: ['step', 'evaluator_signed_at'],
        before: { step: 'self', evaluator_signed_at: null },
        after: { step: 'manager_review', evaluator_signed_at: null },
      },
    ],
  });
  it('writes a step of an appraisal in words, with its field names, in English and in Arabic', async () => {
    const e = await mount(<ActivityTimeline rows={[step]} people={people} />);
    expect(e.textContent).toContain('Appraisal changed: Step, Signed by the evaluator at');
    expect(e.textContent).toContain('Step: Self → Manager review');
    act(() => root!.unmount());
    root = null;
    const a = await mount(<ActivityTimeline rows={[step]} people={people} />, 'ar');
    expect(a.textContent).toContain('المرحلة: ذاتي → مراجعة المدير');
    expect(a.textContent!.replace('Test Admin', ''), 'no code word is left').not.toMatch(/[a-z]{3,}/);
  });

  it('never shows the code name of a kind that has no word yet', async () => {
    const e = await mount(
      <ActivityTimeline
        rows={[row({ changes: [{ entity: 'made_up_kind', id: TASK, action: 'insert', fields: [] }] })]}
        people={people}
      />,
    );
    expect(e.textContent).toContain('Made up kind added');
    expect(e.textContent).not.toContain('made_up_kind');
  });

  const changes = [
    { entity: 'task', id: TASK, action: 'update', fields: ['owner_id'] },
    { entity: 'person', id: LEAVER, action: 'update', fields: ['left_on', 'can_sign_in'] },
  ];
  it('says that somebody was marked as left and opens that person, for its Undo too', async () => {
    for (const r of [
      row({ label_key: 'person.left', label_args: { count: 1 }, changes }),
      row({ kind: 'undo', label_key: 'undo.done', label_args: { label: 'person.left' }, undo_of: 'r0', changes }),
    ]) {
      const e = await mount(<ActivityTimeline rows={[r]} people={people} />);
      const link = e.querySelector('[data-history-row] a')!;
      expect(link.textContent).toBe('Test Leaver marked as left');
      expect(link.getAttribute('href')).toBe(`/people/${LEAVER}`);
      act(() => root!.unmount());
      root = null;
    }
  });

  it('on a handed-over record’s own History, says what changed on that record, for its Undo too', async () => {
    // as api.record_history sends it: that record's own changes only, so nobody marked as left is among them
    const flat = (more: Partial<RecordChange>): RecordChange => ({
      change_id: 1,
      request_id: 'r1',
      at: '2026-12-30T09:00:00Z',
      actor_id: null,
      kind: 'ui',
      label_key: 'person.left',
      label_args: { count: 1 },
      reason: null,
      action: 'update',
      fields: ['owner_id'],
      before: null,
      after: null,
      undone: false,
      undo_of: null,
      ...more,
    });
    for (const [kind, says] of [
      ['task', 'Task changed'],
      ['deal', 'Deal changed'],
      ['achievement', 'Achievement changed'],
    ] as const) {
      for (const c of [
        flat({}),
        flat({ kind: 'undo', label_key: 'undo.done', label_args: { label: 'person.left' } }),
      ]) {
        const e = await mount(<ActivityTimeline rows={historyRows([c], kind, TASK)} people={people} />);
        expect(e.textContent).toContain(says);
        expect(e.textContent).not.toMatch(/marked as left/);
        act(() => root!.unmount());
        root = null;
      }
    }
  });
});

describe('a window that asks for a reason', () => {
  it('stays open with what was typed when the save was refused, and closes when it was saved', async () => {
    const onOpenChange = vi.fn();
    const onSave = vi.fn(async () => false as boolean);
    await mount(
      <ReasonDialog
        open
        onOpenChange={onOpenChange}
        title="Mark as left"
        onSave={onSave}
        words={{ reason: 'Reason', save: 'Save', cancel: 'Cancel', reasonRequired: 'Say why' }}
      />,
    );
    const box = document.querySelector<HTMLTextAreaElement>('[data-reason]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(box, 'Made-up reason');
      box.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const save = document.querySelector<HTMLButtonElement>('[data-reason-save]')!;
    await act(async () => save.click());
    expect(onSave).toHaveBeenCalledWith('Made-up reason');
    expect(onOpenChange, 'refused: the window stays').not.toHaveBeenCalled();
    expect(box.value, 'and keeps the reason').toBe('Made-up reason');
    onSave.mockResolvedValue(true);
    await act(async () => save.click());
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});

describe('the weekly review', () => {
  const list = { total: 0, rows: [] };
  const review = (logged: boolean) =>
    ({
      week: { from: '2026-12-27', to: '2027-01-02' },
      next_week: { from: '2027-01-03', to: '2027-01-09' },
      done: {
        total: 1,
        rows: [
          {
            kind: 'task',
            id: TASK,
            number: 'TSK-1',
            title: 'Made-up routine task',
            day: '2026-12-31',
            partner_name_en: null,
            partner_name_ar: null,
            times: 0,
            logged,
          },
        ],
      },
      slipped: list,
      next: list,
      notes: list,
    }) as unknown as WeeklyReviewAnswer;
  it('says that everything is logged only when it is, and offers the routine tasks otherwise', async () => {
    const nothing = { total: 0, rows: [] };
    const some = await mount(<WeeklyReview answer={review(false)} unlogged={nothing} categories={[]} />);
    expect(some.textContent).not.toContain('Everything this week is logged.');
    expect(some.querySelector('[data-nudge-toggle-routine]')!.textContent).toBe('Show routine tasks');
    act(() => root!.unmount());
    root = null;
    const all = await mount(<WeeklyReview answer={review(true)} unlogged={nothing} categories={[]} />);
    expect(all.textContent).toContain('Everything this week is logged.');
    expect(all.querySelector('[data-nudge-toggle-routine]')).toBeNull();
  });
});
