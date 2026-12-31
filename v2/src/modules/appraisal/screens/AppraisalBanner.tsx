import { Check } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/ui/cn';
import type { CycleStep, Step } from '../scoring';

/**
 * The appraisal's banner (the Session 2 boards 11 to 18; V21's one gradient, `banner-fill`): a small line saying where
 * this is, the heading, a line under it, and at the end edge whatever the page puts there — the cycle switch, a link.
 * On a narrow screen the end part drops under the words, never onto them.
 */
export function AppraisalBanner({
  eyebrow,
  title,
  sub,
  children,
}: {
  eyebrow: ReactNode;
  title: string;
  sub?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header
      // check-allow: ui-no-hints — the kit's own banner tokens: this is the page's header (a name and its dates), not a hint
      className="banner-fill flex flex-wrap items-end gap-4 rounded-xl p-5 text-banner-text shadow-1 sm:p-6 xl:px-8 xl:py-7"
      data-appraisal-banner
    >
      <div className="flex min-w-0 flex-1 basis-[18rem] flex-col gap-1">
        <p
          // check-allow: ui-no-hints — the kit's own banner tokens: this is the page's header (a name and its dates), not a hint
          className="text-sm font-semibold text-banner-muted"
        >
          {eyebrow}
        </p>
        <h1
          // check-allow: ui-no-hints — the kit's own banner tokens: this is the page's header (a name and its dates), not a hint
          className="min-w-0 break-words font-display text-[28px] font-semibold leading-9 tracking-tight text-banner-text sm:text-[36px] sm:leading-[44px]"
        >
          {title}
        </h1>
        {sub ? (
          <p
            // check-allow: ui-no-hints — the kit's own banner tokens: this is the page's header (a name and its dates), not a hint
            className="text-[15px] leading-[22px] text-banner-text"
          >
            {sub}
          </p>
        ) : null}
      </div>
      {children ? <div className="flex max-w-full shrink-0 flex-wrap items-center gap-2">{children}</div> : null}
    </header>
  );
}

/**
 * The cycle's steps as one track (board 11; V891: by the names and days an admin gave them, a hidden one left out): the steps behind are ticked, the current one is filled, the ones ahead are
 * outlined. On a phone the track keeps its numbers and the current step is named in one line under it.
 */
export function StepTrack({
  steps,
  step,
  label,
  word,
  due,
  now,
}: {
  steps: readonly CycleStep[];
  step: Step;
  label: string;
  word: (s: Step) => string;
  /** The day a step is due, in words; it is shown and stops nothing. */
  due: (s: CycleStep) => string | null;
  /** The current step in words for a narrow screen: "Step 2 of 6 · Self". */
  now: string;
}) {
  const at = steps.findIndex((s) => s.step === step);
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-raised px-3 py-4 shadow-1 sm:px-6">
      <ol className="flex items-start" aria-label={label} data-appraisal-steps>
        {steps.map((s, i) => (
          <li
            key={s.step}
            className="relative flex min-w-0 flex-1 flex-col items-center gap-2"
            aria-current={s.step === step ? 'step' : undefined}
            data-appraisal-step={s.step}
          >
            {i > 0 ? (
              <span
                aria-hidden="true"
                className={cn(
                  'absolute end-1/2 top-4 h-0.5 w-full -translate-y-1/2',
                  i <= at ? 'bg-inverse' : 'bg-border-strong',
                )}
              />
            ) : null}
            <span
              className={cn(
                'relative z-[1] flex size-8 items-center justify-center rounded-pill border font-data text-sm font-semibold',
                i < at && 'border-inverse bg-inverse text-on-inverse',
                i === at && 'border-primary bg-primary text-on-primary',
                i > at && 'border-border-strong bg-raised text-muted',
              )}
            >
              {i < at ? <Check aria-hidden="true" className="size-4" /> : i + 1}
            </span>
            <span
              className={cn(
                'max-w-full px-1 text-center text-sm [overflow-wrap:anywhere]',
                'max-sm:sr-only',
                i === at ? 'font-semibold text-strong' : 'text-muted',
              )}
            >
              {word(s.step)}
              {due(s) ? (
                <span className="block text-sm font-normal text-muted" data-appraisal-step-due={s.due_on}>
                  {due(s)}
                </span>
              ) : null}
            </span>
          </li>
        ))}
      </ol>
      <p className="text-center text-[15px] font-semibold text-strong sm:hidden" aria-hidden="true">
        {now}
      </p>
    </div>
  );
}
