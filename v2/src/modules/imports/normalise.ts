// Turning file rows into records, one signature at a time. Plain rules:
//
// - A customer's email and phone are never copied into a record. The email is read only to ask
//   whose a row is, apart from the records (`emails`, V598), and it is never stored. The customer's name, client
//   number, branch and salesman are kept as the file writes them, and so is each item with its
//   product (V547). A VAT column is never read at all, and a settlement column is never read at
//   all — both are dropped at import, by construction, not by filtering later.
// - Invoice rows come one per line: rows sharing one Invoice Reference # are grouped into
//   one invoice before anything else, in any order (order never matters).
// - The record date is the creation date. When a file row has no creation date, the
//   payment date, then the generate date, is used and the row says so plainly; a row with
//   no date at all is held.
// - "Waiting for Issuing" is not a payment verdict: it marks a provisional invoice (inside
//   Direct, not a tax invoice yet). Such a row is written and flagged provisional, never
//   counted as fully-paid revenue. An invoice that is issued and not paid yet is written too,
//   unpaid, so Owed shows it (V597). Every other not-fully-paid payment status is excluded
//   by rule and not written, unless the invoice is already stored: then its newer status is
//   written over it, and it stops counting (Landing 87, V541).
// - A wallet top-up only invoice is excluded by rule ("wallet top-up only, not a sale").
//   A wallet line inside a real sale (product "Direct Wallet", or a line named Wallet
//   Balance / رصيد المحفظة) is split off: revenue is the invoice amount less that part.
// - Expense rows join to a transaction, never straight to an invoice: the expense file's
//   Invoice# column IS the transaction number. Only Approved lines count as cost. A line
//   whose reference is a tax invoice number (DPIN… / TTIN…) is held: a cost is never
//   matched to a tax invoice (Landing 47, A3). Every Approved line travels with its amount,
//   approval time and expense type; the database tells one expense from another by those
//   and the transaction number, and counts a repeated line once (A4) — never this file.
// - Promo rows match an invoice by the 10-digit Invoice Number only. The file has no code
//   column, so the code id must be given at import time; without it the whole file stops.

import { headerKey, missingColumns, type SignatureKey } from './signatures';
import { parseDate, parseIssuedInvoice, parseMoney, parseStamp, readableTime, tenDigitRef } from './money';
import { fullyPaidVerdict, isApprovedExpense } from './paid';
import { whyText, type Why } from './reasons';

export type NormalisedRow = {
  kind: 'invoice' | 'transaction' | 'expense' | 'promo';
  /** Spreadsheet row numbers this record came from (header is row 1). */
  rowNos: number[];
  transaction_ref: string | null;
  invoice_ref: string | null;
  /** The tax number (DPIN or TTIN). Stored, never used as a key. */
  tax_no: string | null;
  /** Creation date (YYYY-MM-DD), or null when the file carries none yet. */
  record_date: string | null;
  /** Said on the review screen when the date fell back to the payment or generate date (a reason code, worded there). */
  date_note: Why | null;
  /** Invoice or transaction total, or null when not carried yet. */
  amount: number | null;
  /** Wallet portion split off a sale (0 when none). */
  wallet_topup: number;
  /** Approved expense sum (expense rows only, otherwise null). */
  cost: number | null;
  /** How many expense lines fed this cost (expense rows only). */
  expense_lines: number;
  /** The Approved lines themselves (expense rows only): what the database keys each expense by (Landing 47, A4). */
  lines: ExpenseLine[];
  /** How many of the lines the database found to be repeats of an expense already counted (set by the preview). */
  expense_repeats: number;
  status_text: string | null;
  /** When the source last changed that status (an ISO time in Riyadh), or null when the file does not say. */
  status_at: string | null;
  fully_paid: boolean;
  audit_required: boolean;
  /** Waiting for Issuing: inside Direct, not a tax invoice yet. */
  provisional: boolean;
  product: string | null;
  /** Discount-code id given at import time (promo rows only). */
  source_promo: string | null;
  promo_before: number | null;
  promo_discount: number | null;
  promo_after: number | null;
  /** Expense gate from the transaction list (ready / done / pending). */
  expense_gate: string | null;
  /** Direct link, only when the caller supplied a pattern with {ref} in it. Never guessed. */
  direct_url: string | null;
  /** The Direct reference itself, always kept so a link can be built later. */
  direct_ref: string | null;
  /** Who and where, as the invoice file writes them (V547). */
  customer: string | null;
  client_id: string | null;
  /** Every client number the file's rows give this invoice, each once: more than one may be two organisations (V548). */
  client_ids: string[];
  branch: string | null;
  salesman: string | null;
  /** The file marks it as a billing invoice: a tax invoice number and no sale branch (V549). Null when the file has no such
   * columns, so nothing is said either way. */
  billing: boolean | null;
  /** The invoice's own lines (invoice rows only). */
  items: InvoiceItem[];
};

