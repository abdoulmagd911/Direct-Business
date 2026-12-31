// @vitest-environment jsdom
/**
 * Landing 63 — Finance entry integrity (the fix plan of 2 Dec 2026, A1–A4), on the screen's side.
 *   A1  an amount below zero is refused in its own box before anything is sent; the setting opens it.
 *   A2  what is typed is added up beside the form the way it will count: an expense is cost, never part of the
 *       total; a typed total that is not the lines' sum is said; the saved record shows the expenses kept with it.
 *   A3  the partner is picked: the form says where the invoice will be kept, and with none picked says so too; the
 *       saved record names the partner the invoice is under, or "No partner".
 *   A4  a saved invoice opens in the same form: an edit sends only what changed, a cleared value as empty; the form
 *       offers Remove and no "Save + new"; the number and the kind are not changed.
 *   V821 a total typed over lines that add up to something else is refused when it is saved; a saved invoice whose
 *       total and lines the edit leaves alone, or one that came from a file, never is.
 * Every value is made up. Sabotage: tests/sabotage/landing-63.mjs.
 */
import { NextIntlClientProvider } from 'next-intl';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import {
  blankExpense,
  blankInvoice,
  blankLine,
  changesOf,
  draftOfCard,
  draftSums,
  entryRulesOf,
  invoiceCardOf,
  problemsOf,
  STRICT_RULES,
  totalMayDiffer,
  type InvoiceDraft,
  type Lists,
} from '../../../src/modules/finance/invoice-form';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
(globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const { rpcMock, pushMock } = vi.hoisted(() => ({ rpcMock: vi.fn(), pushMock: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: pushMock, refresh: () => {} }) }));
vi.mock('@/core/db/rpc', () => ({ rpc: rpcMock }));

const { NewInvoice } = await import('../../../src/modules/finance/screens/NewInvoice');

const lists: Lists = {
  status: [
    { id: 'st-paid', key: 'fully_paid', name_en: 'Fully Paid', word: 'Fully Paid', maps_to: 'paid' },
    { id: 'st-draft', key: 'draft', name_en: 'Draft', word: 'Draft', maps_to: 'draft' },
  ],
  expenseStatus: [
    { key: 'approved', name_en: 'Approved', word: 'Approved', maps_to: 'approved' },
    { key: 'pending', name_en: 'Pending', word: 'Pending', maps_to: 'pending' },
    { key: 'rejected', name_en: 'Rejected', word: 'Rejected', maps_to: 'rejected' },
  ],
  product: [{ id: 'pr-hotel', key: 'hotels', name_en: 'Made-up Hotels', word: 'Made-up Hotels' }],
  service: [],
};
const draft = (over: Partial<InvoiceDraft> = {}): InvoiceDraft => ({
  ...blankInvoice('2026-12-20'),
  ref: 'TEST-6301',
  status: 'fully_paid',
  ...over,
});
const line = (price: string, qty = '1') => ({ ...blankLine(), name: 'Made-up line', qty, price });
const expense = (amount: string, status = 'approved') => ({ ...blankExpense(), type: 'Hotel', amount, status });

/** One saved invoice as api.finance_invoice_card answers it. */
const CARD = {
  id: '11111111-1111-4111-8111-111111111111',
  version: 3,
  ref: 'TEST-6301',
  kind: 'transaction',
  source: 'manual',
  status: 'Fully Paid',
  status_id: 'st-paid',
  pay_state: 'paid',
  created_on: '2026-12-18',
  paid_on: '2026-12-19',
  total_sar: 500,
  client_id: '990631',
  customer_name: 'Made Up Entry A Org',
  customer_email: null,
  commission_type: null,
  commission_proof: null,
  partner: { id: 'p-a', number: 'P-0631', trade_name_en: 'Made Up Entry A Org', trade_name_ar: null },
  match: { state: 'matched', level: 'client_id' },
  may_edit: true,
  lines: [
    {
      id: 'l-1',
      version: 1,
      line_no: 1,
      name: 'Made-up hotel night',
      qty: 1,
      unit_price: 500,
      total_sar: 500,
      product_id: 'pr-hotel',
      service_id: null,
    },
  ],
  expenses: [
    {
      id: 'e-1',
      version: 2,
      expense_type: 'Hotel',
      status: 'approved',
      status_word: 'Approved',
      amount_sar: 200,
      merchant: 'Made Up Supplier',
      id_reference: null,
      source: 'manual',
    },
  ],
  sums: { lines_sar: 500, expense_count: 1, approved_sar: 200, waiting_sar: null, waiting_count: 0 },
};

