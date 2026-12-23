'use client';
import { useTranslations } from 'next-intl';
import { Tabs } from '@/ui/Tabs';

/** The three views of Reports, one tab row: the numbered reports, the monthly summary, the KPI pace. */
export function ReportsTabs({ value, month }: { value: 'reports' | 'summary' | 'pace'; month?: string }) {
  const t = useTranslations('pages.numberedReports');
  const tc = useTranslations('pages');
  const at = month ? `?month=${encodeURIComponent(month)}` : '';
  return (
    <Tabs
      label={t('views')}
      value={value}
      tabs={[
        { value: 'reports', label: t('title'), href: '/reports' },
        { value: 'summary', label: tc('reports.summary'), href: `/reports/summary${at}` },
        { value: 'pace', label: tc('kpiPace.title'), href: `/reports/kpi-pace${at}` },
      ]}
    />
  );
}
