'use client';
import * as RD from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { cn } from './cn';
import { IconButton } from './IconButton';

/**
 * A form that slides in from the end edge over the dimmed page (boards 28, 30 and 32): its small line and heading, its
 * own actions beside the close button, the form, and the buttons at the foot. The whole screen on a phone. Radix keeps
 * the focus inside and gives it back; `dirty` keeps a half-filled form open on Escape and on a click outside. A dialog
 * opened from it stands over it (both sit on the same layer, the later one on top).
 */
export function SideSheet({
  open,
  onClose,
  title,
  eyebrow,
  actions,
  children,
  footer,
  dirty = false,
  wide = false,
  name,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  eyebrow?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  dirty?: boolean;
  wide?: boolean;
  /** What the tests find it by. */
  name: string;
}) {
  const t = useTranslations('common');
  return (
    <RD.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <RD.Portal>
        <RD.Overlay className="motion-scrim fixed inset-0 z-40 bg-scrim" />
        <RD.Content
          aria-describedby={undefined}
          // the form itself takes the focus, not its close button: Tab goes to the first control
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            (e.currentTarget as HTMLElement).focus();
          }}
          onEscapeKeyDown={(e) => dirty && e.preventDefault()}
          onInteractOutside={(e) => dirty && e.preventDefault()}
          className={cn(
            'motion-panel fixed inset-y-0 end-0 z-40 flex max-w-full flex-col border-s border-border bg-raised pb-[var(--kb,0px)] text-text shadow-2 focus:outline-none max-sm:w-full sm:rounded-s-xl',
            wide ? 'w-[560px]' : 'w-[480px]',
          )}
          data-side-sheet={name}
        >
          <header className="flex items-center gap-2 border-b border-border px-6 py-3 max-sm:px-4">
            <div className="flex min-w-0 flex-1 flex-col">
              {eyebrow ? <span className="font-data text-sm font-medium text-muted">{eyebrow}</span> : null}
              <RD.Title className="min-w-0 font-display text-xl font-semibold leading-7 text-strong [overflow-wrap:anywhere]">
                {title}
              </RD.Title>
            </div>
            {actions}
            <RD.Close asChild>
              <IconButton label={t('close')} icon={<X />} data-panel-close />
            </RD.Close>
          </header>
          <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-6 py-5 max-sm:px-4">{children}</div>
          {footer ? (
            <footer className="flex justify-end gap-3 border-t border-border px-6 py-4 pb-[calc(1rem+env(safe-area-inset-bottom))] max-sm:px-4 max-sm:[&>*]:flex-1">
              {footer}
            </footer>
          ) : null}
        </RD.Content>
      </RD.Portal>
    </RD.Root>
  );
}
