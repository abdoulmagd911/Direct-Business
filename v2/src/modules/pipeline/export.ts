import { rpc } from '@/core/db/rpc';
import { sheetOf, type Column, type Sheet } from '@/core/export/sheet';
import type { SheetWords } from '@/core/export/use-sheet-words';
import { readSheetNames } from '@/modules/partners/export-names';
import { fieldValue, named, typedNumber } from './board';
import type { BoardField, Card, Screen } from './types';

type Row = { screen: Screen; card: Card };

/** The Pipeline as a file (V780): this board's cards as filtered, or every card of every board the reader may open. */
export async function pipelineSheet(
  w: SheetWords,
  everything: boolean,
  view: { screen: Screen; cards: Card[] },
): Promise<Sheet> {
  const screens = everything
    ? await Promise.all(
        view.screen.boards.map(
          (b) => rpc('pipeline_screen', { p_board: b.key }, { retry: true }) as unknown as Promise<Screen>,
        ),
      )
    : [{ ...view.screen, cards: view.cards }];
  const n = await readSheetNames(w);
  const { head, date, locale } = w;
  const stage = (r: Row, is: (s: Screen['board']['stages'][number]) => boolean) => {
    const s = r.screen.board.stages.find(is);
    return s ? named(s, locale) : '';
  };
  const said = (c: Card, f: BoardField) => {
    const v = fieldValue(c, f);
    if (!v) return '';
    if (f.kind === 'date') return date(v);
    if (f.kind === 'number') return typedNumber(v);
    if (f.kind === 'person') return n.person(v);
    if (f.kind === 'list') {
      const o = f.options.find((x) => x.key === v);
      return o ? w.pick(o.en, o.ar) : v;
    }
    return v;
  };
  // a field a board added is a column under its own name; two boards that name one alike share the column
  const added = [
    ...new Set(screens.flatMap((s) => s.board.fields.filter((f) => !f.built_in).map((f) => named(f, locale)))),
  ];
  const columns: Column<Row>[] = [
    [head('board'), (r) => named(r.screen.board, locale)],
    [head('number'), (r) => r.card.number],
    [head('title'), (r) => r.card.title],
    [head('stage'), (r) => stage(r, (s) => s.id === r.card.stage_id)],
    [head('reached'), (r) => stage(r, (s) => s.key === r.card.reached)],
    [head('partner'), (r) => w.pick(r.card.partner_en, r.card.partner_ar)],
    [head('responsible'), (r) => n.person(r.card.owner_id)],
    [head('value'), (r) => r.card.value_sar],
    [head('awardedValue'), (r) => r.card.awarded_value_sar],
    [head('due'), (r) => date(r.card.due)],
    [
      head('source'),
      (r) => {
        const s = r.screen.sources.find((x) => x.key === r.card.source);
        return s ? named(s, locale) : '';
      },
    ],
    [head('nextStep'), (r) => r.card.next_step],
    [head('etimadRef'), (r) => r.card.etimad_ref],
    [head('tenderNo'), (r) => r.card.tender_no],
    [head('ticketRef'), (r) => r.card.ticket_ref],
    ...added.map((name): Column<Row> => [
      name,
      (r) => {
        const f = r.screen.board.fields.find((x) => !x.built_in && named(x, locale) === name);
        return f ? said(r.card, f) : '';
      },
    ]),
  ];
  return sheetOf(
    columns,
    screens.flatMap((screen) => screen.cards.map((card) => ({ screen, card }))),
  );
}