/** One line of an invoice as the file writes it: its product is what places it under a service. */
export type InvoiceItem = {
  product: string;
  name: string;
  qty: number | null;
  unit_price: number | null;
  discount: number | null;
  total: number;
};

/** One Approved expense line: its amount, its approval time as the file wrote it, and its expense type, which tell it from
 * another; and the rest of what the file says of it (V547). */
export type ExpenseLine = {
  amount: number;
  approved_at: string;
  expense_type: string;
  supplier?: string;
  id_reference?: string;
  submitter?: string;
  approver?: string;
  created_at?: string;
  submitted_at?: string;
};

/** A reference that is a tax invoice number — DPIN (Direct payment) or TTIN (Techtic) — never a transaction number. */
export const isTaxInvoiceRef = (ref: string): boolean => /^(DPIN|TTIN)/i.test(ref.trim());

/** A row that is not written: its row number, its reason in English (what the database stores) and as a code (`why`,
 * worded on the review screen in the person's language). A held row read back from storage has no `why`. */
export type HeldRow = {
  row_no: number;
  reason: string;
  why?: Why;
  /** An invoice that does not count (cancelled, part paid…): held when it is new, but when it is already stored its
   * newer status is written, so an invoice cancelled after it was paid stops counting (V541). */
  row?: NormalisedRow;
  /** A billing invoice held because its number is stored elsewhere: the database remembers it for Checks (V810). */
  billing_number?: string;
};

export type NormaliseResult = {
  records: NormalisedRow[];
  /** Rows that were not written, each with a plain reason and its row number. */
  held: HeldRow[];
  /** The customer's email by the row it is on (invoice files): asked with whose the row is, never part of a record. */
  emails?: Map<number, string>;
  /** A whole-file stop (e.g. promo file with no code given). Null when the file ran. */
  fileProblem: string | null;
  /** The same stop as a reason code, for the review screen. */
  fileWhy: Why | null;
};

const hold = (row_no: number, why: Why): HeldRow => ({ row_no, reason: whyText(why), why });

export type NormaliseOptions = {
  /** Discount-code id for a promo file. Required there, ignored elsewhere. */
  sourcePromo?: string | null;
  /** Direct link pattern with {ref} in it, e.g. "https://…/invoices/{ref}". */
  directUrlTemplate?: string | null;
};

function directUrl(template: string | null | undefined, ref: string | null): string | null {
  if (!template || !ref || !template.includes('{ref}')) return null;
  return template.replace('{ref}', ref);
}

type RowReader = {
  get: (row: string[], ...names: string[]) => string;
  index: Map<string, number>;
};

function makeReader(header: string[]): RowReader {
  const index = new Map<string, number>();
  header.forEach((h, i) => {
    const key = headerKey(h);
    if (!index.has(key)) index.set(key, i);
  });
  return {
    index,
    get(row, ...names) {
      for (const name of names) {
        const at = index.get(headerKey(name));
        if (at !== undefined) return String(row[at] ?? '').trim();
      }
      return '';
    },
  };
}

function blankRow(row: string[]): boolean {
  return row.every((c) => String(c ?? '').trim() === '');
}

function baseRow(kind: NormalisedRow['kind'], rowNos: number[]): NormalisedRow {
  return {
    kind,
    rowNos,
    transaction_ref: null,
    invoice_ref: null,
    tax_no: null,
    record_date: null,
    date_note: null,
    amount: null,
    wallet_topup: 0,
    cost: null,
    expense_lines: 0,
    lines: [],
    expense_repeats: 0,
    status_text: null,
    status_at: null,
    fully_paid: false,
    audit_required: false,
    provisional: false,
    product: null,
    source_promo: null,
    promo_before: null,
    promo_discount: null,
    promo_after: null,
    expense_gate: null,
    direct_url: null,
    direct_ref: null,
    customer: null,
    client_id: null,
    client_ids: [],
    branch: null,
    salesman: null,
    billing: null,
    items: [],
  };
}

function isWalletLine(product: string, name: string): boolean {
  return product === 'Direct Wallet' || /Wallet Balance|رصيد المحفظة/i.test(name);
}

