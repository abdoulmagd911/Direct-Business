// The New invoice form's own rules (P4-4, GC-5, V610, V611, V617, V622): what a typed invoice sends, what it is told
// before it is sent, and the live totals beside it. The database decides what counts once the rows are saved — the
// totals here are only what the person is about to enter, worked out the way V611 says.

import { readNumber } from '@/core/numbers/read';
import { commissionTypeOf, type CommissionKind, type CommissionType } from './deal-type';

export type InvoiceKind = 'transaction' | 'standalone' | 'billing' | 'wallet_topup';
/** Credit note is not offered (V423, out of v1). */
export const KINDS: InvoiceKind[] = ['transaction', 'standalone', 'billing', 'wallet_topup'];

/** A row the database already holds (the edit screen, Landing 63): its id and the version the change is checked against. */
export type Held = { id?: string; version?: number };
export type LineDraft = Held & {
  key: string;
  product: string;
  service: string;
  name: string;
  qty: string;
  price: string;
};
export type ExpenseDraft = Held & {
  key: string;
  type: string;
  amount: string;
  status: string;
  merchant: string;
  reference: string;
};
export type InvoiceDraft = {
  kind: InvoiceKind;
  ref: string;
  status: string;
  created: string;
  paid: string;
  total: string;
  clientId: string;
  customerName: string;
  customerEmail: string;
  /**
   * Landing 63 (A3): the partner the person picked. The invoice is saved under it — by its own clues, or pinned to it
   * — or the save is refused; none picked is said on the form, never guessed from the words typed as the name.
   */
  partner: PickedPartner | null;
  /** Landing 47 (A7): which provider commission this is, when the invoice is a commission typed by hand; '' = none. */
  commissionType: CommissionType | '';
  /** The commission's proof — where its statement or transfer is kept. Required with a commission type. */
  commissionProof: string;
  lines: LineDraft[];
  expenses: ExpenseDraft[];
};

/** One entry of a Finance list (`api.list`): the word Payments uses, its meaning, and the names on screen. */
export type ListEntry = {
  id?: string;
  key: string;
  name_en: string;
  name_ar?: string | null;
  word?: string | null;
  maps_to?: string | null;
  service_id?: string | null;
  no_supplier_cost?: boolean | null;
  /** A channel that credits a person (Commercial): an individual's unit then names who is credited (V613). */
  credits_owner?: boolean | null;
};
/** The partner picked on the form, as the search answers it. */
export type PickedPartner = { id: string; number: string; trade_name_en: string; trade_name_ar: string | null };

/**
 * The rules of a typed entry that are settings (api.finance_entry_rules, Landing 63): the form says them before the
 * database does. Until it has answered, the form goes by the strict ones.
 */
export type EntryRules = { negativeAmounts: boolean };
export const STRICT_RULES: EntryRules = { negativeAmounts: false };
export function entryRulesOf(answer: unknown): EntryRules {
  if (!answer || typeof answer !== 'object') return STRICT_RULES;
  return { negativeAmounts: (answer as { negative_amounts?: unknown }).negative_amounts === true };
}

export type Lists = {
  status: ListEntry[];
  expenseStatus: ListEntry[];
  product: ListEntry[];
  service: ListEntry[];
  /** Every kind of commission, the hidden ones too: an invoice that names one still shows it (V747). */
  commission?: CommissionKind[];
};

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** A typed amount: blank is nothing, anything that is not surely one number is invalid (V841). */
export function amountOf(s: string): number | null | 'invalid' {
  if (s.trim() === '') return null;
  const n = readNumber(s);
  return n === null ? 'invalid' : Number(n);
}

export function lineTotal(l: Pick<LineDraft, 'qty' | 'price'>): number | null {
  const q = amountOf(l.qty);
  const p = amountOf(l.price);
  if (typeof q !== 'number' || typeof p !== 'number') return null;
  return round2(q * p);
}

export function linesTotal(lines: LineDraft[]): number {
  return round2(lines.reduce((sum, l) => sum + (lineTotal(l) ?? 0), 0));
}

