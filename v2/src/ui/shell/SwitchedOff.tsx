'use client';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { useMaybeMe } from '@/core/auth/me-context';
import { offPageAt } from '@/core/registry/switches';
import { DataState } from '../DataState';
import { PageHeader } from '../PageHeader';
import { PageFrame } from './AppShell';
import { isAdmin } from './nav';

/**
 * An address of a module that is off says so (V513, V847): one place for every page of it, records and dialogs' routes
 * included, before the page's own "no access". An admin gets the way to the switch, everyone else the way back.
 */
export function SwitchedOff({ children }: { children: ReactNode }) {
  const t = useTranslations();
  const me = useMaybeMe();
  const pathname = usePathname();
  const off = me ? offPageAt(me, pathname) : null;
  if (!me || !off) return <>{children}</>;
  const what = t(off.label);
  return (
    <PageFrame>
      <PageHeader title={what} />
      <div data-switched-off={off.switch}>
        <DataState
          kind="no-access"
          message={t(isAdmin(me) ? 'state.switchedOffAdmin' : 'state.switchedOff', { what })}
          back={
            isAdmin(me)
              ? { href: '/settings/modules', label: t('state.toModules') }
              : { href: '/', label: t('state.toStart') }
          }
        />
      </div>
    </PageFrame>
  );
}