/** An amount that is written and is not a number: which row, and what it says (V837). */
const unreadable = (code: 'item_total' | 'invoice_total' | 'invoice_date', rowNo: number, written: string) => ({
  rowNo,
  why: { code, values: { written: written.slice(0, 40) } } satisfies Why,
});

/** An invoice a file carries twice, whole, brings each of its lines twice: they are its lines once (V547). */
function onceOnly(items: InvoiceItem[], copies: number): InvoiceItem[] {
  if (copies < 2) return items;
  const seen = new Map<string, number>();
  for (const i of items) seen.set(JSON.stringify(i), (seen.get(JSON.stringify(i)) ?? 0) + 1);
  if ([...seen.values()].some((n) => n % copies !== 0)) return items;
  const left = new Map([...seen].map(([key, n]) => [key, n / copies]));
  return items.filter((i) => {
    const key = JSON.stringify(i);
    const n = left.get(key) ?? 0;
    left.set(key, n - 1);
    return n > 0;
  });
}

function normaliseInvoices(header: string[], rows: string[][], options: NormaliseOptions): NormaliseResult {
  const read = makeReader(header);
  const held: HeldRow[] = [];
  const emails = new Map<number, string>();
  type Group = {
    ref: string;
    rowNos: number[];
    type: string | null;
    taxNo: string | null;
    created: string | null;
    /** What to say of the creation date: which column it is from, or that two columns differ (V851). */
    dateNote: Why | null;
    generated: string | null;
    paid: string | null;
    status: string | null;
    statusAt: string | null;
    total: number | null;
    items: InvoiceItem[];
    customer: string | null;
    clientId: string | null;
    clientIds: string[];
    branch: string | null;
    salesman: string | null;
    receiptFullyApplied: boolean;
    /** How many times the file carries the invoice's own row. */
    copies: number;
    /** An amount of the invoice that is written and cannot be read: it is never taken as 0 (V837). */
    unread: { rowNo: number; why: Why } | null;
    /** An item with no amount at all: the items cannot stand for a missing invoice total. */
    blankItem: boolean;
  };
  const groups = new Map<string, Group>();
  const order: string[] = [];
  const groupFor = (ref: string, rowNo: number, client: string): Group => {
    let group = groups.get(ref);
    if (!group) {
      group = {
        ref,
        rowNos: [],
        type: null,
        taxNo: null,
        created: null,
        dateNote: null,
        generated: null,
        paid: null,
        status: null,
        statusAt: null,
        total: null,
        items: [],
        customer: null,
        clientId: null,
        clientIds: [],
        branch: null,
        salesman: null,
        receiptFullyApplied: false,
        copies: 0,
        unread: null,
        blankItem: false,
      };
      groups.set(ref, group);
      order.push(ref);
    }
    group.rowNos.push(rowNo);
    if (client && !group.clientIds.includes(client)) group.clientIds.push(client);
    return group;
  };

  rows.forEach((row, i) => {
    const rowNo = i + 2;
    if (blankRow(row)) return;
    const type = read.get(row, 'Type').toLowerCase();
    const ref = read.get(row, 'Invoice Reference #');
    const client = read.get(row, 'Client ID #');
    // the line above an invoice's items carries nothing of its own
    if (type === 'group') return;
    if (!ref) {
      held.push(hold(rowNo, { code: 'no_invoice_ref' }));
      return;
    }
    if (type === 'invoice' || type === 'credit_note') {
      const group = groupFor(ref, rowNo, client);
      const email = read.get(row, 'Customer Email', 'Email');
      if (email && !emails.has(group.rowNos[0]!)) emails.set(group.rowNos[0]!, email);
      group.copies += 1;
      const statusAt = parseStamp(read.get(row, 'Last Status At'));
      // A repeated copy of one invoice keeps the newer status, whichever comes last.
      if (group.type === null || (statusAt !== null && (group.statusAt === null || statusAt > group.statusAt))) {
        group.type = type;
        group.taxNo = read.get(row, 'Invoice Number') || null;
        // newer files call the creation date "Proforma Date"; in a file with both, the older name counts (V851)
        const createdOn = read.get(row, 'Invoice Create Date');
        const proforma = read.get(row, 'Proforma Date');
        const [first, second] = [parseDate(createdOn), parseDate(proforma)];
        group.created = createdOn ? first : second;
        group.dateNote =
          read.index.has(headerKey('Invoice Create Date')) && !createdOn && second
            ? { code: 'date_from_proforma' }
            : first && second && first !== second
              ? { code: 'dates_differ' }
              : null;
        group.generated = parseDate(read.get(row, 'Invoice Generate Date'));
        group.paid = parseDate(read.get(row, 'Last Payment Date'));
        group.status = read.get(row, 'Invoice Status') || null;
        group.statusAt = statusAt;
        const written = read.get(row, 'Invoice Total');
        group.total = parseMoney(written);
        if (group.unread && ['invoice_total', 'invoice_date'].includes(group.unread.why.code)) group.unread = null;
        if (group.created === null && (createdOn || proforma))
          group.unread ??= unreadable('invoice_date', rowNo, createdOn || proforma);
        if (group.total === null && written) group.unread ??= unreadable('invoice_total', rowNo, written);
        group.customer = read.get(row, 'Customer Name') || group.customer;
        group.clientId = client || group.clientId;
        group.branch = read.get(row, 'Sale Branch') || group.branch;
        group.salesman = read.get(row, 'Salesman') || group.salesman;
      }
    } else if (type === 'item') {
      const group = groupFor(ref, rowNo, client);
      const written = read.get(row, 'Item Total');
      const total = parseMoney(written);
      if (total === null && written) group.unread ??= unreadable('item_total', rowNo, written);
      if (total === null) group.blankItem = true;
      // a top-up is taken off the revenue: with no amount, how much of the invoice is a sale is not known
      if (!written && isWalletLine(read.get(row, 'Product'), read.get(row, 'Name')))
        group.unread ??= { rowNo, why: { code: 'wallet_blank' } };
      group.items.push({
        product: read.get(row, 'Product'),
        name: read.get(row, 'Name'),
        qty: parseMoney(read.get(row, 'Qty', 'Quantity', 'Item Quantity')),
        unit_price: parseMoney(read.get(row, 'Unit Price', 'Item Unit Price', 'Item Price')),
        discount: parseMoney(read.get(row, 'Item Discount')),
        total: total ?? 0,
      });
    } else if (type === 'payment_receipt') {
      const group = groupFor(ref, rowNo, client);
      if (/fully applied/i.test(row.join(' '))) group.receiptFullyApplied = true;
    } else {
      held.push(hold(rowNo, { code: 'row_type', values: { type: read.get(row, 'Type') } }));
    }
  });

  const marks = read.index.has(headerKey('Invoice Number')) && read.index.has(headerKey('Sale Branch'));
  const records: NormalisedRow[] = [];
  for (const ref of order) {
    const group = groups.get(ref) as Group;
    group.items = onceOnly(group.items, group.copies);
    if (group.type === 'credit_note') {
      held.push(hold(group.rowNos[0] ?? 2, { code: 'credit_note' }));
      continue;
    }
    const itemTotal = group.items.reduce((sum, item) => sum + item.total, 0);
    const total =
      group.total ?? (group.items.length > 0 && !group.blankItem ? Math.round(itemTotal * 100) / 100 : null);
    let wallet = 0;
    let serviceItems = 0;
    for (const item of group.items) {
      if (isWalletLine(item.product, item.name)) wallet += item.total;
      else serviceItems += 1;
    }
    wallet = Math.round(wallet * 100) / 100;
    const statusText = group.status;
    const record = baseRow('invoice', group.rowNos);
    record.invoice_ref = ref;
    record.tax_no = group.taxNo;
    record.amount = total;
    record.wallet_topup = wallet;
    record.status_text = statusText;
    record.status_at = group.statusAt;
    record.customer = group.customer;
    record.client_id = group.clientId;
    record.client_ids = group.clientIds;
    record.branch = group.branch;
    record.salesman = group.salesman;
    record.billing = marks ? group.taxNo !== null && group.branch === null : null;
    record.items = group.items;
    record.direct_ref = ref;
    record.direct_url = directUrl(options.directUrlTemplate, ref);
    if (group.created) {
      record.record_date = group.created;
      record.date_note = group.dateNote;
    } else if (group.paid) {
      record.record_date = group.paid;
      record.date_note = { code: 'date_from_payment' };
    } else if (group.generated) {
      record.record_date = group.generated;
      record.date_note = { code: 'date_from_generate' };
    }
    const waiting = (statusText ?? '').trim().toLowerCase() === 'waiting for issuing';
    const verdict = fullyPaidVerdict(statusText, null);
    // An invoice whose status does not count travels with its hold, whatever else the row lacks: if it is already
    // stored, the preview writes the status over it (V541).
    const holdRow = (why: Why, rowNo = group.rowNos[0] ?? 2) =>
      held.push({
        ...hold(rowNo, why),
        ...(verdict.outcome === 'ignored' && !waiting ? { row: record } : {}),
      });
    if (group.unread) {
      record.amount = null;
      record.wallet_topup = 0;
      record.items = [];
      holdRow(group.unread.why, group.unread.rowNo);
      continue;
    }
    if (total === null) {
      holdRow({ code: 'no_amount' });
      continue;
    }
    if (wallet > 0 && (serviceItems === 0 || wallet >= total - 0.01)) {
      holdRow({ code: 'wallet_only' });
      continue;
    }
    if (record.record_date === null) {
      holdRow({ code: 'no_date' });
      continue;
    }
    if (waiting) {
      // Provisional: inside Direct, not a tax invoice yet. Written and flagged, never
      // counted as fully-paid revenue.
      record.provisional = true;
      records.push(record);
      continue;
    }
    if (verdict.outcome === 'counts' || (verdict.outcome === 'unknown' && group.receiptFullyApplied)) {
      record.fully_paid = true;
      record.audit_required = verdict.auditRequired;
      records.push(record);
    } else if (verdict.owed) {
      records.push(record);
    } else if (verdict.outcome === 'ignored') {
      holdRow({ code: 'not_paid', values: { status: statusText ?? '' } });
    } else {
      holdRow(verdict.why);
    }
  }
  return { records, held, emails, fileProblem: null, fileWhy: null };
}