let seq = 0;
export const newKey = () => `k${(seq += 1)}`;
export const blankLine = (): LineDraft => ({ key: newKey(), product: '', service: '', name: '', qty: '1', price: '' });
export const blankExpense = (): ExpenseDraft => ({
  key: newKey(),
  type: '',
  amount: '',
  status: '',
  merchant: '',
  reference: '',
});
export const blankInvoice = (today: string): InvoiceDraft => ({
  kind: 'transaction',
  ref: '',
  status: '',
  created: today,
  paid: '',
  total: '',
  clientId: '',
  customerName: '',
  customerEmail: '',
  partner: null,
  commissionType: '',
  commissionProof: '',
  lines: [],
  expenses: [],
});

const byKey = (list: ListEntry[], key: string) => list.find((e) => e.key === key);

/** A wallet top-up and a monthly invoice carry no revenue of their own (V616, V617). */
export const hasRevenue = (kind: InvoiceKind) => kind === 'transaction' || kind === 'standalone';

/**
 * The commission a draft names (Landing 47, A7): only a unit that carries revenue can be one, so a monthly invoice or
 * a wallet top-up names none, whatever the box still holds.
 */
export const commissionOf = (d: Pick<InvoiceDraft, 'kind' | 'commissionType'>): CommissionType | null =>
  hasRevenue(d.kind) ? commissionTypeOf(d.commissionType) : null;

export type Problem = { field: string; key: string };

const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));

/**
 * V821: may the total stay as it is beside lines that add up to something else? Only on a saved invoice, and only while
 * the edit touched neither the total nor a line's amount: what a file brought, or what was stored before, is said on
 * the form and never stands in the way of changing something else. An invoice that came from a file keeps its own total.
 */
export function totalMayDiffer(before: InvoiceDraft | null, after: InvoiceDraft, source: string | null): boolean {
  if (!before) return false;
  if (source === 'import') return true;
  const typed = amountOf(before.total) === amountOf(after.total);
  return typed && linesTotal(before.lines) === linesTotal(after.lines) && before.lines.length === after.lines.length;
}

/** What is missing or wrong, in the order the form is read; each key is a `finance.new.problem.*` line. */
export function problemsOf(
  d: InvoiceDraft,
  lists: Lists,
  rules: EntryRules = STRICT_RULES,
  mayDiffer = false,
): Problem[] {
  const out: Problem[] = [];
  // A1 (Landing 63): an amount is never below zero, unless the setting says it may be
  const below = (a: number | null | 'invalid') => typeof a === 'number' && a < 0 && !rules.negativeAmounts;
  if (d.ref.trim() === '') out.push({ field: 'ref', key: 'required' });
  else if (d.ref.trim().length > 60) out.push({ field: 'ref', key: 'too_long' });
  if (d.status === '') out.push({ field: 'status', key: 'required' });
  if (!isDay(d.created)) out.push({ field: 'created', key: 'required' });
  if (d.paid !== '' && !isDay(d.paid)) out.push({ field: 'paid', key: 'invalid' });
  if (hasRevenue(d.kind) || d.kind === 'billing') {
    if (amountOf(d.total) === 'invalid') out.push({ field: 'total', key: 'invalid' });
    else if (below(amountOf(d.total))) out.push({ field: 'total', key: 'negative' });
    // V821: a total typed over lines that add up to something else is refused; left empty, it is the lines' sum
    else if (!mayDiffer && draftSums(d, lists).totalDiffers) out.push({ field: 'total', key: 'notLines' });
  }
  // A7: a commission names itself and carries its proof — both, or neither
  if (commissionOf(d) && d.commissionProof.trim() === '') out.push({ field: 'commissionProof', key: 'required' });
  else if (d.commissionProof.trim().length > 500) out.push({ field: 'commissionProof', key: 'too_long' });
  d.lines.forEach((l, i) => {
    if (l.name.trim() === '') out.push({ field: `line.${i}.name`, key: 'required' });
    if (lineTotal(l) === null) out.push({ field: `line.${i}.price`, key: 'invalid' });
    else if (below(amountOf(l.price)) || below(amountOf(l.qty)))
      out.push({ field: `line.${i}.price`, key: 'negative' });
  });
  d.expenses.forEach((e, i) => {
    if (e.type.trim() === '') out.push({ field: `expense.${i}.type`, key: 'required' });
    if (e.status === '') out.push({ field: `expense.${i}.status`, key: 'required' });
    const a = amountOf(e.amount);
    const approved = ['approved', 'issued'].includes(byKey(lists.expenseStatus, e.status)?.maps_to ?? '');
    if (a === 'invalid' || (approved && a === null))
      out.push({ field: `expense.${i}.amount`, key: a === null ? 'required' : 'invalid' });
    else if (below(a)) out.push({ field: `expense.${i}.amount`, key: 'negative' });
  });
  return out;
}

