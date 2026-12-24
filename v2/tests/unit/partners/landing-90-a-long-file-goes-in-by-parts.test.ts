// Landing 90 (V584): the parts of a load — whole organisations, one bad one left out, nothing lost when it stops.
import { describe, expect, it } from 'vitest';
import {
  groupsOf,
  loadParts,
  startOf,
  type PartAnswer,
  type PlanRow,
  type Progress,
} from '@/modules/partners/load/parts';
import type { LoadRow } from '@/modules/partners/load/rows';

const org = (n: number, rows = 1): LoadRow[] =>
  Array.from({ length: rows }, (_, i) => ({ row: n * 1000 + i, trade_name_en: `TEST ${n}` }));
const orgsIn = (rows: LoadRow[]) => new Set(rows.map((r) => r.trade_name_en)).size;
const answer = (rows: LoadRow[], id: string | null = `q${rows[0]!.row}`): PartAnswer => ({
  request_id: id,
  created: orgsIn(rows),
  updated: 0,
  contacts: 0,
  client_ids: 0,
  left: [],
});
const run = async (
  from: Progress,
  send: (rows: LoadRow[], key: string) => Promise<PartAnswer>,
  lost: (key: string) => PartAnswer | null = () => null,
) => {
  let last = from;
  const end = await loadParts(from, async (key, rows) => (rows ? send(rows, key) : lost(key)), {
    step: (p) => (last = p),
    refusal: (e) => e === 'refused',
    now: (() => {
      let t = 0;
      return () => (t += 500);
    })(),
  }).catch((e) => ({ stopped: e as unknown }));
  return { end, last };
};

describe('the rows sent', () => {
  it('are the ones the plan loads, kept with their organisation, without a number set aside', () => {
    const rows: LoadRow[] = [
      { row: 2, trade_name_en: 'TEST A', client_ids: [{ value: '1' }, { value: '2' }], vat: ['7'] },
      { row: 3, trade_name_en: 'TEST B' },
      { row: 4, client_ids: [{ value: '1' }] },
      { row: 5, trade_name_en: 'TEST C' },
    ];
    const plan = [
      { row: 2, org: 1, outcome: 'new', drop: [{ kind: 'payments_client_id', key: '2', value: '2', blocked: false }] },
      { row: 3, org: 2, outcome: 'look' },
      { row: 4, org: 1, outcome: 'join' },
      { row: 5, org: 4, outcome: 'held' },
    ] as PlanRow[];
    expect(groupsOf(rows, plan)).toEqual([[{ ...rows[0], client_ids: [{ value: '1' }] }, rows[2]]]);
  });
});

describe('the parts', () => {
  it('send everything once, never an organisation in two parts, never more than 400 rows', async () => {
    const groups = Array.from({ length: 300 }, (_, i) => org(i + 1, 1 + (i % 7)));
    const seen: LoadRow[][] = [];
    const { end } = await run(startOf(groups), async (rows) => (seen.push(rows), answer(rows)));
    expect(seen.flat()).toEqual(groups.flat());
    expect(Math.max(...seen.map((s) => s.length))).toBeLessThanOrEqual(400);
    expect(seen.reduce((n, s) => n + orgsIn(s), 0)).toBe(300);
    expect(end).toMatchObject({ created: 300, rest: [] });
  });

  it('send an organisation of 900 rows in turn', async () => {
    const seen: number[] = [];
    await run(startOf([org(1, 900), org(2)]), async (rows) => (seen.push(rows.length), answer(rows)));
    expect(seen).toEqual([400, 400, 101]);
  });

  it('leave out the one organisation the database refuses, and name it', async () => {
    const groups = Array.from({ length: 30 }, (_, i) => org(i + 1));
    const { end } = await run(startOf(groups), async (rows) => {
      if (rows.some((r) => r.row === 17000)) throw 'refused';
      return answer(rows);
    });
    expect(end).toMatchObject({ created: 29, refused: [{ row: 17000, error: 'refused' }], rest: [] });
  });

  it('stop when everything is refused, instead of asking for every row', async () => {
    let asked = 0;
    const { end } = await run(startOf(Array.from({ length: 3000 }, (_, i) => org(i + 1))), async () => {
      asked++;
      throw 'refused';
    });
    expect(end).toEqual({ stopped: 'refused' });
    expect(asked).toBeLessThan(30);
  });

  it('stop with what was saved in hand when the server does not answer, and go on from there', async () => {
    let n = 0;
    const groups = Array.from({ length: 100 }, (_, i) => org(i + 1));
    const { end, last } = await run(startOf(groups), async (rows) => {
      if (++n === 2) throw 'silence';
      return answer(rows);
    });
    expect(end).toEqual({ stopped: 'silence' });
    expect(last).toMatchObject({ created: 40, requests: ['q1000'] });
    const more = await run(last, async (rows) => answer(rows));
    expect(more.end).toMatchObject({ created: 100, rest: [] });
    expect((more.end as Progress).requests[0]).toBe('q1000');
  });

  it('count a part that was saved although its answer was lost, so the Undo knows it', async () => {
    let n = 0;
    const saved = new Map<string, PartAnswer>();
    const seen: LoadRow[] = [];
    const send = async (rows: LoadRow[], key: string) => {
      seen.push(...rows);
      saved.set(key, answer(rows));
      if (++n === 2) throw 'silence';
      return answer(rows);
    };
    const groups = Array.from({ length: 100 }, (_, i) => org(i + 1));
    const { last } = await run(startOf(groups), send);
    const more = await run(last, send, (key) => saved.get(key) ?? null);
    expect(more.end).toMatchObject({ created: 100, rest: [], requests: ['q1000', 'q41000'] });
    expect(seen).toEqual(groups.flat());
  });
});
