'use client';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { useMaybeMe } from '@/core/auth/me-context';
import { cn } from '@/ui/cn';

/** Whether this person may open Tasks. My day lists the tasks they are responsible for even when they may not. */
export function useTasksOpen(): boolean {
  const me = useMaybeMe();
  return !me || (me.levels.tasks ?? 'none') !== 'none';
}

/** A task's title on My day: it opens the task, or is plain text for a person who may not open Tasks. */
export function TaskTitle({
  number,
  className = 'break-words text-base font-medium',
  linkClassName = 'hover:underline',
  children,
  ...rest
}: {
  number: string;
  className?: string;
  /** What only a link carries: the underline, or the press area over the whole row. */
  linkClassName?: string;
  children: ReactNode;
  [key: `data-${string}`]: string | boolean | undefined;
}) {
  return useTasksOpen() ? (
    <Link href={`/tasks/${number}`} className={cn(className, linkClassName)} {...rest}>
      {children}
    </Link>
  ) : (
    <span className={className} data-task-plain>
      {children}
    </span>
  );
}
