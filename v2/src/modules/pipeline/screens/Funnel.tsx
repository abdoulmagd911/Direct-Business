'use client';
import { ChevronDown, ChevronRight, Filter, SlidersHorizontal } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Fragment } from 'react';
import { formatMoney, formatNumber } from '@/core/i18n/format';
import { IconButton } from '@/ui/IconButton';
import { funnelOf, named } from '../board';
import type { Board, Card } from '../types';

/**
 * The funnel over the board (board 27; board 31 on a phone, where the stages stand one under the other): how many cards
 * stand at each stage, what they are worth, and how many went on to the next. What it shows is the board's own setting.
 */
export function Funnel({ board, cards, onEdit }: { board: Board; cards: Card[]; onEdit?: () => void }) {
  const t = useTranslations('pages.pipeline');
  const locale = useLocale() as 'en' | 'ar';
  const f = funnelOf(board, cards);
  const first = f.steps[0]?.stage;
  if (!first) return null;
  if (!board.funnel_count && !board.funnel_value && !board.funnel_conversion && !onEdit) return null;
  // the sign every other page writes: Intl's Arabic percent is another one (٪)
  const pct = (n: number) => `${formatNumber(Math.round(n * 100), locale)}%`;
  const won =
    board.funnel_conversion && f.won && f.wonRate !== null && f.won.id !== first.id
      ? t('funnel.rate', { from: named(first, locale), to: named(f.won, locale), rate: pct(f.wonRate) })
      : null;
  const tag = 'rounded-pill border border-border-strong px-2.5 py-1 text-xs font-medium text-strong max-sm:hidden';
  return (
    <section
      className="flex flex-col gap-4 rounded-xl border border-border bg-raised p-5 shadow-1 max-sm:p-4"
      aria-label={t('funnel.title')}
      data-funnel
    >
      <header className="flex flex-wrap items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-pill bg-accent-soft text-accent-text">
          <Filter className="size-5" aria-hidden="true" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col">
          <h2 className="text-lg font-semibold leading-6 text-strong">{t('funnel.title')}</h2>
          {won ? <span className="text-sm text-muted sm:hidden">{won}</span> : null}
        </div>
        {board.funnel_value ? (
          <span className={tag} data-funnel-open>
            {t('funnel.open', { amount: formatMoney(f.openValue, locale) })}
          </span>
        ) : null}
        {won ? (
          <span className={tag} data-funnel-won>
            {won}
          </span>
        ) : null}
        {onEdit ? <IconButton label={t('editStages')} icon={<SlidersHorizontal />} onClick={onEdit} /> : null}
      </header>
      <ol className="flex min-w-0 gap-x-3 gap-y-1 max-sm:flex-col sm:overflow-x-auto">
        {f.steps.map((s) => (
          <Fragment key={s.stage.id}>
            <li
              className="grid min-w-0 flex-1 gap-1.5 sm:min-w-28 sm:content-start max-sm:grid-cols-[minmax(0,1fr)_auto] max-sm:items-center max-sm:gap-x-3"
              data-funnel-step={s.stage.key}
              data-count={s.count}
              data-reached={s.reached}
            >
              <span className="min-w-0 text-sm text-text [overflow-wrap:anywhere]">{named(s.stage, locale)}</span>
              {board.funnel_count ? (
                <span className="font-data text-2xl font-semibold leading-8 text-strong max-sm:text-end max-sm:text-lg">
                  {formatNumber(s.count, locale)}
                </span>
              ) : (
                <span className="sm:hidden" />
              )}
              <span className="h-2 overflow-hidden rounded-pill bg-pressed" aria-hidden="true">
                <span className="block h-full rounded-pill bg-primary" style={{ width: `${s.share * 100}%` }} />
              </span>
              {board.funnel_value ? (
                <span className="font-data text-sm text-strong max-sm:text-end">
                  {t('sar', { amount: formatMoney(s.value, locale) })}
                </span>
              ) : null}
            </li>
            {board.funnel_conversion && s.next !== null ? (
              <li
                className="flex shrink-0 items-center text-xs font-medium text-text sm:flex-col sm:justify-center max-sm:gap-1.5"
                data-funnel-next={s.stage.key}
              >
                <ChevronRight className="size-4 text-muted rtl:rotate-180 max-sm:hidden" aria-hidden="true" />
                <ChevronDown className="size-4 text-muted sm:hidden" aria-hidden="true" />
                <span className="sr-only">{t('funnel.wentOn')} </span>
                <span className="font-data">{pct(s.next)}</span>
              </li>
            ) : null}
          </Fragment>
        ))}
      </ol>
    </section>
  );
}