function normaliseExpenses(header: string[], rows: string[][]): NormaliseResult {
  const read = makeReader(header);
  const held: HeldRow[] = [];
  type Group = { rowNos: number[]; sum: number; lines: number; date: string | null; items: ExpenseLine[] };
  const groups = new Map<string, Group>();
  const order: string[] = [];
  rows.forEach((row, i) => {
    const rowNo = i + 2;
    if (blankRow(row)) return;
    const ref = read.get(row, 'Invoice#');
    if (!ref) {
      held.push(hold(rowNo, { code: 'expense_no_ref' }));
      return;
    }
    // A3: a cost is keyed to a transaction number, never to a tax invoice number
    if (isTaxInvoiceRef(ref)) {
      held.push(hold(rowNo, { code: 'expense_tax_ref', values: { ref } }));
      return;
    }
    const amount = parseMoney(read.get(row, 'Amount (SAR)'));
    if (amount === null) {
      held.push(hold(rowNo, { code: 'expense_amount' }));
      return;
    }
    if (!isApprovedExpense(read.get(row, 'Status'))) {
      held.push(hold(rowNo, { code: 'expense_not_approved', values: { status: read.get(row, 'Status') } }));
      return;
    }
    let group = groups.get(ref);
    if (!group) {
      group = { rowNos: [], sum: 0, lines: 0, date: null, items: [] };
      groups.set(ref, group);
      order.push(ref);
    }
    group.rowNos.push(rowNo);
    group.sum = Math.round((group.sum + amount) * 100) / 100;
    group.lines += 1;
    group.items.push({
      amount,
      approved_at: readableTime(read.get(row, 'Approval/Rejection Date')),
      expense_type: read.get(row, 'Expense Type'),
      supplier: read.get(row, 'Merchant'),
      id_reference: read.get(row, 'ID Reference'),
      submitter: read.get(row, 'Submitter'),
      approver: read.get(row, 'Approver/Rejector'),
      created_at: readableTime(read.get(row, 'Created At')),
      submitted_at: readableTime(read.get(row, 'Submission Date')),
    });
    if (group.date === null) group.date = parseDate(read.get(row, 'Created At'));
  });
  const records = order.map((ref) => {
    const group = groups.get(ref) as Group;
    const record = baseRow('expense', group.rowNos);
    record.transaction_ref = ref;
    record.cost = group.sum;
    record.expense_lines = group.lines;
    record.lines = group.items;
    record.record_date = group.date;
    record.direct_ref = ref;
    return record;
  });
  return { records, held, fileProblem: null, fileWhy: null };
}

