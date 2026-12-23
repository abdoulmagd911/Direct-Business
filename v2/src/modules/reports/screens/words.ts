import { useLocale, useTranslations } from 'next-intl';
import type { Speak } from '../export/outline';

/** The words of the reports, and the language they are in: the screen's, or the report's own inside its sheet. */
export function useReportWords(): { t: Speak; locale: 'en' | 'ar' } {
  const t = useTranslations('pages.numberedReports');
  return { t: t as unknown as Speak, locale: useLocale() as 'en' | 'ar' };
}
