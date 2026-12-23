'use client';
import { useTranslations } from 'next-intl';
import { useMaybeMe } from '@/core/auth/me-context';
import { Tabs } from '@/ui/Tabs';

/**
 * The appraisal's views (Landing 62c, 62d): the evidence of a cycle, the scoring, and — for a person with Full on
 * Appraisal, who alone may open it — the set-up. One tab row, state in the address.
 */
export function AppraisalTabs({ value }: { value: 'evidence' | 'scoring' | 'setup' }) {
  const t = useTranslations('pages.appraisal');
  const admin = useMaybeMe()?.levels.appraisal === 'full';
  return (
    <Tabs
      label={t('views')}
      value={value}
      tabs={[
        { value: 'evidence', label: t('tabEvidence'), href: '/appraisal' },
        { value: 'scoring', label: t('tabScoring'), href: '/appraisal/scoring' },
        ...(admin || value === 'setup' ? [{ value: 'setup', label: t('tabSetup'), href: '/appraisal/setup' }] : []),
      ]}
    />
  );
}
