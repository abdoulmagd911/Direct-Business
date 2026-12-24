// Landing 91 (V548): a file of the whole company. The database says whose each row is (api.import_route); each
// organisation's rows then go through its own import — the same reads, preview and Confirm as a file of one organisation —
// so every rule of the import holds here too. This file splits the rows, asks for each organisation, and confirms them one
// after another. A row nobody can be named for is held with why, never guessed.
import { existingFromImportLedger, toApplyPayload } from './apply';
import { applyElsewhere, elsewhereOf, elsewhereRows } from './elsewhere';
import { applySettled, expenseRowsToSettle, settledOf } from './expense-settle';
import type { HeldRow, NormalisedRow } from './normalise';
import { roundMoney } from './money';
import { buildPreview, type Preview } from './preview';
import { whyText, type Why, type WhyCode } from './reasons';
import { countRuleExcluded, ruleCheckOf, type RuleCount } from './rule-check';

/** One call to the database, by its api name. */
export type Ask = (name: string, args: Record<string, unknown>) => Promise<unknown>;

export type Organisation = { id: string; name_en: string; name_ar: string };
type Part = { organisation: Organisation; records: NormalisedRow[]; held: HeldRow[] };
/** Rows whose organisation only their customer's name or email suggests: a person says yes before they are placed (V598).
 * `choice`: the name and the email point to more than one organisation, so only one of them can be ticked. */
export type Suggestion = {
  key: string;
  customer: string;
  organisation: Organisation;
  rows: NormalisedRow[];
  choice: boolean;
};
export type Split = {
  parts: Part[];
  suggested: Suggestion[];
  /** Rows that would be written if their organisation were known. */
  unplaced: HeldRow[];
  /** Rows the file itself holds (not approved, no number, cancelled and never stored …). */
  held: HeldRow[];
};
export type OrganisationPlan = Part & {
  preview: Preview;
  count: RuleCount;
  excluded: boolean;
  revenue: number;
  cost: number;
};

/** What the database is asked: each row's client number and its two numbers, and the customer's name and email, which the
 * real invoice file carries in place of a client number (V598). */
export function routeRows(
  records: NormalisedRow[],
  held: HeldRow[],
  emails: Map<number, string> = new Map(),
): Record<string, unknown>[] {
  const one = (r: NormalisedRow, only: boolean) => ({
    row_no: r.rowNos[0] ?? 2,
    client_id: r.client_id ?? r.client_ids[0] ?? null,
    ...(r.client_ids.length > 1 ? { client_ids: r.client_ids } : {}),
    transaction_ref: r.transaction_ref,
    invoice_ref: r.invoice_ref,
    ...(r.customer ? { customer: r.customer } : {}),
    ...(emails.has(r.rowNos[0] ?? 2) ? { email: emails.get(r.rowNos[0] ?? 2) } : {}),
    ...(only ? { only_stored: true } : {}),
  });
  return [...records.map((r) => one(r, false)), ...held.flatMap((h) => (h.row ? [one(h.row, true)] : []))];
}

const WHY_CODE: Record<string, WhyCode> = {
  client_unknown: 'org_client_unknown',
  clients: 'org_clients',
  several: 'org_several',
  names: 'org_names',
  archived: 'org_archived',
};

/** A row with no organisation, and why: a client number is named, so a person can find it. */
function unplacedRow(row_no: number, answered: string | null, row: NormalisedRow): HeldRow {
  const code = WHY_CODE[answered ?? ''] ?? 'org_nobody';
  const why: Why =
    code === 'org_client_unknown' || code === 'org_clients'
      ? { code, values: { client: row.client_ids.join(', ') } }
      : code === 'org_names'
        ? { code, values: { customer: row.customer ?? '' } }
        : { code };
  return { row_no, reason: whyText(why), why, row };
}

/**
 * The file's rows by organisation, as the database answered; null when the answer is not one (a failed read). A row only
 * its customer's name suggests an organisation for is placed when a person ticked that name (`agreed` holds its key).
 */
export function splitByOrganisation(
  records: NormalisedRow[],
  held: HeldRow[],
  answer: unknown,
  agreed: ReadonlySet<string> = new Set(),
): Split | null {
  const a = answer as { rows?: unknown; organisations?: unknown } | null;
  if (!a || !Array.isArray(a.rows) || !Array.isArray(a.organisations)) return null;
  const parts = new Map<string, Part>();
  for (const o of a.organisations as Organisation[]) parts.set(o.id, { organisation: o, records: [], held: [] });
  const placed = new Map(
    (a.rows as { row_no: number; partner_id: string | null; options?: string[]; why: string | null }[]).map((r) => [
      r.row_no,
      r,
    ]),
  );
  const out: Split = { parts: [], suggested: [], unplaced: [], held: [] };
  const suggested = new Map<string, Suggestion>();
  for (const r of records) {
    const rowNo = r.rowNos[0] ?? 2;
    const p = placed.get(rowNo);
    // a row the answer does not name at all is a failed read, never a row quietly left out
    if (!p) return null;
    const part = p.partner_id ? parts.get(p.partner_id) : undefined;
    if (part) {
      part.records.push(r);
      continue;
    }
    const options = (p.options ?? []).flatMap((id) => parts.get(id) ?? []);
    const keyOf = (o: Part) => `${o.organisation.id}|${r.customer ?? ''}`;
    const said = options.filter((o) => agreed.has(keyOf(o)));
    if (said.length === 1) {
      said[0]!.records.push(r);
      continue;
    }
    for (const o of options) {
      const s = suggested.get(keyOf(o)) ?? {
        key: keyOf(o),
        customer: r.customer ?? '',
        organisation: o.organisation,
        rows: [],
        choice: false,
      };
      s.rows.push(r);
      s.choice ||= options.length > 1;
      suggested.set(s.key, s);
    }
    if (options.length > 0) continue;
    out.unplaced.push(unplacedRow(rowNo, p.why, r));
  }
  for (const h of held) {
    const p = h.row ? placed.get(h.row_no) : undefined;
    const part = p?.partner_id ? parts.get(p.partner_id) : undefined;
    if (part) part.held.push(h);
    // a cancellation the file gives to two organisations may be of a stored invoice: a person settles it
    else if (h.row && p?.why === 'clients') out.unplaced.push(unplacedRow(h.row_no, p.why, h.row));
    else out.held.push(h);
  }
  out.suggested = [...suggested.values()];
  out.parts = [...parts.values()].filter((p) => p.records.length + p.held.length > 0);
  return out;
}

