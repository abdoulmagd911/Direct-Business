'use client';
import { useLocale, useTranslations } from 'next-intl';
import { formatStoredDate } from '@/core/i18n/format';

/** The words a list's file is written in: its headings, yes and no, and a date the one way the app writes it (V40). */
export function useSheetWords() {
  const t = useTranslations();
  const locale = useLocale() as 'en' | 'ar';
  return {
    t,
    locale,
    head: (key: string) => t(`export.cols.${key}`),
    yes: (on: boolean | null | undefined) =>
      on === null || on === undefined ? '' : t(on ? 'common.yes' : 'common.no'),
    date: (v: string | null | undefined) => (v ? (formatStoredDate(v, locale) ?? v) : ''),
    /** The name in the reader's language, else the English one. */
    pick: (en: string | null | undefined, ar: string | null | undefined) => (locale === 'ar' && ar ? ar : (en ?? '')),
  };
}
export type SheetWords = ReturnType<typeof useSheetWords>;
