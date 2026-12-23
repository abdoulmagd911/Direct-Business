import type { LoadRow } from './rows';

// Landing 90 (V584): a file of thousands is loaded in parts, each one saved whole or not at all, because one write that
// long would be cut off by the database. The rows of one organisation always go together.

export type Ref = { id: string; number: string; name: string };
export type Outcome = 'new' | 'join' | 'add' | 'held' | 'look' | 'bad' | 'skip';
export type PlanRow = {
  row: number;
  org: number;
  outcome: Outcome;
  with?: number;
  partner?: Ref;
  why?: 'name_long' | 'name_blocked' | 'two_organisations' | 'no_name' | 'archived' | 'no_access';
  clash?: { kind: string; value: string; row?: number; partner?: Ref }[];
  drop?: { kind: string; key: string; value: string; blocked: boolean }[];
  adds?: string[];
  kept?: string[];
  like?: { partner?: Ref; row?: number; name?: string };
};
export type PartAnswer = {
  request_id: string | null;
  created: number;
  updated: number;
  contacts: number;
  client_ids: number;
  left: PlanRow[];
};

const LOADED: readonly Outcome[] = ['new', 'join', 'add'];

/** The rows to send, one list for each organisation; numbers a person set aside are taken off before they leave. */
export function groupsOf(rows: LoadRow[], plan: PlanRow[]): LoadRow[][] {
  const by = new Map<number, LoadRow[]>();
  plan.forEach((p, i) => {
    const row = rows[i];
    if (!row || !LOADED.includes(p.outcome)) return;
    const gone = (kind: string, value: string) => !!p.drop?.some((d) => d.kind === kind && d.value === value);
    const out: LoadRow = { ...row };
    if (p.drop?.length) {
      out.client_ids = row.client_ids?.filter((c) => !gone('payments_client_id', c.value));
      out.vat = row.vat?.filter((v) => !gone('vat', v));
      out.cr = row.cr?.filter((v) => !gone('cr', v));
    }
    by.set(p.org, [...(by.get(p.org) ?? []), out]);
  });
  return [...by.values()];
}

export type Progress = {
  /** What is still to be sent. */
  rest: LoadRow[][];
  /** The saved parts, oldest first: undoing them from the last to the first undoes the load. */
  requests: string[];
  created: number;
  updated: number;
  contacts: number;
  client_ids: number;
  left: PlanRow[];
  /** Organisations the database refused on their own, with its reason. */
  refused: { row: number; error: unknown }[];
  size: number;
};

export const startOf = (groups: LoadRow[][]): Progress => ({
  rest: groups,
  requests: [],
  created: 0,
  updated: 0,
  contacts: 0,
  client_ids: 0,
  left: [],
  refused: [],
  size: 40,
});

const MOST_ROWS = 400;
const AIM_MS = 2500;

/** The next part: as many organisations as `size`, never past the rows one part may hold. */
function cut(rest: LoadRow[][], size: number): number {
  let rows = 0;
  let n = 0;
  while (n < rest.length && n < size && (n === 0 || rows + rest[n]!.length <= MOST_ROWS)) rows += rest[n++]!.length;
  return n;
}

/**
 * Sends the parts one after another until none is left. A part the database refuses is halved until the one
 * organisation it refuses is found: that one is left out and named, the others go in. When the server does not answer,
 * it stops and throws with everything saved so far kept in `step` — going on from there loads nothing twice, because
 * what is already in the app is found there.
 */
export async function loadParts(
  from: Progress,
  send: (rows: LoadRow[]) => Promise<PartAnswer>,
  opts: { step: (p: Progress) => void; refusal: (e: unknown) => boolean; now?: () => number },
): Promise<Progress> {
  const now = opts.now ?? (() => performance.now());
  let p = from;
  while (p.rest.length) {
    const n = cut(p.rest, p.size);
    const part = p.rest.slice(0, n);
    // more rows of one organisation than a part holds: the rest of them follow and find it by its name
    const rows = part.flat();
    const over = rows.length > MOST_ROWS ? [rows.slice(MOST_ROWS)] : [];
    const began = now();
    let a: PartAnswer;
    try {
      a = await send(rows.slice(0, MOST_ROWS));
    } catch (e) {
      // ten refused with nothing saved is not one bad organisation: stop, rather than ask thousands of times
      if (!opts.refusal(e) || (n === 1 && !p.requests.length && p.refused.length >= 9)) {
        opts.step({ ...p, size: Math.max(5, Math.floor(n / 2)) });
        throw e;
      }
      p =
        n > 1
          ? { ...p, size: Math.max(1, Math.floor(n / 2)) }
          : { ...p, rest: p.rest.slice(1), refused: [...p.refused, { row: part[0]![0]!.row, error: e }] };
      opts.step(p);
      continue;
    }
    const each = Math.max(1, now() - began) / n;
    p = {
      rest: [...over, ...p.rest.slice(n)],
      requests: a.request_id ? [...p.requests, a.request_id] : p.requests,
      created: p.created + a.created,
      updated: p.updated + a.updated,
      contacts: p.contacts + a.contacts,
      client_ids: p.client_ids + a.client_ids,
      left: [...p.left, ...a.left],
      refused: p.refused,
      // grow or shrink towards a part of a few seconds, at most double at a time
      size: Math.max(1, Math.min(100, p.size * 2, Math.round(AIM_MS / each))),
    };
    opts.step(p);
  }
  return p;
}
