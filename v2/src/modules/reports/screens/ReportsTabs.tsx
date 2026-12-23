'use client';
import { useTranslations } from 'next-intl';
import { useMaybeMe } from '@/core/auth/me-context';
import { Tabs } from '@/ui/Tabs';

/**
 * The views of Reports, one tab row: the numbered reports, the monthly summary, the KPI pace and, for whoever may open it
 * (a page level of its own, V672), the Vision board.
 */
export function ReportsTabs({ value, month }: { value: 'reports' | 'summary' | 'pace' | 'vision'; month?: string }) {
  const t = useTranslations('pages.numberedReports');
  const tc = useTranslations('pages');
  const seesVision = (useMaybeMe()?.levels.vision ?? 'none') !== 'none';
  const at = month ? `?month=${encodeURIComponent(month)}` : '';
  return (
    <Tabs
      label={t('views')}
      value={value}
      tabs={[
        { value: 'reports', label: t('title'), href: '/reports' },
        { value: 'summary', label: tc('reports.summary'), href: `/reports/summary${at}` },
        { value: 'pace', label: tc('kpiPace.title'), href: `/reports/kpi-pace${at}` },
        ...(seesVision ? [{ value: 'vision', label: tc('vision.title'), href: '/reports/vision' }] : []),
      ]}
    />
  );
}
