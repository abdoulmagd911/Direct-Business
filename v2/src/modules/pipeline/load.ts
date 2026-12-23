import 'server-only';
import { serverRpc } from '@/core/db/server-rpc';
import { readOrFail } from '@/modules/org/read-or-fail';
import type { OrgAnswer } from '@/modules/org/types';
import type { FileKindOption } from '@/ui/record/FilesSection';
import type { Choice, Screen } from './types';

export type PipelineData = { screen: Screen; org: OrgAnswer | null; kinds: FileKindOption[]; failed: string[] };

/** The kinds of file that go on a card, from the settings list: what names a person, an invoice or an old report does not. */
const NOT_ON_A_CARD = ['invoice', 'certificate', 'legacy_report', 'logo', 'avatar', 'travel_policy'];

const boardOf = async (card: string): Promise<string | null> => {
  const found = await Promise.all(
    ['deal', 'tender', 'opportunity'].map((e) =>
      serverRpc('pipeline_card', { p_entity: e, p_id: card }).then(
        (c) => (c as unknown as { board: string }).board,
        () => null,
      ),
    ),
  );
  return found.find(Boolean) ?? null;
};

/** One board with the cards this person may see (V703), and the names of the people on them. */
export async function loadPipeline(board: string | null, card: string | null, locale: string): Promise<PipelineData> {
  const failed: string[] = [];
  const read = (key: string | null) =>
    serverRpc('pipeline_screen', key ? { p_board: key } : {}) as unknown as Promise<Screen>;
  // a link to a card (the bell, the change log) names the card alone: it opens on the board the card is on
  if (!board && card) board = await boardOf(card);
  const [screen, org, kinds] = await Promise.all([
    // a board taken away since the link was made opens the first one
    read(board).catch((e: { key?: string }) => {
      if (board && e.key === 'pipeline.unknown_board') return read(null);
      throw e;
    }),
    readOrFail<OrgAnswer>('org', failed, () => serverRpc('org', {} as never)),
    readOrFail<(Choice & { active: boolean })[]>('file_kinds', failed, () =>
      serverRpc('list', { p_list: 'file_kind' }),
    ),
  ]);
  const tender = screen.board.base === 'tender';
  const on = (kinds ?? []).filter(
    (k) => k.active && !NOT_ON_A_CARD.includes(k.key) && (tender || k.key !== 'tender_document'),
  );
  return {
    screen,
    org,
    // "Other" keeps the file's own name, so it is the one offered first
    kinds: [...on.filter((k) => k.key === 'other'), ...on.filter((k) => k.key !== 'other')].map((k) => ({
      kind: k.key,
      purpose: k.key === 'tender_document' ? 'tender' : 'attachment',
      label: locale === 'ar' && k.name_ar ? k.name_ar : k.name_en,
    })),
    failed,
  };
}
