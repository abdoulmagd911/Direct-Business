'use client';
import { Building2, Check, ChartColumn, ListChecks, Sun } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { Theme } from '@/core/prefs';
import { cn } from './cn';

/**
 * The app in small, in a mode and an accent not chosen yet (Landing 80, board "Themes"): it carries data-theme and
 * data-accent itself, so every colour in it is the real one. A picture, not a screen: nothing in it can be pressed.
 */
export function LookPreview({ theme, accent, label }: { theme: Theme; accent: string; label: string }) {
  const t = useTranslations();
  const menu = [
    { icon: Sun, word: t('nav.my_day') },
    { icon: ListChecks, word: t('nav.tasks') },
    { icon: Building2, word: t('nav.clients') },
    { icon: ChartColumn, word: t('nav.reports') },
  ];
  return (
    <div
      role="img"
      aria-label={label}
      data-look-preview
      data-theme={theme}
      data-accent={accent}
      className="flex min-h-72 overflow-hidden rounded-lg border border-border-strong bg-bg text-text"
    >
      <div className="flex w-[108px] shrink-0 flex-col gap-1.5 bg-nav-bg p-2 max-sm:w-12">
        {menu.map(({ icon: Icon, word }, i) => (
          <span
            key={word}
            className={cn(
              'flex h-7 items-center gap-2 rounded-md px-2 text-xs font-medium max-sm:justify-center',
              i === 0 ? 'bg-nav-active text-nav-active-text' : 'text-nav-muted',
            )}
          >
            <Icon className="size-3.5 shrink-0" />
            <span className="truncate max-sm:hidden">{word}</span>
          </span>
        ))}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2.5 p-3">
        {/* check-allow: ui-no-hints — the kit's own banner tokens: a picture of My day's header, not a hint */}
        <div className="banner-fill rounded-md px-3.5 py-3 font-display text-lg font-semibold text-banner-text">
          {t('look.preview.hello')}
        </div>
        <div className="flex flex-col gap-2 rounded-md border border-border bg-raised p-3 text-xs">
          <span className="text-sm font-semibold text-strong">{t('look.preview.title3')}</span>
          {(['one', 'two', 'three'] as const).map((k, i) => (
            <span key={k} className="flex items-center gap-2">
              <span
                className={cn(
                  'grid size-4 shrink-0 place-items-center rounded-pill',
                  i === 0 ? 'bg-primary text-on-primary' : 'border border-border-strong',
                )}
              >
                {i === 0 ? <Check className="size-3" /> : null}
              </span>
              {t(`look.preview.${k}`)}
            </span>
          ))}
          <span className="mt-1 h-1.5 overflow-hidden rounded-pill bg-pressed">
            <span className="block h-full w-1/3 rounded-pill bg-primary" />
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span className="rounded-pill bg-primary px-3.5 py-1.5 text-xs font-semibold text-on-primary">
            {t('look.preview.add')}
          </span>
          <span className="text-xs font-medium text-accent-text">{t('look.preview.open')}</span>
        </div>
      </div>
    </div>
  );
}
