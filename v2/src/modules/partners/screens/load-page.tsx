import { getTranslations } from 'next-intl/server';
import { requireMe } from '@/core/auth/require-me';
import { serverRpc } from '@/core/db/server-rpc';
import type { OrgAnswer } from '@/modules/org/types';
import { DataState } from '@/ui/DataState';
import { PageHeader } from '@/ui/PageHeader';
import { Page } from '@/ui/shell/Page';
import { SIDE_PAGE, SIDE_ROUTE, type ListEntry, type Side } from '../types';
import { LoadFromFile } from './LoadFromFile';

/**
 * Load from a file (Landing 90, V580 to V584): organisations of one side, with their numbers and contacts. Open to
 * who may add organisations (Full) and set their identifiers — the database asks the same.
 */
export async function LoadPage({ side }: { side: Side }) {
  const [me, t] = await Promise.all([requireMe(), getTranslations()]);
  const page = SIDE_PAGE[side];
  const list = side === 'client' ? t('nav.clients') : t('nav.suppliers_partners');
  const title = t('partners.load.title');
  const crumbs = [{ label: list, href: SIDE_ROUTE[side] }, { label: title }];
  if (me.levels[page] !== 'full' || !me.capabilities.includes(`${page}.identify`))
    return (
      <Page page={page} title={list}>
        <PageHeader crumbs={crumbs} title={title} />
        <DataState
          kind="no-access"
          what={title}
          message={t('state.noAccess', { what: title })}
          back={{ href: SIDE_ROUTE[side], label: list }}
        />
      </Page>
    );
  const [org, types] = (await Promise.all([
    serverRpc('org', {} as never),
    serverRpc('list', { p_list: 'side_type' }),
  ])) as unknown as [OrgAnswer, ListEntry[]];
  return (
    <Page page={page} title={list}>
      <PageHeader crumbs={crumbs} title={title} />
      <LoadFromFile
        side={side}
        meId={me.person.id}
        mayAssign={me.capabilities.includes(`${page}.assign`)}
        people={org.people}
        types={types.filter((x) => x.side === side && x.active !== false)}
      />
    </Page>
  );
}