describe('A1 — an amount is never below zero', () => {
  it('a price of −500 is refused in its own box, before anything is sent', () => {
    const found = problemsOf(draft({ lines: [line('-500')] }), lists);
    expect(found).toContainEqual({ field: 'line.0.price', key: 'negative' });
  });
  it('a total, a quantity and an expense below zero are refused too', () => {
    expect(problemsOf(draft({ total: '-1' }), lists)).toContainEqual({ field: 'total', key: 'negative' });
    expect(problemsOf(draft({ lines: [line('500', '-1')] }), lists)).toContainEqual({
      field: 'line.0.price',
      key: 'negative',
    });
    expect(problemsOf(draft({ expenses: [expense('-200')] }), lists)).toContainEqual({
      field: 'expense.0.amount',
      key: 'negative',
    });
  });
  it('zero is an amount: only below zero is refused', () => {
    expect(problemsOf(draft({ total: '0', lines: [line('0')], expenses: [expense('0')] }), lists)).toEqual([]);
  });
  it('the setting opens it, and nothing else does', () => {
    const d = draft({ total: '-500', lines: [line('-500')], expenses: [expense('-200')] });
    expect(problemsOf(d, lists, { negativeAmounts: true })).toEqual([]);
    expect(entryRulesOf({ negative_amounts: true })).toEqual({ negativeAmounts: true });
    expect(entryRulesOf({ negative_amounts: 'yes' }), 'anything but a plain yes is the strict rule').toEqual(
      STRICT_RULES,
    );
    expect(entryRulesOf(null), 'an answer that is not one is the strict rule').toEqual(STRICT_RULES);
  });
  it('both catalogs say it in words', () => {
    expect(en.finance.new.problem.negative).toBe('Cannot be below zero');
    expect(ar.finance.new.problem.negative.length).toBeGreaterThan(0);
    expect(en.errors.finance.amount_negative).not.toContain('{detail}');
  });
});

describe('A2 — what is typed adds up as it will count', () => {
  it('a line of 500 and an approved expense of 200: the total is 500 and the expense is 200 beside it — never 700', () => {
    const s = draftSums(draft({ lines: [line('500')], expenses: [expense('200')] }), lists);
    expect(s.total, 'the total is the lines, the expense is not added to it').toBe(500);
    expect(s.approved, 'the expense is added up apart').toBe(200);
    expect(s.totalDiffers).toBe(false);
  });
  it('an expense still waiting is shown apart and is in no cost; a rejected one is in nothing', () => {
    const s = draftSums(
      draft({ total: '500', expenses: [expense('200'), expense('50', 'pending'), expense('70', 'rejected')] }),
      lists,
    );
    expect(s.approved).toBe(200);
    expect(s.waiting).toBe(50);
    expect(s.waitingCount).toBe(1);
  });
  it('a typed total that is not the lines sum is said', () => {
    const s = draftSums(draft({ total: '500', lines: [line('500'), line('200')] }), lists);
    expect(s.total, 'the typed total is kept as typed').toBe(500);
    expect(s.lines).toBe(700);
    expect(s.totalDiffers).toBe(true);
  });
  it('and is refused when it is saved; left empty, or equal, it is not (V821)', () => {
    const seven = [line('500'), line('200')];
    expect(problemsOf(draft({ total: '500', lines: seven }), lists)).toEqual([{ field: 'total', key: 'notLines' }]);
    expect(problemsOf(draft({ kind: 'billing', total: '500', lines: seven }), lists)).toHaveLength(1);
    expect(problemsOf(draft({ total: '', lines: seven }), lists), 'empty is the lines sum').toEqual([]);
    expect(problemsOf(draft({ total: '700.00', lines: seven }), lists)).toEqual([]);
    expect(problemsOf(draft({ total: '500' }), lists), 'with no lines the total stands alone').toEqual([]);
    expect(problemsOf(draft({ kind: 'wallet_topup', total: '500', lines: seven }), lists), 'has no total').toEqual([]);
    const tenths = [line('0.1'), line('0.2')];
    expect(problemsOf(draft({ total: '0.30', lines: tenths }), lists), 'to the halala, no more').toEqual([]);
  });
  it('an edit that leaves the total and the lines alone is not refused for them; one that changes either is (V821)', () => {
    const old = draft({ total: '500', lines: [line('700')] });
    expect(totalMayDiffer(old, { ...old, customerName: 'Another name' }, 'manual')).toBe(true);
    expect(totalMayDiffer(old, { ...old, total: '600' }, 'manual')).toBe(false);
    expect(totalMayDiffer(old, { ...old, lines: [line('650')] }, 'manual')).toBe(false);
    expect(totalMayDiffer(old, { ...old, lines: [] }, 'manual')).toBe(false);
    expect(totalMayDiffer(old, { ...old, total: '600' }, 'import'), 'a file has its own total').toBe(true);
    expect(totalMayDiffer(null, old, null), 'a new invoice is always held to it').toBe(false);
  });
  it('nothing typed is no total, never 0', () => {
    expect(draftSums(draft(), lists).total).toBeNull();
  });
});

