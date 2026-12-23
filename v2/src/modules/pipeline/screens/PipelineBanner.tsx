import type { ReactNode } from 'react';

/** The board's banner (board 27; V21's one gradient): where this is, the board's name, its cards and what they are worth. */
export function PipelineBanner({
  eyebrow,
  title,
  sub,
  children,
}: {
  eyebrow: ReactNode;
  title: string;
  sub: string;
  children: ReactNode;
}) {
  return (
    <header
      // check-allow: ui-no-hints — the kit's own banner tokens: this is the page's header (a name and its totals), not a hint
      className="banner-fill flex flex-wrap items-end gap-4 rounded-xl p-5 text-banner-text shadow-1 sm:p-6 xl:px-8 xl:py-7"
      data-pipeline-banner
    >
      <div className="flex min-w-0 flex-1 basis-[16rem] flex-col gap-1">
        <p
          // check-allow: ui-no-hints — the kit's own banner tokens: this is the page's header (a name and its totals), not a hint
          className="text-sm font-semibold text-banner-muted"
        >
          {eyebrow}
        </p>
        <h1
          // check-allow: ui-no-hints — the kit's own banner tokens: this is the page's header (a name and its totals), not a hint
          className="min-w-0 break-words font-display text-[28px] font-semibold leading-9 tracking-tight text-banner-text sm:text-[36px] sm:leading-[44px]"
        >
          {title}
        </h1>
        <p
          // check-allow: ui-no-hints — the kit's own banner tokens: this is the page's header (a name and its totals), not a hint
          className="text-[15px] leading-[22px] text-banner-text"
          data-board-total
        >
          {sub}
        </p>
      </div>
      {children}
    </header>
  );
}
