/**
 * Tracker row 196 (V900): the Appraisal tab of a person lists the appraisals the reader may open, a locked one with its
 * result and an open one with its step, in both languages; and the log's line for a lock leaves out the two copies kept
 * for the machine, whose inner names nobody can read. Every value is made up.
 * Sabotages: tests/sabotage/row-196.mjs.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import en from '../../../messages/en.json';
import ar from '../../../messages/ar.json';
import { PersonAppraisals } from '@/modules/appraisal/screens/PersonAppraisals';
import type { AppraisalListed } from '@/modules/appraisal/scoring';
import { historyRows, loggedRows, type RecordChange } from '@/ui/record/history';
import { inWords } from '../finance/landing-32-fixtures';

const row = (over: Partial<AppraisalListed>): AppraisalListed => ({
  id: 'a1',
  person_id: 'p1',
  cycle: 'Made-up 2027',
  starts_on: '2027-04-01',
  ends_on: '2028-03-31',
  step: 'calibration',
  step_name: { title_en: 'Made-up talk', title_ar: 'حديث تجريبي' },
  final_pct_locked: null,
  grade_locked: null,
  ...over,
});
const draw = (rows: AppraisalListed[], locale: 'en' | 'ar' = 'en') =>
  renderToStaticMarkup(inWords(<PersonAppraisals rows={rows} />, locale));

describe('a person’s Appraisal tab', () => {
  it('lists each appraisal: its cycle and days, and its step by the cycle’s own name', () => {
    const html = draw([row({})]);
    expect(html).toContain('href="/appraisal/a1"');
    expect(html).toContain('1 Apr 2027');
    expect(html).toContain('Made-up talk');
    expect(html).not.toContain('data-person-appraisal-result');
    expect(draw([row({})], 'ar')).toContain('حديث تجريبي');
    expect(draw([row({ step_name: undefined })])).toContain(en.pages.appraisal.step.calibration);
  });

  it('says the result and the grade of a locked one', () => {
    const html = draw([row({ step: 'locked', final_pct_locked: 87.5, grade_locked: 'A' })]);
    expect(html).toContain('87.5%');
    expect(html).toContain('>A<');
  });

  it('says so when there is none to open', () => {
    expect(draw([])).toContain(en.pages.appraisal.noneHere);
    expect(draw([], 'ar')).toContain(ar.pages.appraisal.noneHere);
  });
});

describe('the log’s line for a lock', () => {
  const lock = {
    request_id: 'r1',
    at: '2026-12-01T09:00:00Z',
    actor_id: 'p1',
    kind: 'ui',
    label_key: null,
    label_args: null,
    reason: null,
    undone: false,
    undo_of: null,
  };
  const fields = ['step', 'result_locked', 'evidence_locked', 'grade_locked'];

  it('leaves out the copies kept for the machine, in Activity and in History', () => {
    const [logged] = loggedRows([{ ...lock, changes: [{ entity: 'appraisal', id: 'a1', action: 'update', fields }] }]);
    expect(logged!.changes[0]!.fields, 'Activity').toEqual(['step', 'grade_locked']);
    const change = { ...lock, change_id: 1, action: 'update', fields, before: null, after: null } as RecordChange;
    expect(historyRows([change], 'appraisal', 'a1')[0]!.changes[0]!.fields, 'History').toEqual([
      'step',
      'grade_locked',
    ]);
  });
});
