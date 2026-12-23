'use client';
import { useTranslations } from 'next-intl';
import { Tabs } from '@/ui/Tabs';

/** The appraisal's two views (Landing 62c): the evidence of a cycle, and the scoring. One tab row, state in the address. */
export function AppraisalTabs({ value }: { value: 'evidence' | 'scoring' }) {
  const t = useTranslations('pages.appraisal');
  return (
    <Tabs
      label={t('views')}
      value={value}
      tabs={[
        { value: 'evidence', label: t('tabEvidence'), href: '/appraisal' },
        { value: 'scoring', label: t('tabScoring'), href: '/appraisal/scoring' },
      ]}
    />
  );
}
