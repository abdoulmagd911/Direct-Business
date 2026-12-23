import Link from 'next/link';
import { cn } from '@/ui/cn';

/** One choice out of a few, each its own address: Team or Me, a year, a quarter. The open one is filled. */
export function Pills({
  label,
  items,
  className,
}: {
  label: string;
  items: { key: string; label: string; href: string; on: boolean }[];
  className?: string;
}) {
  return (
    <nav
      aria-label={label}
      className={cn(
        'inline-flex max-w-full flex-wrap gap-0.5 rounded-xl border border-border bg-raised p-1 sm:rounded-pill',
        className,
      )}
    >
      {items.map((i) => (
        <Link
          key={i.key}
          href={i.href}
          scroll={false}
          prefetch={false}
          aria-current={i.on ? 'true' : undefined}
          data-pill={i.key}
          className={cn(
            'inline-flex min-h-11 min-w-11 items-center justify-center rounded-pill px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus sm:min-h-8',
            i.on ? 'bg-primary font-semibold text-on-primary' : 'text-strong hover:bg-surface',
          )}
        >
          {i.label}
        </Link>
      ))}
    </nav>
  );
}
