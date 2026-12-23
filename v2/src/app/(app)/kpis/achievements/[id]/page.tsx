import { RefreshCw } from 'lucide-react';
import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import { requireMe } from '@/core/auth/require-me';
import { recordIdOrNotFound } from '@/core/db/record-id';
import { serverRpc } from '@/core/db/server-rpc';
import { readOrFail as maybe } from '@/modules/org/read-or-fail';
import type { FromNote, PartnerRef } from '@/modules/my-day/types';
import type { OrgAnswer } from '@/modules/org/types';
import type { AchievementInvoice } from '@/modules/perf/invoices';
import { AchievementRecord, type AchievementRecordData } from '@/modules/perf/screens/AchievementRecord';
import type { AchievementDetail, Category } from '@/modules/perf/types';
import { historyRows, type RecordChange } from '@/ui/record/history';
import { DataState } from '@/ui/DataState';
import { buttonVariants } from '@/ui/button-variants';
import { cn } from '@/ui/cn';
import { PageHeader } from '@/ui/PageHeader';
import { Page } from '@/ui/shell/Page';
import { pageTitle } from '@/ui/shell/page-title';
import type { RecordComments } from '@/ui/record/Comments';
import type { RecordFile } from '@/ui/record/FilesSection';

export const generateMetadata = pageTitle('pages.achievements.title');

type ListEntry = { key: string; name_en: string; name_ar: string };

/** An achievement's record page (V95, GC-4): `/kpis/achievements/<id>?tab=…`. */
export default async function AchievementPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string | string[]; filter?: string | string[] }>;
}) {
  const [{ id }, { tab, filter }, me, locale] = await Promise.all([params, searchParams, requireMe(), getLocale()]);
  recordIdOrNotFound(id);
  const lang = locale as 'en' | 'ar';
  const failed: string[] = [];
  const a = await maybe<AchievementDetail>('achievement', failed, () => serverRpc('achievement', { p_id: id }));
  if (!a) {
    // refused (another department's) or not read: said in words, never an empty page
    const t = await getTranslations();
    const what = t('pages.achievements.title');
    return (
      <Page page="kpis" title={what}>
        <PageHeader title={what} />
        {failed.length ? (
          <DataState
            kind="failed"
            what={what}
            message={t('state.failed', { what })}
            // FIX-28: this page is a server page, so the retry is a link to the same record (read again) — the
            // failed read used to show with no Try again at all.
            action={
              <Link
                href={`/kpis/achievements/${id}`}
                className={cn(buttonVariants({ size: 'sm' }), 'ms-auto')}
                data-retry
              >
                <RefreshCw aria-hidden="true" />
                {t('common.tryAgain')}
              </Link>
            }
          />
        ) : (
          // this one achievement is closed to the reader, not Achievements (V731)
          <DataState
            kind="no-access"
            what={what}
            message={t('state.noAccess', { what: t('pages.achievements.thisOne') })}
            back={{ href: '/kpis/achievements', label: t('pages.achievements.backTo') }}
          />
        )}
      </Page>
    );
  }
  const [org, history, categories, systems, partner, fromNote, comments, files, impacts, invoices] = await Promise.all([
    maybe<OrgAnswer>('org', failed, () => serverRpc('org', {} as never)),
    maybe<RecordChange[]>('history', failed, () => serverRpc('record_history', { p_entity: 'achievement', p_id: id })),
    maybe<Category[]>('categories', failed, () => serverRpc('achievement_categories', { p_plan: a.plan_id })),
    maybe<ListEntry[]>('systems', failed, () => serverRpc('list', { p_list: 'ref_system' })),
    a.partner_id
      ? maybe<PartnerRef>('partner', failed, () => serverRpc('hover_partner', { p_id: a.partner_id! }))
      : Promise.resolve(null),
    maybe<FromNote | null>('from_note', failed, () => serverRpc('from_note', { p_entity: 'achievement', p_id: id })),
    // The Discussion's comments and the header's files count, read live beside the rest.
    maybe<RecordComments>('comments', failed, () => serverRpc('comments', { p_entity: 'achievement', p_id: id })),
    maybe<RecordFile[]>('files', failed, () => serverRpc('files', { p_entity: 'achievement', p_id: id })),
    maybe<ListEntry[]>('impacts', failed, () => serverRpc('list', { p_list: 'impact_level' })),
    // without Finance the invoices are not asked for, and nothing on the page says there could be any (V593)
    (me.levels.finance ?? 'none') === 'none'
      ? Promise.resolve('none' as const)
      : maybe<AchievementInvoice[]>('invoices', failed, () => serverRpc('achievement_invoices', { p_id: id })),
  ]);
  const data: AchievementRecordData = {
    a,
    tab: typeof tab === 'string' ? tab : 'overview',
    filter: typeof filter === 'string' ? filter : undefined,
    org,
    partnerName: partner ? (lang === 'ar' && partner.trade_name_ar) || partner.trade_name_en : null,
    // the organisation as the Edit dialog's picker holds it (id, number and both names)
    partner: partner
      ? {
          id: partner.id,
          number: partner.number,
          trade_name_en: partner.trade_name_en,
          trade_name_ar: partner.trade_name_ar,
        }
      : null,
    history: history ? historyRows(history, 'achievement', id) : null,
    comments,
    files,
    categories: categories ?? [],
    systems: (systems ?? []).map((s) => ({ key: s.key, name: lang === 'ar' ? s.name_ar : s.name_en })),
    impacts: (impacts ?? []).map((i) => ({ key: i.key, name: lang === 'ar' ? i.name_ar : i.name_en })),
    invoices,
    full: (me.levels.kpis ?? 'none') === 'full',
    meId: me.person.id,
    fromNote: fromNote ?? null,
    failed,
  };
  return (
    <Page page="kpis" bare>
      <AchievementRecord data={data} />
    </Page>
  );
}