const clean = (o: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== '' && v !== null && v !== undefined));

/** The invoice's own fields, only those typed; the status goes by Payments' word, the channel is set after the save. */
export function invoiceFields(d: InvoiceDraft, lists: Lists): Record<string, unknown> {
  const total = amountOf(d.total);
  return clean({
    ref: d.ref.trim(),
    kind: d.kind,
    status: byKey(lists.status, d.status)?.word ?? byKey(lists.status, d.status)?.name_en ?? d.status,
    created_on: d.created,
    paid_on: d.paid,
    total_sar:
      hasRevenue(d.kind) || d.kind === 'billing' ? (typeof total === 'number' ? total : linesTotal(d.lines) || '') : '',
    client_id: d.clientId.trim(),
    customer_name: d.customerName.trim(),
    customer_email: d.customerEmail.trim(),
  });
}

export function lineFields(l: LineDraft, invoiceId: string, lists: Lists): Record<string, unknown> {
  const product = byKey(lists.product, l.product);
  return clean({
    invoice_id: invoiceId,
    name: l.name.trim(),
    qty: amountOf(l.qty),
    unit_price: amountOf(l.price),
    total_sar: lineTotal(l),
    product: product ? (product.word ?? product.name_en) : '',
    // a service picked by hand wins; otherwise the database fills it from the product (V483)
    service: l.service,
  });
}

export function expenseFields(e: ExpenseDraft, invoiceId: string, lists: Lists): Record<string, unknown> {
  const status = byKey(lists.expenseStatus, e.status);
  const a = amountOf(e.amount);
  return clean({
    invoice_id: invoiceId,
    expense_type: e.type.trim(),
    status: status ? (status.word ?? status.name_en) : e.status,
    amount_sar: typeof a === 'number' ? a : '',
    merchant: e.merchant.trim(),
    id_reference: e.reference.trim(),
  });
}

/** The service a product points to (V483), by its key; '' when the product names none. */
export function serviceOfProduct(productKey: string, lists: Lists): string {
  const p = byKey(lists.product, productKey);
  if (!p?.service_id) return '';
  return lists.service.find((s) => s.id === p.service_id)?.key ?? '';
}

/** The invoice the reader saved last, as the table holds it (api.finance_last_saved — F185, Landing 37). */
export type SavedInvoice = {
  invoiceId: string;
  /** The transaction (or invoice) number it was saved under. */
  ref: string;
  kind: string;
  /** The status word as it was recorded. */
  status: string | null;
  /** What that word means for counting: only `paid` counts. */
  payState: string | null;
  created: string;
  /** Empty until a paid day is recorded — shown as a dash, never as today. */
  paid: string | null;
  /** Empty when the invoice carries no total — a dash, never 0. */
  total: number | null;
};

/** The database's answer as the form shows it; nothing saved yet (or an answer with no number) is null. */
export function savedInvoiceOf(answer: unknown): SavedInvoice | null {
  if (!answer || typeof answer !== 'object') return null;
  const a = answer as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === 'string' && v !== '' ? v : null);
  const ref = str(a.ref);
  const created = str(a.created_on);
  if (!ref || !created) return null;
  return {
    invoiceId: str(a.invoice_id) ?? '',
    ref,
    kind: str(a.kind) ?? '',
    status: str(a.status),
    payState: str(a.pay_state),
    created,
    paid: str(a.paid_on),
    total: typeof a.total_sar === 'number' && Number.isFinite(a.total_sar) ? a.total_sar : null,
  };
}

