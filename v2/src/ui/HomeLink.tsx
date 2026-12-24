'use client';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import type { ComponentProps } from 'react';
import { useMaybeMe } from '@/core/auth/me-context';
import { homeOf, moduleOn } from '@/core/registry/switches';

/** The way back to My day; while My day is switched off (V847) it leads to the start page, and says so. */
export function HomeLink({ children, ...props }: Omit<ComponentProps<typeof Link>, 'href'>) {
  const t = useTranslations('state');
  const me = useMaybeMe();
  const on = !me || moduleOn(me, 'my_day');
  return (
    <Link href={me ? homeOf(me) : '/my-day'} {...props}>
      {on ? children : t('toStart')}
    </Link>
  );
}
