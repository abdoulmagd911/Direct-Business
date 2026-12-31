'use client';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useMaybeMe } from '@/core/auth/me-context';
import { buttonVariants } from '../button-variants';
import { cn } from '../cn';
import { MenuItem } from '../Menu';
import { Crumbs } from '../PageHeader';
import { groupOf, parentOf } from './nav';

/**
 * The menu holds at most nine entries (V633, V803), so a page may stand under another one: Projects under Tasks,
 * Discount codes under Finance, Appraisal and the Career view under Achievements, Activity under the Overview. The page
 * above shows a button to each page under it that the person may open (`PageDoors`, in its header); the page below says
 * where it stands and leads back (`useGroupCrumb`, `PageTrail`). Both are read from the registry's `nav.tabOf`, as the
 * menu is, so a page is never out of the menu without a way in.
 */
export function PageDoors({ of, onPhone = true }: { of: string; onPhone?: boolean }) {
  const t = useTranslations();
  const me = useMaybeMe();
  if (!me) return null;
  return groupOf(me, of).map((e) => (
    <Link
      key={e.key}
      href={e.route}
      className={cn(buttonVariants({ variant: 'secondary' }), onPhone ? 'max-sm:h-11' : 'max-sm:hidden')}
      data-page-door={e.page}
    >
      {t(e.label)}
    </Link>
  ));
}

/** The same buttons as entries of a page's ⋯ menu: on a phone a page keeps one main action beside its title (V816). */
export function PageDoorItems({ of }: { of: string }) {
  const t = useTranslations();
  const me = useMaybeMe();
  if (!me) return null;
  return groupOf(me, of).map((e) => (
    <MenuItem key={e.key} asChild>
      <Link href={e.route} data-menu-page-door={e.page}>
        {t(e.label)}
      </Link>
    </MenuItem>
  ));
}

/** The page this one stands under, as a breadcrumb — none when it has its own place in the person's menu. */
export function useGroupCrumb(page: string): { label: string; href: string } | null {
  const t = useTranslations();
  const me = useMaybeMe();
  const parent = me ? parentOf(me, page) : null;
  return parent ? { label: t(parent.label), href: parent.route } : null;
}

/** The same line for a page whose header is a banner: "Tasks / Projects" above it. */
export function PageTrail({ page, label }: { page: string; label: string }) {
  const up = useGroupCrumb(page);
  return up ? <Crumbs crumbs={[up, { label }]} /> : null;
}