function normaliseTransactionList(header: string[], rows: string[][], options: NormaliseOptions): NormaliseResult {
  const read = makeReader(header);
  const held: HeldRow[] = [];
  const records: NormalisedRow[] = [];
  rows.forEach((row, i) => {
    const rowNo = i + 2;
    if (blankRow(row)) return;
    const ref = read.get(row, 'RECEIPT REF.');
    if (!ref) {
      held.push(hold(rowNo, { code: 'no_transaction_ref' }));
      return;
    }
    const written = read.get(row, 'AMOUNT (SAR)');
    const amount = parseMoney(written);
    // an empty amount stays empty; one that is written and is not a number is a problem of its row (V842)
    if (amount === null && written) {
      held.push(hold(rowNo, { code: 'transaction_amount', values: { written: written.slice(0, 40) } }));
      return;
    }
    const issuing = read.get(row, 'INVOICE ISSUING');
    const invoiceRef = parseIssuedInvoice(issuing);
    const gateRaw = read.get(row, 'EXPENSE STATUS');
    // Blank expense status together with an issued invoice means the expenses are done,
    // not unknown (verified on the old app's capture).
    const gate =
      gateRaw.toLowerCase() === 'ready' ? 'ready' : gateRaw === '' && invoiceRef !== null ? 'done' : 'pending';
    const record = baseRow('transaction', [rowNo]);
    record.transaction_ref = ref;
    record.invoice_ref = invoiceRef;
    record.amount = amount;
    record.record_date = parseDate(read.get(row, 'CREATED AT'));
    record.product = read.get(row, 'PRODUCT') || null;
    record.expense_gate = gate;
    record.direct_ref = ref;
    record.direct_url = directUrl(options.directUrlTemplate, ref);
    records.push(record);
  });
  return { records, held, fileProblem: null, fileWhy: null };
}

