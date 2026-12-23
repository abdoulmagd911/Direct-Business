'use client';
import { useLocale } from 'next-intl';
import { useCallback } from 'react';
import { command } from '@/core/commands/command';
import { formatDate, formatMoney, formatNumber } from '@/core/i18n/format';
import { nameOf, type OrgPerson } from '@/modules/org/types';
import { useCommandWords } from '@/ui/record/words';
import { fieldValue, typedNumber } from '../board';
import type { BoardField, Card, Screen } from '../types';

export const partnerName = (c: Card, locale: string) => (locale === 'ar' && c.partner_ar ? c.partner_ar : c.partner_en);

/** A field's value in words, or '' when the card has none. */
export function useFieldWords(screen: Screen, people: OrgPerson[]) {
  const locale = useLocale() as 'en' | 'ar';
  return (c: Card, f: BoardField): string => {
    const v = fieldValue(c, f);
    if (!v) return '';
    if (f.key === 'partner') return partnerName(c, locale);
    if (f.kind === 'date') return formatDate(v, locale);
    if (f.kind === 'number')
      return f.built_in
        ? formatMoney(typedNumber(v) ?? 0, locale)
        : formatNumber(typedNumber(v) ?? 0, locale, { maximumFractionDigits: 2 });
    if (f.kind === 'person') {
      const p = people.find((x) => x.id === v);
      return p ? nameOf(p, locale) : '';
    }
    if (f.key === 'source') {
      const s = screen.sources.find((x) => x.key === v);
      return s ? (locale === 'ar' ? s.name_ar : s.name_en) : '';
    }
    if (f.kind === 'list') {
      const o = f.options.find((x) => x.key === v);
      return o ? (locale === 'ar' ? o.ar : o.en) : '';
    }
    return v;
  };
}

/** One write: said in words with its Undo; true once it is saved. */
export function useAct() {
  const words = useCommandWords();
  return useCallback(
    async <T>(done: string, write: () => Promise<T>): Promise<T | undefined> =>
      (await command(words(done), write as never)) as T | undefined,
    [words],
  );
}
