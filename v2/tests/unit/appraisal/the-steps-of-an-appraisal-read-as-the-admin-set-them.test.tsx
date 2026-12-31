/**
 * Tracker row 182 (V891): the steps start with the same words in the database as on the screens; a step an admin renamed
 * is said by its new name wherever it is named, the log included, each cycle by its own; a hidden step is not drawn, but
 * for an appraisal that stands on it; and a site published before its database still draws the six.
 */
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import { shownSteps, startSteps, STEPS, stepTitle, type Step } from '@/modules/appraisal/scoring';
import { HIDEABLE, stepProblems } from '@/modules/appraisal/setup';
import { ActivityTimeline } from '@/ui/record/ActivityTimeline';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

const SQL = readFileSync('supabase/migrations/20261225231200_appraisal_steps_changed_by_clicks.sql', 'utf8');
const steps = startSteps((s) => en.pages.appraisal.step[s]);

describe('the steps of an appraisal (V891)', () => {
  it('start with the same words in the database as on the screens', () => {
    for (const [i, s] of STEPS.entries()) {
      const words = `('${s}', ${i + 1}, '${en.pages.appraisal.step[s]}', '${ar.pages.appraisal.step[s]}')`;
      expect(SQL, s).toContain(words);
    }
    expect(SQL).toContain(`step in (${HIDEABLE.map((s) => `'${s}'`).join(', ')})`);
  });

  it('leave a hidden one out, but never the one an appraisal stands on', () => {
    const some = steps.map((s) => ({ ...s, hidden: s.step === 'draft' || s.step === 'acknowledged' }));
    const keys = (at: Step[]) => shownSteps(some, at).map((s) => s.step);
    expect(keys([])).toEqual(['self', 'manager_review', 'calibration', 'locked']);
    expect(keys(['draft'])).toEqual(['draft', 'self', 'manager_review', 'calibration', 'locked']);
  });

  it('are named in the reader’s language', () => {
    const renamed = steps.map((s) => (s.step === 'self' ? { ...s, title_en: 'Made-up', title_ar: 'مختلق' } : s));
    expect(stepTitle(renamed, 'self', 'en')).toBe('Made-up');
    expect(stepTitle(renamed, 'self', 'ar')).toBe('مختلق');
  });

  it('need both names and a real day', () => {
    expect(stepProblems({ en: 'Made-up', ar: 'مختلق', due: undefined })).toEqual([]);
    expect(stepProblems({ en: ' ', ar: 'م'.repeat(41), due: '31 Feb' })).toEqual(['en', 'ar', 'due']);
  });

  it('are said in the log by the name their own cycle gave them', () => {
    const row = (id: string, names: Record<string, { en: string; ar: string }> | null) => ({
      request_id: id,
      at: '2026-12-31T08:00:00Z',
      happened_on: null,
      actor_id: 'p1',
      kind: 'ui',
      label_key: 'appraisal.step_changed',
      label_args: {},
      reason: null,
      undone: false,
      undo_of: null,
      names,
      changes: [
        {
          entity: 'appraisal',
          id: 'a1',
          action: 'update',
          fields: ['step'],
          before: { step: 'draft' },
          after: { step: 'self' },
        },
      ],
    });
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Riyadh">
        <ActivityTimeline
          rows={[row('r1', { 'step:self': { en: 'Made-up own view', ar: 'مختلق' } }), row('r2', null)] as never}
          people={{}}
        />
      </NextIntlClientProvider>,
    );
    expect(html).toContain('Draft → Made-up own view');
    expect(html, 'another cycle keeps its own word').toContain('Draft → Self');
  });
});