/** True when the saved invoice is in the figures already: only a fully paid status counts. */
export const savedCounts = (s: Pick<SavedInvoice, 'payState'>): boolean => s.payState === 'paid';

/**
 * Whether a typed number is already an invoice recorded here (the form refuses the same number twice). Since Landing 37
 * the search also lists imported rows; one of those with the same number is the same document from the other door and
 * refuses nothing — the two stores count it once (UNI-03).
 */
export function numberIsUsed(hits: { ref: string; source?: string | null }[], typed: string): boolean {
  const want = typed.trim().toLowerCase();
  return hits.some((h) => h.source !== 'import' && h.ref.trim().toLowerCase() === want);
}

// ---------------------------------------------------------------- Landing 63: what is typed adds up to (A2)

/**
 * What the form holds, added up — plain sums of the rows typed, never a figure: what counts as Revenue, Cost and
 * Profit is the database's to say once the invoice is saved (the panel beside the form reads its money row). The
 * total is the one typed, else the lines' sum; the approved (and issued) expenses are added apart from the ones still
 * waiting. An expense is cost — it is never added to the invoice's total. `totalDiffers` is a typed total that is not
 * the lines' sum: said on the form as it is typed, and refused when it is saved (V821).
 */
export type DraftSums = {
  total: number | null;
  lines: number;
  hasLines: boolean;
  totalDiffers: boolean;
  approved: number;
  waiting: number;
  waitingCount: number;
};
export function draftSums(d: InvoiceDraft, lists: Lists): DraftSums {
  const typed = amountOf(d.total);
  const lines = linesTotal(d.lines);
  const hasLines = d.lines.some((l) => lineTotal(l) !== null);
  const total = typeof typed === 'number' ? typed : hasLines ? lines : null;
  let approved = 0;
  let waiting = 0;
  let waitingCount = 0;
  for (const e of d.expenses) {
    const a = amountOf(e.amount);
    const maps = byKey(lists.expenseStatus, e.status)?.maps_to ?? '';
    if (['approved', 'issued'].includes(maps)) approved += typeof a === 'number' ? a : 0;
    else if (!['cancelled', 'rejected'].includes(maps)) {
      waiting += typeof a === 'number' ? a : 0;
      waitingCount += 1;
    }
  }
  return {
    total,
    lines,
    hasLines,
    totalDiffers: typeof typed === 'number' && hasLines && round2(typed) !== lines,
    approved: round2(approved),
    waiting: round2(waiting),
    waitingCount,
  };
}

// ---------------------------------------------------------------- Landing 63: one invoice read back (A2, A3, A4)

type CardLine = {
  id: string;
  version: number;
  name: string;
  qty: number | null;
  unit_price: number | null;
  total_sar: number | null;
  product_id: string | null;
  service_id: string | null;
};
type CardExpense = {
  id: string;
  version: number;
  expense_type: string;
  status: string;
  status_word: string | null;
  amount_sar: number | null;
  merchant: string | null;
  id_reference: string | null;
};
/** One invoice as the tables hold it (api.finance_invoice_card). */
export type InvoiceCard = {
  id: string;
  version: number;
  ref: string;
  kind: string;
  source: string;
  status: string | null;
  statusId: string | null;
  payState: string | null;
  created: string;
  paid: string | null;
  total: number | null;
  clientId: string | null;
  customerName: string | null;
  customerEmail: string | null;
  commissionType: string | null;
  commissionProof: string | null;
  /** The organisation it is recorded under; none is "No partner". */
  partner: PickedPartner | null;
  mayEdit: boolean;
  lines: CardLine[];
  expenses: CardExpense[];
  sums: {
    lines: number | null;
    expenseCount: number;
    approved: number | null;
    waiting: number | null;
    waitingCount: number;
  };
};

