import { getLocale, getTranslations } from 'next-intl/server';
import { requireMe } from '@/core/auth/require-me';
import { failureRef, readAgain } from '@/core/db/read-again';
import { serverRpc } from '@/core/db/server-rpc';
import { CodesScreen } from '@/modules/codes/screens/CodesScreen';
import type { CodeDetail, CodeReasons, CompanyCodeRow, CodeRow, PartnerOption } from '@/modules/codes/types';
import { nameOf, type OrgAnswer } from '@/modules/org/types';
import { tradeName, type PartnersAnswer } from '@/modules/partners/types';
import type { RecordFile } from '@/ui/record/FilesSection';
import { Page } from '@/ui/shell/Page';
import { pageTitle } from '@/ui/shell/page-title';

export const generateMetadata = pageTitle('nav.codes');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Discount Codes: the list, the per-company view and the partners an attribution can name come from the
 * database's own reads; one code's detail only when its id is asked for. Each read is caught on its own,
 * so a missing side says which read failed instead of breaking the page. The page itself gates on the
 * codes level (a person at none sees no access, never an empty screen).
 */
export default async function CodesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [q, me, t] = await Promise.all([searchParams, requireMe(), getTranslations()]);
  const level = me.levels.codes ?? 'none';
  const rawCode = typeof q.code === 'string' ? q.code : undefined;
  const codeId = rawCode && UUID.test(rawCode) ? rawCode : null;
  // Landing 28: the detail's failure keeps its kind and code, so a failed detail says what failed.
  const detailFailure: { ref: string | null } = { ref: null };
  const [rows, companies, detail, clients, files, reasons, org] = await Promise.all([
    level === 'none' ? null : readAgain(() => serverRpc('codes_list', {}) as Promise<unknown>),
    level === 'none' ? null : readAgain(() => serverRpc('codes_by_company', {}) as Promise<unknown>),
    level === 'none' || !codeId
      ? null
      : readAgain(
          () => serverRpc('codes_detail', { p_code: codeId }),
          (e) => {
            detailFailure.ref = failureRef(e);
          },
        ),
    readAgain(() => serverRpc('partners', { p_filters: { side: 'client' } as never, p_limit: 500 })),
    // The selected code's own files (a failed read says so on the detail, never an empty section). The entity is
    // 'identifier': the id is a partner.identifier row, and the codes-level carve-out in 20261109000000 lets a
    // codes reader see it (F157 — 'campaign_code' is the short-trial code table, which never holds it).
    level === 'none' || !codeId ? null : readAgain(() => serverRpc('files', { p_entity: 'identifier', p_id: codeId })),
    // Landing 66 (F-12): the reasons behind the code's recorded uses and partners, and the people to name beside
    // them. Each is a read of its own beside the detail: when one does not answer, the page draws without that line.
    level === 'none' || !codeId ? null : readAgain(() => serverRpc('codes_reasons', { p_code: codeId })),
    level === 'none' || !codeId
      ? null
      : readAgain(() => serverRpc('org', {} as never) as unknown as Promise<OrgAnswer>),
  ]);
  const lang = (await getLocale()) as 'en' | 'ar';
  const people = Object.fromEntries(((org as OrgAnswer | null)?.people ?? []).map((p) => [p.id, nameOf(p, lang)]));
  const partners: PartnerOption[] = ((clients as PartnersAnswer | null)?.rows ?? []).map((p) => ({
    id: p.id,
    name: tradeName(p, lang),
  }));
  return (
    <Page page="codes" title={t('nav.codes')}>
      <CodesScreen
        rows={(rows as CodeRow[] | null) ?? []}
        detail={detail as CodeDetail | null}
        companyRows={(companies as CompanyCodeRow[] | null) ?? []}
        partners={partners}
        full={level === 'full'}
        selectedId={codeId}
        listFailed={level !== 'none' && rows === null}
        detailFailed={level !== 'none' && codeId !== null && detail === null}
        detailError={detailFailure.ref}
        companiesFailed={level !== 'none' && companies === null}
        files={(files as RecordFile[] | null) ?? null}
        filesFailed={level !== 'none' && codeId !== null && files === null}
        reasons={(reasons as CodeReasons | null) ?? null}
        people={people}
        financeOpen={(me.levels.finance ?? 'none') !== 'none'}
        moneyOpen={(me.levels.finance ?? 'none') !== 'none'}
        mayChangeTerms={me.levels.clients === 'full' && me.capabilities.includes('clients.identify')}
      />
    </Page>
  );
}