describe('A4 — an edit sends only what changed', () => {
  const card = invoiceCardOf(CARD)!;
  const before = draftOfCard(card, lists);
  it('the saved invoice fills the form as it is held', () => {
    expect(before.ref).toBe('TEST-6301');
    expect(before.status, 'the status by its list entry').toBe('fully_paid');
    expect(before.total).toBe('500');
    expect(before.partner?.id).toBe('p-a');
    expect(before.lines[0]).toMatchObject({ id: 'l-1', version: 1, product: 'hotels', price: '500', qty: '1' });
    expect(before.expenses[0]).toMatchObject({ id: 'e-1', version: 2, status: 'approved', amount: '200' });
  });
  it('nothing changed sends nothing', () => {
    expect(changesOf(before, before, lists).any).toBe(false);
  });
  it('a changed total and a cleared paid day: only those two, the cleared one as empty', () => {
    const ch = changesOf(before, { ...before, total: '650', paid: '' }, lists);
    expect(ch.invoice).toEqual({ total_sar: 650, paid_on: null });
    expect(ch.lines).toEqual({ add: [], edit: [], remove: [] });
  });
  it('the number and the kind are never sent', () => {
    const ch = changesOf(before, { ...before, ref: 'TEST-OTHER', kind: 'standalone' }, lists);
    expect(ch.invoice).toEqual({});
  });
  it('a line changed, an expense removed and a new expense added are three separate changes', () => {
    const added = expense('80', 'pending');
    const ch = changesOf(
      before,
      { ...before, lines: [{ ...before.lines[0]!, price: '550' }], expenses: [added] },
      lists,
    );
    expect(ch.lines.edit).toEqual([{ id: 'l-1', version: 1, fields: { unit_price: 550, total_sar: 550 } }]);
    expect(ch.expenses.remove).toEqual(['e-1']);
    expect(ch.expenses.add).toEqual([added]);
    expect(ch.any).toBe(true);
  });
  it('another partner picked is a change; the partner taken off the form is not (the clues decide)', () => {
    const other = { id: 'p-b', number: 'P-0632', trade_name_en: 'Made Up Entry B Org', trade_name_ar: null };
    expect(changesOf(before, { ...before, partner: other }, lists).partner).toBe(true);
    expect(changesOf(before, { ...before, partner: null }, lists).partner).toBe(false);
  });
  it('an answer that is not an invoice is none', () => {
    expect(invoiceCardOf(null)).toBeNull();
    expect(invoiceCardOf({ id: 'x' })).toBeNull();
  });
});