/** A whole-file stop: nothing is read, nothing is held, and the reason says why. */
const stop = (why: Why): NormaliseResult => ({ records: [], held: [], fileProblem: whyText(why), fileWhy: why });

function normalisePromo(header: string[], rows: string[][], options: NormaliseOptions): NormaliseResult {
  const read = makeReader(header);
  const held: HeldRow[] = [];
  if (!options.sourcePromo) return stop({ code: 'file_no_code' });
  const records: NormalisedRow[] = [];
  rows.forEach((row, i) => {
    const rowNo = i + 2;
    if (blankRow(row)) return;
    const invoiceRef = tenDigitRef(read.get(row, 'Invoice Number'));
    if (invoiceRef === null) {
      held.push(hold(rowNo, { code: 'promo_ref' }));
      return;
    }
    const before = parseMoney(read.get(row, 'Before Discount'));
    const discount = parseMoney(read.get(row, 'Discount'));
    const after = parseMoney(read.get(row, 'After Discount'));
    if (before === null || discount === null || after === null) {
      held.push(hold(rowNo, { code: 'promo_amounts' }));
      return;
    }
    const verdict = fullyPaidVerdict(read.get(row, 'Payment Status'), null);
    if (verdict.outcome !== 'counts') {
      held.push(
        hold(
          rowNo,
          verdict.outcome === 'ignored'
            ? { code: 'promo_not_paid', values: { status: read.get(row, 'Payment Status') } }
            : verdict.why,
        ),
      );
      return;
    }
    const record = baseRow('promo', [rowNo]);
    record.invoice_ref = invoiceRef;
    record.source_promo = options.sourcePromo ?? null;
    record.promo_before = before;
    record.promo_discount = discount;
    record.promo_after = after;
    record.product = read.get(row, 'Product') || null;
    record.status_text = read.get(row, 'Payment Status') || null;
    record.fully_paid = true;
    record.audit_required = verdict.auditRequired;
    record.direct_ref = invoiceRef;
    record.direct_url = directUrl(options.directUrlTemplate, invoiceRef);
    records.push(record);
  });
  return { records, held, fileProblem: null, fileWhy: null };
}

/**
 * Normalise one parsed file (header row + data rows, header is row 1). Customer emails,
 * phones, VAT and settlement are never copied into a record: no field for them exists on
 * the record, so they cannot leak through.
 */
export function normaliseFile(
  signatureKey: SignatureKey,
  header: string[],
  rows: string[][],
  options: NormaliseOptions = {},
): NormaliseResult {
  const missing = missingColumns(signatureKey, header);
  if (missing.length > 0) return stop({ code: 'file_columns', values: { columns: missing.join(', ') } });
  switch (signatureKey) {
    case 'invoice_export':
      return normaliseInvoices(header, rows, options);
    case 'transaction_expense_export':
      return normaliseExpenses(header, rows);
    case 'corporate_transaction_list':
      return normaliseTransactionList(header, rows, options);
    case 'promo_code_invoice_export':
      return normalisePromo(header, rows, options);
    default:
      return stop({ code: 'file_shape' });
  }
}
