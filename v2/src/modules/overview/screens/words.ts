import { useLocale, useTranslations } from 'next-intl';
import type { Block, View } from '../types';

/**
 * A block's name in the language on screen: the one its arrangement gives it, else the
 * name of the board it shows, else its own word for this view.
 */
export function useBlockName(
  view: View,
): (b: Pick<Block, 'kind' | 'name_en' | 'name_ar' | 'title_en' | 'title_ar'>) => string {
  const t = useTranslations('pages.overview.kinds');
  const locale = useLocale();
  return (b) => {
    const own = locale === 'ar' ? b.name_ar || b.name_en : b.name_en || b.name_ar;
    const key = `${view}.${b.kind}`;
    return (
      own || pick(locale, b.title_en ?? null, b.title_ar ?? null) || (t.has(key as never) ? t(key as never) : b.kind)
    );
  };
}

/** The Arabic value on the Arabic screen where there is one. */
export function pick(locale: string, en: string | null, ar: string | null): string {
  return (locale === 'ar' ? ar || en : en || ar) ?? '';
}
