'use client';
import { useId } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { formatDate } from '@/core/i18n/format';
import { useRules, useWeekStart, useWeekend } from '@/core/settings/app-flags';
import { cn } from '@/ui/cn';
import { DatePicker } from '@/ui/DatePicker';
import { TimeInput } from '@/ui/Input';
import { hasPassed, laterToday, tomorrowDayName, WHEN_KEYS, whenFor, type When, type WhenKey } from '../when';

/** The When chips' look, shared with the task form's Due chips (V286). */
export const whenChip = (on: boolean) =>
  cn(
    'inline-flex min-h-11 items-center rounded-pill border px-3.5 text-sm font-medium focus-visible:outline-2 focus-visible:outline-focus',
    on
      ? 'border-accent bg-accent-soft text-strong'
      : 'border-border bg-raised text-muted hover:bg-surface hover:text-text',
  );

/** "Wed 14 Oct · 09:00": the Riyadh day and time, Gregorian, Latin digits, in Arabic too (V40). */
export function whenLine(w: When, locale: 'en' | 'ar'): string {
  const day = formatDate(`${w.day}T12:00:00+03:00`, locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: undefined,
  });
  return `${day.replace(/[,،]/g, '')} · ${w.time}`;
}

/**
 * When (productivity stage 2): Later today · Tomorrow · Next week · Pick a day, and always one line saying the result.
 * Pick a day opens a Day field, a Time field and the time chips set in Settings. Later today is not drawn when too little of the day is
 * left.
 */
export function WhenPicker({
  value,
  onChange,
  pick,
  onPick,
  now,
}: {
  value: WhenKey;
  onChange: (k: WhenKey) => void;
  pick: When;
  onPick: (w: When) => void;
  now: Date;
}) {
  const t = useTranslations();
  const locale = useLocale() as 'en' | 'ar';
  const dayId = useId();
  const { times } = useRules();
  const keys = WHEN_KEYS.filter((k) => k !== 'later_today' || laterToday(now, times));
  const weekend = useWeekend();
  const chosen = whenFor(value, now, pick, useWeekStart(), weekend, times);
  return (
    <div className="flex flex-col gap-2" data-when>
      <span className="text-sm font-medium">{t('pages.myDay.quick.when')}</span>
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t('pages.myDay.quick.when')}>
        {keys.map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={value === k}
            className={whenChip(value === k)}
            onClick={() => onChange(k)}
            data-when-chip={k}
          >
            {(k === 'tomorrow' ? tomorrowDayName(now, locale, weekend) : null) ?? t(`pages.myDay.quick.whenChips.${k}`)}
          </button>
        ))}
      </div>
      {value === 'pick' ? (
        <div className="flex flex-col gap-2" data-when-pick>
          {/* the day box with its calendar and Clear needs the width: on a phone Day and Time stack, and beside a wider
              Day the time keeps a narrow box (two equal halves squeezed the day to 26 px on a phone, "15 Nov 202" on a PC) */}
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_9rem]">
            <label className="flex min-w-0 flex-col gap-1.5 text-sm font-medium">
              {t('pages.myDay.quick.day')}
              <DatePicker
                id={dayId}
                value={pick.day || undefined}
                onChange={(v) => v && onPick({ ...pick, day: v })}
                chips="none"
                inputProps={{ 'data-when-day': '' }}
              />
            </label>
            <label className="flex min-w-0 flex-col gap-1.5 text-sm font-medium">
              {t('pages.myDay.quick.time')}
              <TimeInput value={pick.time} onChange={(time) => onPick({ ...pick, time })} data-when-time-field />
            </label>
          </div>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t('pages.myDay.quick.time')}>
            {times.chips.map((c) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={pick.time === c}
                className={whenChip(pick.time === c)}
                onClick={() => onPick({ ...pick, time: c })}
                data-when-time={c}
              >
                {c}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      {chosen ? (
        <p className="text-sm text-muted" data-when-result>
          {whenLine(chosen, locale)}
          {/* a real space between the time and the word, not a margin alone (Landing 34, item 15) */}
          {hasPassed(chosen, now) ? ' ' : null}
          {hasPassed(chosen, now) ? <span className="ms-1 text-danger">{t('pages.myDay.quick.passed')}</span> : null}
        </p>
      ) : null}
    </div>
  );
}