const strOrNull = (v: unknown) => (typeof v === 'string' && v !== '' ? v : null);
const numOrNull = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const rowsOf = (v: unknown) => (Array.isArray(v) ? (v as Record<string, unknown>[]) : []);

/** The database's answer as the screens read it; anything that is not an invoice is null. */
export function invoiceCardOf(answer: unknown): InvoiceCard | null {
  if (!answer || typeof answer !== 'object') return null;
  const a = answer as Record<string, unknown>;
  const id = strOrNull(a.id);
  const ref = strOrNull(a.ref);
  const created = strOrNull(a.created_on);
  if (!id || !ref || !created) return null;
  const p = a.partner && typeof a.partner === 'object' ? (a.partner as Record<string, unknown>) : null;
  const sums = a.sums && typeof a.sums === 'object' ? (a.sums as Record<string, unknown>) : {};
  return {
    id,
    version: numOrNull(a.version) ?? 1,
    ref,
    kind: strOrNull(a.kind) ?? '',
    source: strOrNull(a.source) ?? '',
    status: strOrNull(a.status),
    statusId: strOrNull(a.status_id),
    payState: strOrNull(a.pay_state),
    created,
    paid: strOrNull(a.paid_on),
    total: numOrNull(a.total_sar),
    clientId: strOrNull(a.client_id),
    customerName: strOrNull(a.customer_name),
    customerEmail: strOrNull(a.customer_email),
    commissionType: strOrNull(a.commission_type),
    commissionProof: strOrNull(a.commission_proof),
    partner:
      p && strOrNull(p.id)
        ? {
            id: strOrNull(p.id) ?? '',
            number: strOrNull(p.number) ?? '',
            trade_name_en: strOrNull(p.trade_name_en) ?? '',
            trade_name_ar: strOrNull(p.trade_name_ar),
          }
        : null,
    mayEdit: a.may_edit === true,
    lines: rowsOf(a.lines).map((l) => ({
      id: strOrNull(l.id) ?? '',
      version: numOrNull(l.version) ?? 1,
      name: strOrNull(l.name) ?? '',
      qty: numOrNull(l.qty),
      unit_price: numOrNull(l.unit_price),
      total_sar: numOrNull(l.total_sar),
      product_id: strOrNull(l.product_id),
      service_id: strOrNull(l.service_id),
    })),
    expenses: rowsOf(a.expenses).map((e) => ({
      id: strOrNull(e.id) ?? '',
      version: numOrNull(e.version) ?? 1,
      expense_type: strOrNull(e.expense_type) ?? '',
      status: strOrNull(e.status) ?? '',
      status_word: strOrNull(e.status_word),
      amount_sar: numOrNull(e.amount_sar),
      merchant: strOrNull(e.merchant),
      id_reference: strOrNull(e.id_reference),
    })),
    sums: {
      lines: numOrNull(sums.lines_sar),
      expenseCount: numOrNull(sums.expense_count) ?? 0,
      approved: numOrNull(sums.approved_sar),
      waiting: numOrNull(sums.waiting_sar),
      waitingCount: numOrNull(sums.waiting_count) ?? 0,
    },
  };
}

const fold = (v: string | null | undefined) => (v ?? '').trim().toLowerCase();
const text = (n: number | null) => (n === null ? '' : String(n));

/**
 * The form filled from a saved invoice (the edit screen, A4). A status, product or service goes by the list entry the
 * row points to; a word the lists no longer hold leaves its box empty, to be picked again — never a guessed entry.
 */