// ---------------------------------------------------------------- the screen
let root: Root | null = null;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
  rpcMock.mockReset();
  pushMock.mockReset();
});
const settle = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
const open = async (
  props: { editing?: unknown; rules?: { negativeAmounts: boolean } } = {},
  locale: 'en' | 'ar' = 'en',
) => {
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () => {
    root!.render(
      <NextIntlClientProvider locale={locale} messages={locale === 'ar' ? ar : en} timeZone="Asia/Riyadh">
        <NewInvoice today="2026-12-20" lists={lists} {...(props as object)} />
      </NextIntlClientProvider>,
    );
  });
  await settle();
};
const q = (sel: string) => document.querySelector<HTMLElement>(sel);
const type = async (el: HTMLInputElement, value: string) => {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  await act(async () => {
    set.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
};
const click = async (el: Element | null) => {
  await act(async () => {
    (el as HTMLElement).click();
  });
  await settle();
};

describe('the New invoice form (Landing 63)', () => {
  it('with no partner picked, the form says the invoice goes under "No partner"', async () => {
    rpcMock.mockResolvedValue(null);
    await open();
    const note = q('[data-new-invoice-partner-note]')!;
    expect(note.dataset.newInvoicePartnerNote).toBe('none');
    expect(note.textContent).toContain('No partner picked');
    expect(q('[data-partner-search]'), 'the partner is picked from the partners').not.toBeNull();
  });

  it('a price of −500 stops the save in its box: nothing is sent', async () => {
    rpcMock.mockResolvedValue(null);
    await open();
    await type(q('[data-new-ref]') as HTMLInputElement, 'TEST-6302');
    await click(q('[data-add-line]'));
    const row = q('[data-line-row]')!;
    const inputs = row.querySelectorAll('input');
    await type(inputs[0] as HTMLInputElement, 'Made-up line');
    await type(inputs[2] as HTMLInputElement, '-500');
    rpcMock.mockClear();
    await click(q('[data-save]'));
    expect(row.textContent, 'the box says why').toContain('Cannot be below zero');
    expect(
      rpcMock.mock.calls.filter(([fn]) => fn === 'finance_row_add'),
      'nothing was written',
    ).toEqual([]);
  });

  for (const [locale, words] of [
    ['en', 'Must equal the sum of the lines'],
    ['ar', 'يجب أن يساوي مجموع البنود'],
  ] as const)
    it(`a total of 500 over a line of 700 stops the save in the total's box, until the two agree (${locale}, V821)`, async () => {
      rpcMock.mockResolvedValue(null);
      await open({}, locale);
      await type(q('[data-new-ref]') as HTMLInputElement, 'TEST-6303');
      await click(q('[data-add-line]'));
      const inputs = q('[data-line-row]')!.querySelectorAll('input');
      await type(inputs[0] as HTMLInputElement, 'Made-up line');
      await type(inputs[2] as HTMLInputElement, '700');
      const total = [...document.querySelectorAll('input')].find(
        (i) => i.getAttribute('inputmode') === 'decimal' && !i.closest('[data-line-row]'),
      )!;
      await type(total, '500');
      expect(document.body.textContent, 'nothing is refused while it is typed').not.toContain(words);
      rpcMock.mockClear();
      await click(q('[data-save]'));
      expect(document.body.textContent, 'the box says why').toContain(words);
      expect(total.getAttribute('aria-invalid')).toBe('true');
      expect(
        rpcMock.mock.calls.filter(([fn]) => fn === 'finance_row_add'),
        'nothing was written',
      ).toEqual([]);
      await type(inputs[2] as HTMLInputElement, '500');
      expect(document.body.textContent, 'the line put right clears it').not.toContain(words);
    });

  it('the sums beside the form are plain sums of what is typed, and no figure is worked out before the save', async () => {
    rpcMock.mockResolvedValue(null);
    await open();
    await click(q('[data-add-line]'));
    const inputs = q('[data-line-row]')!.querySelectorAll('input');
    await type(inputs[2] as HTMLInputElement, '500');
    const sum = (k: string) => q(`[data-new-invoice-sums] [data-sum="${k}"] dd`)?.textContent;
    expect(sum('lines')).toBe('500.00');
    expect(sum('approved'), 'no expense typed is a dash, never 0').toBe('—');
    expect(sum('waiting')).toBe('—');
    const card = q('[data-new-invoice-sums]')!.parentElement!;
    expect(card.textContent).toContain('never added to the invoice total');
    expect(card.textContent, "Revenue, Cost and Profit are the database's to say, after the save").not.toMatch(
      /Revenue|Profit/,
    );
    expect(q('[data-last-saved]'), 'the figures panel is there only after a save').toBeNull();
  });

  it('the saved record names its partner, its customer and its expenses, and opens to be edited', async () => {
    rpcMock.mockImplementation(async (fn: string) =>
      fn === 'finance_last_saved'
        ? {
            invoice_id: CARD.id,
            ref: CARD.ref,
            kind: 'transaction',
            status: 'Fully Paid',
            pay_state: 'paid',
            created_on: CARD.created_on,
            paid_on: CARD.paid_on,
            total_sar: 500,
          }
        : fn === 'finance_invoice_card'
          ? CARD
          : null,
    );
    await open();
    const fact = (k: string) => q(`[data-saved-fact="${k}"] dd`)?.textContent ?? null;
    expect(fact('partner')).toBe('Made Up Entry A Org');
    expect(fact('customer')).toBe('Made Up Entry A Org');
    expect(fact('total'), 'the total stays the total').toBe('500.00');
    expect(fact('cost'), 'the expense saved with it is shown as its cost').toBe('200.00');
    expect(q('[data-last-saved-edit]')!.getAttribute('href')).toBe(`/finance/invoice/${CARD.id}`);
  });

  it('a saved invoice under no partner says "No partner"; one the reader may not change offers no Edit', async () => {
    rpcMock.mockImplementation(async (fn: string) =>
      fn === 'finance_last_saved'
        ? {
            invoice_id: CARD.id,
            ref: CARD.ref,
            kind: 'transaction',
            status: 'Draft',
            pay_state: 'draft',
            created_on: CARD.created_on,
            paid_on: null,
            total_sar: 500,
          }
        : fn === 'finance_invoice_card'
          ? { ...CARD, partner: null, may_edit: false }
          : null,
    );
    await open();
    expect(q('[data-saved-fact="partner"] dd')!.textContent).toBe('No partner');
    expect(q('[data-last-saved-edit]')).toBeNull();
  });
});

describe('the same form, opened on a saved invoice (A4)', () => {
  const editing = invoiceCardOf(CARD)!;
  it('it is titled with the invoice, offers Remove and no "Save + new", and keeps the number', async () => {
    rpcMock.mockImplementation(async (fn: string) => (fn === 'finance_partner_client_ids' ? [] : null));
    await open({ editing });
    expect(document.body.textContent).toContain('Edit invoice TEST-6301');
    expect(q('[data-remove-invoice]'), 'Remove is offered').not.toBeNull();
    expect(q('[data-save-new]'), 'there is no "Save + new" on an edit').toBeNull();
    expect((q('[data-new-ref]') as HTMLInputElement).readOnly, 'the number is not changed').toBe(true);
    expect(q('[data-last-saved-record]'), 'the last-saved record belongs to the new form').toBeNull();
    expect(q('[data-new-invoice-partner-note]')!.dataset.newInvoicePartnerNote).toBe('picked');
  });

  it('Save sends only the change, with the version it was read at', async () => {
    rpcMock.mockImplementation(async (fn: string) =>
      fn === 'finance_partner_client_ids' ? [] : fn === 'finance_row_edit' ? { request_id: 'r-1' } : null,
    );
    await open({ editing });
    const total = [...document.querySelectorAll('input')].find(
      (i) => i.value === '500' && i.getAttribute('inputmode') === 'decimal' && !i.closest('[data-line-row]'),
    )!;
    await type(total, '650');
    rpcMock.mockClear();
    // V821: the line still says 500, so 650 alone is refused; the line's price goes with it
    await click(q('[data-save]'));
    expect(rpcMock.mock.calls.filter(([fn]) => fn === 'finance_row_edit')).toEqual([]);
    await type(q('[data-line-row]')!.querySelectorAll('input')[2] as HTMLInputElement, '650');
    await click(q('[data-save]'));
    const edits = rpcMock.mock.calls.filter(([fn]) => fn === 'finance_row_edit');
    expect(edits).toHaveLength(2);
    expect(edits[1]![1]).toMatchObject({ p_table: 'invoice_line', p_fields: { unit_price: 650, total_sar: 650 } });
    expect(edits[0]![1]).toMatchObject({
      p_table: 'invoice',
      p_id: CARD.id,
      p_version: 3,
      p_fields: { total_sar: 650 },
    });
    expect(
      rpcMock.mock.calls.some(([fn]) => fn === 'finance_row_add'),
      'nothing is added',
    ).toBe(false);
    expect(pushMock).toHaveBeenCalledWith('/finance?tab=ledger');
  });

  it('Remove asks for the reason first and archives the invoice through the row door', async () => {
    rpcMock.mockImplementation(async (fn: string) =>
      fn === 'finance_partner_client_ids'
        ? []
        : fn === 'finance_rows_remove'
          ? { removed: 1, request_id: 'r-2' }
          : null,
    );
    await open({ editing });
    rpcMock.mockClear();
    await click(q('[data-remove-invoice]'));
    expect(document.body.textContent).toContain('Remove invoice TEST-6301?');
    expect(
      rpcMock.mock.calls.some(([fn]) => fn === 'finance_rows_remove'),
      'nothing is removed before the reason',
    ).toBe(false);
    const reason = q('[data-reason]') as HTMLTextAreaElement;
    const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
    await act(async () => {
      set.call(reason, 'made up: typed twice');
      reason.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await click(q('[data-reason-save]'));
    expect(rpcMock).toHaveBeenCalledWith('finance_rows_remove', {
      p_table: 'invoice',
      p_ids: [CARD.id],
      p_reason: 'made up: typed twice',
    });
  });

  it('opening a saved invoice changes nothing by itself: no Client ID is filled in, and Save sends nothing', async () => {
    // an invoice pinned to its partner carries no Client ID; the partner has exactly one — it is NOT filled in here
    const pinned = invoiceCardOf({ ...CARD, client_id: null, match: { state: 'matched', level: 'pin' } })!;
    rpcMock.mockImplementation(async (fn: string) =>
      fn === 'finance_partner_client_ids' ? [{ value: '990631', subkind: 'prepaid' }] : null,
    );
    await open({ editing: pinned });
    await settle();
    rpcMock.mockClear();
    await click(q('[data-save]'));
    expect(
      rpcMock.mock.calls.filter(
        ([fn]) => String(fn).startsWith('finance_row') || fn === 'finance_invoice_partner_pick',
      ),
      'nothing is written for an invoice nobody changed',
    ).toEqual([]);
    expect(pushMock).toHaveBeenCalledWith('/finance?tab=ledger');
  });

  it('the Client ID the invoice carries is shown even when the partner’s list does not hold it', async () => {
    rpcMock.mockImplementation(async (fn: string) =>
      fn === 'finance_partner_client_ids' ? [{ value: '990633', subkind: 'postpaid' }] : null,
    );
    await open({ editing });
    await settle();
    // the closed box itself (its list of choices is in the page too, so the whole card is not what is read)
    const box = [...document.querySelectorAll('[data-new-invoice-customer] [role="combobox"]')].find(
      (b) => !b.hasAttribute('data-partner-search'),
    )!;
    expect(box.textContent, 'the box shows the Client ID the invoice has').toContain('990631');
    expect(box.textContent, 'never "No Client ID" over a value that is there').not.toContain('No Client ID');
  });

  it('in Arabic the edit screen is worded in Arabic', async () => {
    rpcMock.mockImplementation(async (fn: string) => (fn === 'finance_partner_client_ids' ? [] : null));
    await open({ editing }, 'ar');
    expect(document.body.textContent).toContain('تعديل الفاتورة TEST-6301');
    expect(q('[data-remove-invoice]')!.textContent).toContain('إزالة الفاتورة');
  });
});
