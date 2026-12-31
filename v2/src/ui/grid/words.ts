'use client';
import { useTranslations } from 'next-intl';
import { useMemo } from 'react';
import type { PastWorkLabels } from './PastWorkGrid';
import type { OwnerUnknown, Problem } from './rows';
import { SOURCE_REPORTS } from './source';

const PROBLEMS: Exclude<Problem, 'title_too_long'>[] = [
  'title_missing',
  'date_missing',
  'date_unreadable',
  'date_ambiguous',
  'date_in_future',
  'date_before_start',
  'kind_missing',
  'kind_unknown',
  'value_unreadable',
  'value_not_allowed',
  'organisation_unknown',
  'organisation_ambiguous',
  'organisation_checking',
  'person_checking',
  'owner_needed',
  'repeated',
  'already_saved',
  'saved_checking',
];
const UNKNOWN: OwnerUnknown[] = ['missing', 'none', 'many'];

/** The Past work grid's words, one set for every screen that mounts it; a screen replaces the few that are its own. */
export function usePastWorkWords(): PastWorkLabels {
  const t = useTranslations('pages.tasks.past');
  const tc = useTranslations();
  return useMemo(
    () => ({
      source: t('source'),
      sourceKinds: Object.fromEntries(
        SOURCE_REPORTS.map((k) => [k, t(`sourceKinds.${k}`)]),
      ) as PastWorkLabels['sourceKinds'],
      period: t('period'),
      quarter: (n, year) => t('quarter', { n, year }),
      pickSource: t('pickSource'),
      fromReport: t('fromReport'),
      pasteHere: t('pasteHere'),
      hasHeader: t('hasHeader'),
      fields: {
        title: t('fields.title'),
        happened_on: t('fields.happened_on'),
        kind: t('fields.kind'),
        organisation: t('fields.organisation'),
        notes: t('fields.notes'),
        person: t('fields.person'),
      },
      noColumn: t('noColumn'),
      column: (letter, header) => (header ? t('columnNamed', { letter, header }) : t('column', { letter })),
      dateOrder: t('dateOrder'),
      dayFirst: t('dayFirst'),
      monthFirst: t('monthFirst'),
      line: t('line'),
      ready: t('ready'),
      updatesSaved: t('updatesSaved'),
      problems: Object.fromEntries(PROBLEMS.map((p) => [p, t(`problems.${p}`)])) as PastWorkLabels['problems'],
      titleTooLong: (over, max) => t('titleTooLong', { over, max }),
      ownerUnknown: Object.fromEntries(UNKNOWN.map((u) => [u, t(`ownerUnknown.${u}`)])) as Record<OwnerUnknown, string>,
      summary: (ready, refused) => t('summary', { ready, refused }),
      save: (rows) => t('save', { rows }),
      saved: (rows) => t('saved', { rows }),
      undo: tc('common.undo'),
      failed: t('failed'),
    }),
    [t, tc],
  );
}