export function draftOfCard(c: InvoiceCard, lists: Lists): InvoiceDraft {
  const keyOfId = (list: ListEntry[], id: string | null) => (id ? (list.find((e) => e.id === id)?.key ?? '') : '');
  const expenseStatus = (e: CardExpense) =>
    lists.expenseStatus.find((x) => fold(x.word ?? x.name_en) === fold(e.status_word))?.key ??
    lists.expenseStatus.find((x) => x.maps_to === e.status)?.key ??
    '';
  return {
    kind: (KINDS as string[]).includes(c.kind) ? (c.kind as InvoiceKind) : 'transaction',
    ref: c.ref,
    status: keyOfId(lists.status, c.statusId),
    created: c.created,
    paid: c.paid ?? '',
    total: text(c.total),
    clientId: c.clientId ?? '',
    customerName: c.customerName ?? '',
    customerEmail: c.customerEmail ?? '',
    partner: c.partner,
    commissionType: commissionTypeOf(c.commissionType) ?? '',
    commissionProof: c.commissionProof ?? '',
    lines: c.lines.map((l) => ({
      id: l.id,
      version: l.version,
      key: newKey(),
      product: keyOfId(lists.product, l.product_id),
      service: keyOfId(lists.service, l.service_id),
      name: l.name,
      qty: text(l.qty ?? 1),
      price: text(l.unit_price ?? l.total_sar),
    })),
    expenses: c.expenses.map((e) => ({
      id: e.id,
      version: e.version,
      key: newKey(),
      type: e.expense_type,
      amount: text(e.amount_sar),
      status: expenseStatus(e),
      merchant: e.merchant ?? '',
      reference: e.id_reference ?? '',
    })),
  };
}

/** The fields that differ between two sets: a value that was there and is now empty is sent as null (cleared). */
function changed(before: Record<string, unknown>, after: Record<string, unknown>, skip: string[]) {
  const out: Record<string, unknown> = {};
  for (const k of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (skip.includes(k)) continue;
    if (JSON.stringify(before[k] ?? null) !== JSON.stringify(after[k] ?? null)) out[k] = after[k] ?? null;
  }
  return out;
}

export type RowChange = { id: string; version: number; fields: Record<string, unknown> };
/** What an edit sends (A4): only what changed, each as its own logged request through the row door (V622). */
export type InvoiceChanges = {
  invoice: Record<string, unknown>;
  lines: { add: LineDraft[]; edit: RowChange[]; remove: string[] };
  expenses: { add: ExpenseDraft[]; edit: RowChange[]; remove: string[] };
  /** The commission was named or changed (its own door, with its proof). */
  commission: boolean;
  /** A partner was picked that is not the one the invoice is recorded under. */
  partner: boolean;
  any: boolean;
};

export function changesOf(before: InvoiceDraft, after: InvoiceDraft, lists: Lists): InvoiceChanges {
  // the number and the kind are the document's own and are never edited (the door refuses them)
  const invoice = changed(invoiceFields(before, lists), invoiceFields(after, lists), ['ref', 'kind']);
  const part = <T extends Held & { key: string }>(
    was: T[],
    now: T[],
    fields: (row: T) => Record<string, unknown>,
  ): { add: T[]; edit: RowChange[]; remove: string[] } => {
    const kept = new Set(now.map((r) => r.id).filter(Boolean));
    const edit: RowChange[] = [];
    for (const r of now) {
      const old = r.id ? was.find((w) => w.id === r.id) : undefined;
      if (!old || !r.id) continue;
      const diff = changed(fields(old), fields(r), ['invoice_id']);
      if (Object.keys(diff).length) edit.push({ id: r.id, version: r.version ?? 1, fields: diff });
    }
    return {
      add: now.filter((r) => !r.id),
      edit,
      remove: was.map((w) => w.id).filter((id): id is string => !!id && !kept.has(id)),
    };
  };
  const lines = part(before.lines, after.lines, (l) => lineFields(l, '', lists));
  const expenses = part(before.expenses, after.expenses, (e) => expenseFields(e, '', lists));
  const commission =
    commissionOf(after) !== null &&
    (commissionOf(after) !== commissionOf(before) || after.commissionProof.trim() !== before.commissionProof.trim());
  const partner = !!after.partner && after.partner.id !== before.partner?.id;
  const count = (p: { add: unknown[]; edit: unknown[]; remove: unknown[] }) =>
    p.add.length + p.edit.length + p.remove.length;
  return {
    invoice,
    lines,
    expenses,
    commission,
    partner,
    any: Object.keys(invoice).length > 0 || count(lines) + count(expenses) > 0 || commission || partner,
  };
}
