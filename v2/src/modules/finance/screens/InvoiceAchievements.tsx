import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import { formatDate } from '@/core/i18n/format';

/** One achievement an invoice stands under, as api.finance_invoice_achievements answers it: never an amount. */
export type InvoiceAchievement = {
  id: string;
  number: string;
  title: string;
  happened_on: string | null;
  category_en: string;
  category_ar: string;
};

/** The achievements this invoice stands under (Landing 92, V594), under its own page; none, and nothing is drawn. */
export async function InvoiceAchievements({ rows }: { rows: InvoiceAchievement[] }) {
  if (!Array.isArray(rows) || !rows.length) return null;
  const [t, locale] = await Promise.all([getTranslations(), getLocale() as Promise<'en' | 'ar'>]);
  return (
    <section className="flex max-w-xl flex-col gap-2" data-invoice-achievements>
      <h2 className="text-lg font-semibold">{t('pages.achievements.title')}</h2>
      <ul className="flex flex-col divide-y divide-border rounded-lg border border-border">
        {rows.map((a) => (
          <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-sm">
            <span className="font-data text-xs text-muted">{a.number}</span>
            <Link
              href={`/kpis/achievements/${a.id}`}
              className="inline-flex min-h-11 min-w-0 items-center font-medium text-link hover:underline sm:min-h-0"
            >
              <bdi className="break-words">{a.title}</bdi>
            </Link>
            <span className="text-muted">{locale === 'ar' ? a.category_ar : a.category_en}</span>
            {a.happened_on ? <span className="text-muted">{formatDate(a.happened_on, locale)}</span> : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