/** One organisation's rows, read against what it has: the same four reads its own import makes, and its preview. */
export async function planOrganisation(ask: Ask, part: Part): Promise<OrganisationPlan> {
  const p_partner = part.organisation.id;
  const [ledger, rule] = await Promise.all([
    ask('import_ledger', { p_partner }),
    ask('finance_import_rule_check', { p_partner }),
  ]);
  const check = ruleCheckOf(rule);
  if (check === null) throw new Error('finance_import_rule_check');
  let { records, held } = part;
  const toSettle = expenseRowsToSettle(records);
  if (toSettle.length > 0) {
    const settled = settledOf(await ask('import_expense_preview', { p_partner, p_rows: toSettle }));
    if (settled === null) throw new Error('import_expense_preview');
    ({ records, held } = applySettled(records, held, settled));
  }
  const toCheck = elsewhereRows(records);
  if (toCheck.length > 0) {
    const found = elsewhereOf(await ask('import_elsewhere', { p_partner, p_rows: toCheck }));
    if (found === null) throw new Error('import_elsewhere');
    ({ records, held } = applyElsewhere(records, held, found));
  }
  const existing = existingFromImportLedger(ledger);
  const preview = buildPreview(existing, records, held, {});
  // The billing invoice of transactions the list already named is the same money as their own rows (V549).
  const known = new Set([...existing, ...records].flatMap((r) => (r.transaction_ref === null ? [r.invoice_ref] : [])));
  const billing = new Set(
    existing.flatMap((e) =>
      e.transaction_ref !== null && e.invoice_ref !== e.transaction_ref && known.has(e.transaction_ref)
        ? [e.invoice_ref]
        : [],
    ),
  );
  const sum = (f: (r: NormalisedRow) => number) => roundMoney(records.reduce((n, r) => n + f(r), 0));
  return {
    organisation: part.organisation,
    records,
    held,
    preview,
    count: countRuleExcluded(preview, check),
    excluded: check.excluded,
    revenue: sum((r) =>
      r.kind === 'invoice' && r.fully_paid && !r.billing && !billing.has(r.invoice_ref)
        ? (r.amount ?? 0) - r.wallet_topup
        : 0,
    ),
    cost: sum((r) => r.cost ?? 0),
  };
}

/** Every organisation of the file, a few at a time, in the order the database gave them. */
export async function planAll(ask: Ask, split: Split, at = 4): Promise<OrganisationPlan[]> {
  const out: OrganisationPlan[] = [];
  let next = 0;
  const worker = async () => {
    while (next < split.parts.length) {
      const i = next++;
      out[i] = await planOrganisation(ask, split.parts[i]!);
    }
  };
  await Promise.all(Array.from({ length: Math.min(at, split.parts.length) }, worker));
  return out;
}

export type WholeResult = { done: string[]; failed: { organisation: Organisation; error: unknown }[] };

/**
 * Confirm each organisation's import, one after another. One that is refused is said and the others go on: reading the
 * same file again finishes what is left, for what is already in is matched by its number. `started` is told the first
 * import opened, to store the file against it.
 */
export async function confirmAll(
  ask: Ask,
  plans: OrganisationPlan[],
  file: { signature: string; name: string },
  told: { started?: (batch: string) => Promise<void>; progress?: (done: number) => void } = {},
): Promise<WholeResult> {
  const out: WholeResult = { done: [], failed: [] };
  let opened = false;
  for (const [i, plan] of plans.entries()) {
    try {
      const batch = (await ask('import_batch_start', {
        p_partner: plan.organisation.id,
        p_signature: file.signature,
        p_file_name: file.name,
      })) as { id?: string } | null;
      if (!batch?.id) throw new Error('import_batch_start answered without a batch id');
      if (!opened) {
        opened = true;
        await told.started?.(batch.id);
      }
      const payload = toApplyPayload(plan.preview, plan.records, {});
      await ask('import_apply', {
        p_batch: batch.id,
        p_rows: payload.rows,
        p_held: payload.held,
        p_decisions: payload.decisions,
      });
      out.done.push(plan.organisation.id);
    } catch (error) {
      out.failed.push({ organisation: plan.organisation, error });
    }
    told.progress?.(i + 1);
  }
  return out;
}

/** What the file says for all its organisations together. */
export function totalsOf(plans: OrganisationPlan[]): { leaving: Preview['leaving']; undated: Preview['undated'] } {
  const add = (f: (p: Preview) => number) => roundMoney(plans.reduce((n, p) => n + f(p.preview), 0));
  return {
    leaving: { count: add((p) => p.leaving.count), amount: add((p) => p.leaving.amount) },
    undated: { count: add((p) => p.undated.count), flips: add((p) => p.undated.flips) },
  };
}
