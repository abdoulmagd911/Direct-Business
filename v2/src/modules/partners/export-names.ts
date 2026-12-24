import { rpc } from '@/core/db/rpc';
import { readToEnd } from '@/core/export/sheet';
import type { SheetWords } from '@/core/export/use-sheet-words';
import { nameOf, type OrgAnswer } from '@/modules/org/types';
import { tradeName, type PartnersAnswer } from './types';

/** Names for the ids a list's rows carry, for its file (V780): '' for no id, and said in words for one the reader may not see. */
export type SheetNames = Record<
  'person' | 'team' | 'department' | 'partner',
  (id: string | null | undefined) => string
>;

/** Everyone, and — only when a row names an organisation — every organisation the reader may see, archived ones too. */
export async function readSheetNames(w: SheetWords, partnerIds: (string | null)[] = []): Promise<SheetNames> {
  const [org, partners] = await Promise.all([
    rpc('org', {} as never, { retry: true }) as unknown as Promise<OrgAnswer>,
    partnerIds.some(Boolean)
      ? readToEnd(
          (p_limit, p_offset) =>
            rpc(
              'partners',
              { p_filters: { include_archived: true }, p_limit, p_offset },
              { retry: true },
            ) as unknown as Promise<PartnersAnswer>,
          500,
          (p) => p.id,
        )
      : [],
  ]);
  const by = (pairs: [string, string][]) => {
    const names = new Map(pairs);
    return (id: string | null | undefined) => (id ? (names.get(id) ?? w.t('export.hidden')) : '');
  };
  return {
    person: by(org.people.map((p) => [p.id, nameOf(p, w.locale)])),
    team: by(org.teams.map((x) => [x.id, w.pick(x.name_en, x.name_ar)])),
    department: by(org.departments.map((x) => [x.id, w.pick(x.name_en, x.name_ar)])),
    partner: by(partners.map((p) => [p.id, tradeName(p, w.locale)])),
  };
}
