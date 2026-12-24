'use client';
import { useTranslations } from 'next-intl';
import { useMaybeMe } from '@/core/auth/me-context';
import { moduleOn } from '@/core/registry/switches';
import { Tabs } from '@/ui/Tabs';

/**
 * The views of Reports, one tab row: the numbered reports, the monthly summary, the KPI pace and, for whoever may open it
 * (a page level of its own, V672), the Vision board.
 */
export function ReportsTabs({ value, month }: { value: 'reports' | 'summary' | 'pace' | 'vision'; month?: string }) {
  const t = useTranslations('pages.numberedReports');
  const tc = useTranslations('pages');
  const me = useMaybeMe();
  const seesVision = (me?.levels.vision ?? 'none') !== 'none';
  // both are drawn from the achievements alone: they leave with them (V847)
  const achievements = !me || moduleOn(me, 'perf');
  const at = month ? `?month=${encodeURIComponent(month)}` : '';
  return (
    <Tabs
      label={t('views')}
      value={value}
      tabs={[
        { value: 'reports', label: t('title'), href: '/reports' },
        ...(achievements
          ? [
              { value: 'summary' as const, label: tc('reports.summary'), href: `/reports/summary${at}` },
              { value: 'pace' as const, label: tc('kpiPace.title'), href: `/reports/kpi-pace${at}` },
            ]
          : []),
        ...(seesVision ? [{ value: 'vision', label: tc('vision.title'), href: '/reports/vision' }] : []),
      ]}
    />
  );
}
