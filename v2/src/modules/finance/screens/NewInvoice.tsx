'use client';
import { Pencil, Plus, Trash2, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { PartnerPicker } from '@/modules/my-day/screens/PartnerPicker';
import { refetchAll } from '@/core/commands/refetch';
import { undoRequest } from '@/core/commands/undo';
import { rpc } from '@/core/db/rpc';
import { errorKey } from '@/core/db/words';
import { formatStoredDate } from '@/core/i18n/format';
import { Button } from '@/ui/Button';
import { DataState } from '@/ui/DataState';
import { DatePicker } from '@/ui/DatePicker';
import { StatusChip } from '@/ui/Chip';
import { Field } from '@/ui/Field';
import { IconButton } from '@/ui/IconButton';
import { Input } from '@/ui/Input';
import { PageHeader } from '@/ui/PageHeader';
import { ReasonDialog } from '@/ui/ReasonDialog';
import { Select } from '@/ui/Select';
import { toast } from '@/ui/Toast';
import { cn } from '@/ui/cn';
import {
  blankExpense,
  blankInvoice,
  blankLine,
  changesOf,
  commissionOf,
  draftOfCard,
  draftSums,
  expenseFields,
  hasRevenue,
  invoiceCardOf,
  invoiceFields,
  KINDS,
  lineFields,
  lineTotal,
  numberIsUsed,
  problemsOf,
  totalMayDiffer,
  savedCounts,
  savedInvoiceOf,
  serviceOfProduct,
  STRICT_RULES,
  type EntryRules,
  type ExpenseDraft,
  type InvoiceCard,
  type InvoiceDraft,
  type LineDraft,
  type ListEntry,
  type Lists,
  type PickedPartner,
  type SavedInvoice,
} from '../invoice-form';
import { commissionKindsFor } from '../deal-type';
import { financeWrote } from '../use-reads';

const NONE = '__none';
/** A line's field takes the whole row on a phone, so the line's total and its remove button share the last one. */
const LINE_FIELD = 'col-span-2 @min-[520px]:col-span-1';
const fmt = (n: number, locale: string) =>
  new Intl.NumberFormat(locale === 'ar' ? 'en-US' : locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(n);

/**
 * New invoice (P4-4, GC-5), in the V21 look (not drawn on the boards; built from the kit): white cards, the kit's
 * fields, pill buttons, and the three actions beside the title — or, where the page is narrow (a phone), in a bar
 * that stays at the foot of the screen while the form scrolls. The rows of lines and expenses lay themselves out by
 * their card's width, so nothing runs off the card with the drawer open.
 * An invoice, its lines and its expenses typed in one place, a side panel that works out
 * Revenue, Cost and Profit as they will count (with the Provisional part beside Profit), and Save or Save + new.
 * Each row is its own logged request (V622); the Undo in the toast takes them all back, last first. The database
 * checks every value again — this form only says what is missing before it asks.
 * F185 (Landing 37): the form opens with the invoice the reader saved last — its transaction number, status, created
 * and paid days and total, read back from the database — at the top, above the fields, and the same record is shown
 * the moment a save lands. Opening the form again is never a blank page with no trace of the last save.
 * Landing 63 (the fix plan's A1–A4): an amount below zero is refused in its box (unless the setting allows it); what
 * is typed is added up beside the form, the expenses as cost and never in the total; the partner is PICKED, and the
 * invoice is saved under it or not at all; and the same form opens a saved invoice to change it or remove it
 * (`editing`), each change its own logged request through the row door, with Undo.
 */
export function NewInvoice({
  today,
  lists,
  rules = STRICT_RULES,
  editing,
}: {
  today: string;
  lists: Lists | null;
  /** The entry rules that are settings (api.finance_entry_rules); the strict ones until they are read. */
  rules?: EntryRules;
  /** The saved invoice this form changes (the edit screen); none is a new invoice. */
  editing?: InvoiceCard;
}) {
  const t0 = useTranslations();
  const router0 = useRouter();
  if (!lists)
    return (
      <>
        <PageHeader title={t0(editing ? 'finance.edit.title' : 'finance.new.title', { ref: editing?.ref ?? '' })} />
        <DataState
          kind="failed"
          message={t0('state.failed', { what: t0('finance.new.lists') })}
          onRetry={() => router0.refresh()}
          retryLabel={t0('common.tryAgain')}
        />
      </>
    );
  return <NewInvoiceForm today={today} lists={lists} rules={rules} editing={editing} />;
}

type ClientIdOption = { value: string; subkind: string | null };

function NewInvoiceForm({
  today,
  lists,
  rules,
  editing,
}: {
  today: string;
  lists: Lists;
  rules: EntryRules;
  editing?: InvoiceCard;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  // the invoice as it was opened: an edit sends only what differs from it
  const [before] = useState<InvoiceDraft | null>(() => (editing ? draftOfCard(editing, lists) : null));
  const [d, setD] = useState<InvoiceDraft>(() => before ?? blankInvoice(today));
  // A3: the Client IDs of the partner picked, asked when the partner changes; none while no partner is picked
  const [clientIds, setClientIds] = useState<{ partner: string; ids: ClientIdOption[] } | null>(null);
  const [removing, setRemoving] = useState(false);
  // the partner the person picked on this screen: only that pick fills a Client ID in — a saved invoice opened to be
  // edited keeps the Client ID it has (or has none) until the person changes it
  const pickedHere = useRef('');
  const partnerId = d.partner?.id ?? '';
  useEffect(() => {
    if (!partnerId) return;
    let live = true;
    rpc('finance_partner_client_ids', { p_partner: partnerId })
      .then((answer) => {
        if (!live) return;
        const ids = (Array.isArray(answer) ? (answer as { value?: unknown; subkind?: unknown }[]) : [])
          .filter((x): x is { value: string; subkind?: unknown } => typeof x.value === 'string' && x.value !== '')
          .map((x) => ({ value: x.value, subkind: typeof x.subkind === 'string' ? x.subkind : null }));
        setClientIds({ partner: partnerId, ids });
        // one Client ID is the partner's: it is filled in; several are the person's to choose between
        setD((x) =>
          pickedHere.current === partnerId &&
          x.partner?.id === partnerId &&
          x.clientId.trim() === '' &&
          ids.length === 1 &&
          ids[0]
            ? { ...x, clientId: ids[0].value }
            : x,
        );
      })
      .catch(() => {
        if (live) setClientIds({ partner: partnerId, ids: [] });
      });
    return () => {
      live = false;
    };
  }, [partnerId]);
  const known = clientIds && clientIds.partner === partnerId ? clientIds.ids : [];
  // a Client ID the invoice already carries is always one of the choices, so the box never reads "No Client ID" over
  // a value that is there (an invoice matched by its email, or pinned, can carry one the partner's list does not)
  const offered =
    known.length && d.clientId.trim() !== '' && !known.some((o) => o.value === d.clientId)
      ? [{ value: d.clientId, subkind: null }, ...known]
      : known;
  const partnerName = (p: PickedPartner) => (locale === 'ar' && p.trade_name_ar ? p.trade_name_ar : p.trade_name_en);
  const pickPartner = (p: PickedPartner | null) => {
    pickedHere.current = p?.id ?? '';
    setD((x) => ({
      ...x,
      partner: p,
      // the Client ID belongs to the partner picked: a new pick starts without the old partner's
      clientId: p && p.id === x.partner?.id ? x.clientId : '',
      customerName: p && x.customerName.trim() === '' ? p.trade_name_en : x.customerName,
    }));
  };
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  // the invoice just saved, whose figures the panel then reads from the database (never worked out here)
  const [saved, setSaved] = useState<{ ref: string; created: string } | null>(null);
  // each save (and each Undo) asks the database again for the invoice saved last (F185)
  const [savedTurn, setSavedTurn] = useState(0);
  const name = (e: ListEntry) => (locale === 'ar' && e.name_ar ? e.name_ar : e.name_en);
  const opts = (list: ListEntry[]) => list.map((e) => ({ value: e.key, label: name(e) }));
  const set = <K extends keyof InvoiceDraft>(k: K, v: InvoiceDraft[K]) => {
    setD((x) => ({ ...x, [k]: v }));
    setErrors((e) => Object.fromEntries(Object.entries(e).filter(([field]) => field !== k)));
  };
  const setLine = (key: string, patch: Partial<LineDraft>) =>
    setD((x) => ({ ...x, lines: x.lines.map((l) => (l.key === key ? { ...l, ...patch } : l)) }));
  const setExpense = (key: string, patch: Partial<ExpenseDraft>) =>
    setD((x) => ({ ...x, expenses: x.expenses.map((e) => (e.key === key ? { ...e, ...patch } : e)) }));
  const sums = draftSums(d, lists);
  const problem = (field: string) => {
    const key = errors[field];
    // the total is right again once the lines add up to it, whichever of the two was put right
    if (!key || (key === 'notLines' && !sums.totalDiffers)) return undefined;
    return t(`finance.new.problem.${key}`);
  };

  // every row door call of one save; a refusal takes back what was already written, last first
  const door = (made: string[]) => ({
    add: async (table: string, fields: Record<string, unknown>) => {
      const r = (await rpc('finance_row_add', { p_table: table, p_fields: fields as never })) as {
        id?: string;
        request_id?: string;
      } | null;
      if (r?.request_id) made.push(r.request_id);
      return r?.id ?? '';
    },
    edit: async (table: string, id: string, version: number, fields: Record<string, unknown>) => {
      const r = (await rpc('finance_row_edit', {
        p_table: table,
        p_id: id,
        p_fields: fields as never,
        p_version: version,
        p_reason: t('finance.edit.reason'),
      })) as { request_id?: string } | null;
      if (r?.request_id) made.push(r.request_id);
    },
    remove: async (table: string, ids: string[], reason: string) => {
      if (!ids.length) return;
      const r = (await rpc('finance_rows_remove', { p_table: table, p_ids: ids, p_reason: reason })) as {
        request_id?: string;
      } | null;
      if (r?.request_id) made.push(r.request_id);
    },
    // A3: the invoice is under the partner picked — by its clues, or pinned — or the whole save is refused
    pick: async (invoice: string, partner: string) => {
      const r = (await rpc('finance_invoice_partner_pick', {
        p_invoice: invoice,
        p_partner: partner,
        p_reason: t('finance.new.partnerReason'),
      })) as { request_id?: string | null } | null;
      if (r?.request_id) made.push(r.request_id);
    },
  });
  const undoToast = (words: string, made: string[], after?: () => void) =>
    toast.done(words, {
      undo: {
        label: t('common.undo'),
        onUndo: async () => {
          try {
            for (const rid of [...made].reverse()) await undoRequest(rid);
            toast.done(t('activity.undone'));
            after?.();
            financeWrote();
            refetchAll();
          } catch (e) {
            const { key, detail } = errorKey(e, (k) => t.has(k));
            toast.failed(t(key, { detail }));
          }
        },
      },
    });

  /** A4: the saved invoice is changed — only what differs is sent, each change logged; all of it, or none. */
  const saveEdit = async () => {
    if (busy || !editing || !before) return;
    const found = problemsOf(d, lists, rules, totalMayDiffer(before, d, editing.source));
    if (found.length) {
      setErrors(Object.fromEntries(found.map((p) => [p.field, p.key])));
      requestAnimationFrame(() =>
        document.querySelector<HTMLElement>('[data-new-invoice] [aria-invalid="true"]')?.focus(),
      );
      return;
    }
    const ch = changesOf(before, d, lists);
    if (!ch.any) {
      router.push('/finance?tab=ledger');
      return;
    }
    setBusy(true);
    const made: string[] = [];
    const io = door(made);
    try {
      if (Object.keys(ch.invoice).length) await io.edit('invoice', editing.id, editing.version, ch.invoice);
      for (const l of ch.lines.edit) await io.edit('invoice_line', l.id, l.version, l.fields);
      for (const e of ch.expenses.edit) await io.edit('expense_line', e.id, e.version, e.fields);
      await io.remove('invoice_line', ch.lines.remove, t('finance.edit.reason'));
      await io.remove('expense_line', ch.expenses.remove, t('finance.edit.reason'));
      for (const l of ch.lines.add) await io.add('invoice_line', lineFields(l, editing.id, lists));
      for (const e of ch.expenses.add) await io.add('expense_line', expenseFields(e, editing.id, lists));
      const commission = commissionOf(d);
      if (ch.commission && commission) {
        const r = (await rpc('finance_commission_set', {
          p_invoice: editing.id,
          p_type: commission,
          p_proof: d.commissionProof.trim(),
          p_reason: t('finance.new.commissionReason'),
        })) as { request_id?: string } | null;
        if (r?.request_id) made.push(r.request_id);
      }
      if (ch.partner && d.partner) await io.pick(editing.id, d.partner.id);
    } catch (e) {
      for (const rid of [...made].reverse()) await undoRequest(rid).catch(() => null);
      const { key, detail } = errorKey(e, (k) => t.has(k));
      toast.failed(t(key, { detail }));
      setBusy(false);
      return;
    }
    undoToast(t('finance.edit.saved', { ref: editing.ref }), made);
    financeWrote();
    refetchAll();
    setBusy(false);
    router.push('/finance?tab=ledger');
  };

  /** A4: the saved invoice is removed — archived with its reason (V97), never deleted; Undo brings it back. */
  const removeInvoice = async (reason: string) => {
    if (!editing) return;
    const made: string[] = [];
    await door(made).remove('invoice', [editing.id], reason);
    undoToast(t('finance.edit.removed', { ref: editing.ref }), made);
    financeWrote();
    refetchAll();
    router.push('/finance?tab=ledger');
  };

  const save = async (again: boolean) => {
    if (editing) return saveEdit();
    if (busy) return;
    const found = problemsOf(d, lists, rules);
    if (found.length) {
      setErrors(Object.fromEntries(found.map((p) => [p.field, p.key])));
      // the first field that needs something gets the focus once it is drawn as such (before, nothing was marked yet
      // when this ran, so the focus stayed on Save — far from a missing line or expense further down)
      requestAnimationFrame(() =>
        document.querySelector<HTMLElement>('[data-new-invoice] [aria-invalid="true"]')?.focus(),
      );
      return;
    }
    setBusy(true);
    const made: string[] = [];
    try {
      // the same number twice is refused in the field, before anything is written
      // (an imported row with the same number is the same document arriving through the other door, as before
      // Landing 37, when the search did not list imported rows: it refuses nothing here)
      const hits = (await rpc('finance_search', { p_text: d.ref.trim(), p_limit: 10 })) as
        { ref: string; source?: string }[] | null;
      if (numberIsUsed(hits ?? [], d.ref)) {
        setErrors({ ref: 'used' });
        setBusy(false);
        return;
      }
      const { add, pick } = door(made);
      const id = await add('invoice', invoiceFields(d, lists));
      for (const l of d.lines) await add('invoice_line', lineFields(l, id, lists));
      for (const e of d.expenses) await add('expense_line', expenseFields(e, id, lists));
      // A7: the commission names itself on the invoice just typed. It is part of this one save: a refusal here takes
      // the invoice back with everything else (the catch below), and Undo of the invoice takes the naming with it.
      const commission = commissionOf(d);
      if (commission)
        await rpc('finance_commission_set', {
          p_invoice: id,
          p_type: commission,
          p_proof: d.commissionProof.trim(),
          p_reason: t('finance.new.commissionReason'),
        });
      // A3: last, once every clue is on the row — the invoice is under the partner picked, or nothing of it is kept
      if (d.partner) await pick(id, d.partner.id);
    } catch (e) {
      // all or nothing: what was already written is taken back, then the refusal is said in words
      for (const rid of [...made].reverse()) await undoRequest(rid).catch(() => null);
      const { key, detail } = errorKey(e, (k) => t.has(k));
      toast.failed(t(key, { detail }));
      setBusy(false);
      return;
    }
    undoToast(t('finance.new.saved', { ref: d.ref.trim() }), made, () => {
      // the panel must not keep printing the figures of an invoice that is no longer there (QA-551)
      setSaved((now) => (now?.ref === d.ref.trim() ? null : now));
      setSavedTurn((n) => n + 1);
    });
    financeWrote();
    refetchAll();
    setBusy(false);
    setSavedTurn((n) => n + 1);
    if (again) {
      setSaved({ ref: d.ref.trim(), created: d.created });
      setD(blankInvoice(today));
      setErrors({});
      document.querySelector<HTMLElement>('[data-new-ref]')?.focus();
    } else router.push('/finance');
  };

  const showMoney = hasRevenue(d.kind) || d.kind === 'billing';
  return (
    <div className="@container min-w-0">
      <form
        className="flex min-w-0 flex-col gap-6 @min-[640px]:grid @min-[640px]:grid-cols-[minmax(0,1fr)_auto] @min-[640px]:items-end"
        data-new-invoice
        onSubmit={(e) => {
          e.preventDefault();
          void save(false);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            void save(false);
          }
        }}
      >
        <PageHeader
          crumbs={[
            { label: t('nav.finance'), href: '/finance' },
            { label: editing ? t('finance.edit.title', { ref: editing.ref }) : t('finance.new.title') },
          ]}
          title={editing ? t('finance.edit.title', { ref: editing.ref }) : t('finance.new.title')}
        />
        <div
          className={cn(
            'grid min-w-0 gap-6 @min-[640px]:col-span-2',
            // a field reached with the keyboard stops above the bar, not under it
            '@max-[639px]:[&_:is(input,button,a,textarea)]:scroll-mb-40',
            saved && '@min-[1000px]:grid-cols-[minmax(0,1fr)_320px]',
          )}
        >
          <div className="flex min-w-0 flex-col gap-6">
            {editing ? null : <SavedRecord turn={savedTurn} />}
            <Card>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div
                  role="radiogroup"
                  aria-label={t('finance.new.kind')}
                  className="flex flex-wrap gap-1 rounded-[26px] bg-surface p-1"
                >
                  {KINDS.map((k) => (
                    <button
                      key={k}
                      type="button"
                      role="radio"
                      aria-checked={d.kind === k}
                      data-kind={k}
                      // the kind and the number are the document's own: they are not changed once it is saved
                      disabled={!!editing && d.kind !== k}
                      onClick={() => (editing ? undefined : set('kind', k))}
                      className={cn(
                        'min-h-9 rounded-pill px-4 text-base font-medium leading-5 transition-[background-color,color,box-shadow] duration-[var(--dur-base)] ease-[var(--ease-standard)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus max-sm:min-h-11',
                        d.kind === k
                          ? 'bg-raised font-semibold text-strong shadow-tab'
                          : 'text-muted hover:text-strong',
                      )}
                    >
                      {t(`finance.kind.${k}`)}
                    </button>
                  ))}
                </div>
                <StatusChip tone="neutral">
                  {t(editing && editing.source === 'import' ? 'finance.ledger.sourceImport' : 'finance.source.typed')}
                </StatusChip>
              </div>
              {/* two to a row: a date box needs the room for its day, its calendar and Clear — four to a row cut the
                year off the day ("13 Nov 202") */}
              <div className="grid gap-4 @min-[520px]:grid-cols-2">
                <Field
                  label={t('finance.number.transaction')}
                  error={problem('ref') ?? undefined}
                  required={t('common.required')}
                >
                  {(p) => (
                    <Input
                      {...p}
                      mono
                      data-new-ref
                      autoFocus={!editing}
                      readOnly={!!editing}
                      value={d.ref}
                      // the form refuses more than 60 (invoice-form.ts): the box no longer takes 20 it will refuse
                      maxLength={60}
                      onChange={(e) => set('ref', e.target.value)}
                    />
                  )}
                </Field>
                <Field label={t('finance.number.status')} error={problem('status')} required={t('common.required')}>
                  {(p) => (
                    <Select
                      id={p.id}
                      aria-invalid={p['aria-invalid']}
                      value={d.status || undefined}
                      onValueChange={(v) => set('status', v)}
                      options={opts(lists.status)}
                    />
                  )}
                </Field>
                <Field label={t('finance.number.created')} error={problem('created')} required={t('common.required')}>
                  {(p) => (
                    <DatePicker
                      id={p.id}
                      describedBy={p['aria-describedby']}
                      invalid={p['aria-invalid']}
                      value={d.created || undefined}
                      onChange={(v) => set('created', v ?? '')}
                    />
                  )}
                </Field>
                <Field label={t('finance.number.paid')} error={problem('paid')}>
                  {(p) => (
                    <DatePicker
                      id={p.id}
                      describedBy={p['aria-describedby']}
                      invalid={p['aria-invalid']}
                      value={d.paid || undefined}
                      onChange={(v) => set('paid', v ?? '')}
                    />
                  )}
                </Field>
                {showMoney ? (
                  <Field label={t('finance.number.total')} error={problem('total')}>
                    {(p) => (
                      <Input
                        {...p}
                        mono
                        inputMode="decimal"
                        value={d.total}
                        onChange={(e) => set('total', e.target.value)}
                      />
                    )}
                  </Field>
                ) : null}
              </div>
            </Card>

            <Card title={t('finance.new.customer')}>
              {/* A3 (Landing 63): the partner is picked from the partners, never read out of the words typed as the
                name. Its Client IDs are then offered; the line under the boxes says where the invoice will be kept. */}
              <div className="grid items-start gap-4 @min-[640px]:grid-cols-2" data-new-invoice-customer>
                <Field label={t('finance.new.partner')} className="min-w-0">
                  {(p) => <PartnerPicker id={p.id} value={d.partner} onChange={pickPartner} />}
                </Field>
                <Field label={t('finance.new.clientId')}>
                  {(p) =>
                    d.partner && offered.length ? (
                      <Select
                        id={p.id}
                        value={offered.some((o) => o.value === d.clientId) ? d.clientId : NONE}
                        onValueChange={(v) => set('clientId', v === NONE ? '' : v)}
                        options={[
                          { value: NONE, label: t('finance.new.clientIdNone') },
                          ...offered.map((o) => ({
                            value: o.value,
                            label:
                              o.subkind && t.has(`finance.ledger.deal.type.${o.subkind}`)
                                ? `${o.value} · ${t(`finance.ledger.deal.type.${o.subkind}`)}`
                                : o.value,
                          })),
                        ]}
                        data-new-invoice-client-id
                      />
                    ) : (
                      <Input
                        {...p}
                        mono
                        value={d.clientId}
                        onChange={(e) => set('clientId', e.target.value)}
                        data-new-invoice-client-id
                      />
                    )
                  }
                </Field>
              </div>
              <p
                className={cn('text-sm leading-5', d.partner ? 'text-muted' : 'text-warning')}
                role="status"
                data-new-invoice-partner-note={d.partner ? 'picked' : 'none'}
              >
                {d.partner
                  ? t('finance.new.partnerPicked', { name: partnerName(d.partner) })
                  : t('finance.new.partnerNone')}
              </p>
              <div className="grid gap-4 @min-[640px]:grid-cols-2">
                <Field label={t('finance.new.name')}>
                  {(p) => <Input {...p} value={d.customerName} onChange={(e) => set('customerName', e.target.value)} />}
                </Field>
                <Field label={t('finance.new.email')}>
                  {(p) => (
                    <Input
                      {...p}
                      type="email"
                      value={d.customerEmail}
                      onChange={(e) => set('customerEmail', e.target.value)}
                    />
                  )}
                </Field>
              </div>
            </Card>

            {/* Landing 47 (A7): a commission typed by hand names which provider commission it is, with its proof */}
            {hasRevenue(d.kind) ? (
              <Card title={t('finance.new.commission')}>
                <div className="grid gap-4 @min-[640px]:grid-cols-3" data-new-invoice-commission>
                  <Field label={t('finance.new.commissionType')}>
                    {(p) => (
                      <Select
                        {...p}
                        value={d.commissionType || NONE}
                        onValueChange={(v) =>
                          set('commissionType', (v === NONE ? '' : v) as InvoiceDraft['commissionType'])
                        }
                        // a commission already named keeps a name: its own door changes it, never clears it
                        options={[
                          { value: NONE, label: t('finance.new.commissionNone') },
                          ...commissionKindsFor(lists.commission ?? [], before ? commissionOf(before) : null).map(
                            (c) => ({
                              value: c.key,
                              label: (locale === 'ar' && c.name_ar) || c.name_en,
                            }),
                          ),
                        ].filter((o) => o.value !== NONE || !before || commissionOf(before) === null)}
                        data-new-invoice-commission-type
                      />
                    )}
                  </Field>
                  {commissionOf(d) ? (
                    <Field
                      label={t('finance.new.commissionProof')}
                      error={problem('commissionProof')}
                      required={t('common.required')}
                      className="@min-[640px]:col-span-2"
                    >
                      {(p) => (
                        <Input
                          {...p}
                          value={d.commissionProof}
                          onChange={(e) => set('commissionProof', e.target.value)}
                          data-new-invoice-commission-proof
                        />
                      )}
                    </Field>
                  ) : null}
                </div>
              </Card>
            ) : null}

            {d.kind !== 'wallet_topup' ? (
              <Card
                title={t('finance.new.lines')}
                count={d.lines.length}
                action={
                  <Button
                    variant="ghost"
                    type="button"
                    data-add-line
                    onClick={() => setD((x) => ({ ...x, lines: [...x.lines, blankLine()] }))}
                  >
                    <Plus aria-hidden="true" />
                    {t('finance.new.addLine')}
                  </Button>
                }
              >
                <div className="flex flex-col gap-3">
                  {d.lines.map((l, i) => (
                    <div
                      key={l.key}
                      data-line-row
                      className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3 rounded-lg border border-border p-3 @min-[520px]:grid-cols-2 @min-[900px]:grid-cols-[1.2fr_1fr_1.6fr_5rem_7rem_7rem_2.75rem] @min-[900px]:border-0 @min-[900px]:p-0"
                    >
                      <Field label={t('finance.new.product')} className={LINE_FIELD}>
                        {(p) => (
                          <Select
                            id={p.id}
                            value={l.product || NONE}
                            onValueChange={(v) => {
                              const product = v === NONE ? '' : v;
                              setLine(l.key, { product, service: serviceOfProduct(product, lists) });
                            }}
                            options={[{ value: NONE, label: '—' }, ...opts(lists.product)]}
                          />
                        )}
                      </Field>
                      <Field label={t('finance.new.service')} className={LINE_FIELD}>
                        {(p) => (
                          <Select
                            id={p.id}
                            value={l.service || NONE}
                            onValueChange={(v) => setLine(l.key, { service: v === NONE ? '' : v })}
                            options={[{ value: NONE, label: '—' }, ...opts(lists.service)]}
                          />
                        )}
                      </Field>
                      <Field label={t('finance.new.item')} error={problem(`line.${i}.name`)} className={LINE_FIELD}>
                        {(p) => (
                          <Input {...p} value={l.name} onChange={(e) => setLine(l.key, { name: e.target.value })} />
                        )}
                      </Field>
                      <Field label={t('finance.new.qty')} className={LINE_FIELD}>
                        {(p) => (
                          <Input
                            {...p}
                            mono
                            inputMode="decimal"
                            value={l.qty}
                            onChange={(e) => setLine(l.key, { qty: e.target.value })}
                          />
                        )}
                      </Field>
                      <Field label={t('finance.new.price')} error={problem(`line.${i}.price`)} className={LINE_FIELD}>
                        {(p) => (
                          <Input
                            {...p}
                            mono
                            inputMode="decimal"
                            value={l.price}
                            onChange={(e) => setLine(l.key, { price: e.target.value })}
                          />
                        )}
                      </Field>
                      {/* the line's total: named where there is no column over it, and on a phone on one row with the
                        remove button — not a bare dash on a row of its own */}
                      <div className="flex min-h-[var(--control-h)] items-end justify-between gap-2 pb-2 @min-[900px]:justify-end">
                        <span className="text-sm text-muted @min-[900px]:hidden">{t('finance.number.total')}</span>
                        <span className="text-end font-data tabular text-base" data-line-total>
                          {lineTotal(l) === null ? '—' : fmt(lineTotal(l) ?? 0, locale)}
                        </span>
                      </div>
                      <IconButton
                        label={t('finance.new.removeLine')}
                        icon={<X aria-hidden="true" />}
                        onClick={() => setD((x) => ({ ...x, lines: x.lines.filter((y) => y.key !== l.key) }))}
                        className="justify-self-end"
                      />
                    </div>
                  ))}
                </div>
              </Card>
            ) : null}

            <Card
              title={t('finance.new.expenses')}
              count={d.expenses.length}
              action={
                <Button
                  variant="ghost"
                  type="button"
                  data-add-expense
                  onClick={() => setD((x) => ({ ...x, expenses: [...x.expenses, blankExpense()] }))}
                >
                  <Plus aria-hidden="true" />
                  {t('finance.new.addExpense')}
                </Button>
              }
            >
              <div className="flex flex-col gap-3">
                {d.expenses.map((e, i) => (
                  <div
                    key={e.key}
                    data-expense-row
                    className="grid gap-3 rounded-lg border border-border p-3 @min-[520px]:grid-cols-2 @min-[900px]:grid-cols-[1.2fr_7rem_1fr_1.2fr_1fr_2.75rem] @min-[900px]:items-end @min-[900px]:border-0 @min-[900px]:p-0"
                  >
                    <Field label={t('finance.new.type')} error={problem(`expense.${i}.type`)}>
                      {(p) => (
                        <Input {...p} value={e.type} onChange={(x) => setExpense(e.key, { type: x.target.value })} />
                      )}
                    </Field>
                    <Field label={t('finance.new.amount')} error={problem(`expense.${i}.amount`)}>
                      {(p) => (
                        <Input
                          {...p}
                          mono
                          inputMode="decimal"
                          value={e.amount}
                          onChange={(x) => setExpense(e.key, { amount: x.target.value })}
                        />
                      )}
                    </Field>
                    <Field label={t('finance.number.status')} error={problem(`expense.${i}.status`)}>
                      {(p) => (
                        <Select
                          id={p.id}
                          aria-invalid={p['aria-invalid']}
                          value={e.status || undefined}
                          onValueChange={(v) => setExpense(e.key, { status: v })}
                          options={opts(lists.expenseStatus)}
                        />
                      )}
                    </Field>
                    <Field label={t('finance.new.merchant')}>
                      {(p) => (
                        <Input
                          {...p}
                          value={e.merchant}
                          onChange={(x) => setExpense(e.key, { merchant: x.target.value })}
                        />
                      )}
                    </Field>
                    <Field label={t('finance.new.reference')}>
                      {(p) => (
                        <Input
                          {...p}
                          mono
                          value={e.reference}
                          onChange={(x) => setExpense(e.key, { reference: x.target.value })}
                        />
                      )}
                    </Field>
                    <IconButton
                      label={t('finance.new.removeExpense')}
                      icon={<X aria-hidden="true" />}
                      onClick={() => setD((x) => ({ ...x, expenses: x.expenses.filter((y) => y.key !== e.key) }))}
                    />
                  </div>
                ))}
              </div>
            </Card>

            {/* A2 (Landing 63): what is typed, added up — plain sums, the expenses apart and never in the total. What
              counts (Revenue, Cost, Profit) is still the database's to say after the save, in the panel beside. */}
            <Card title={t('finance.new.sums.title')}>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-3 @min-[640px]:grid-cols-3" data-new-invoice-sums>
                {(
                  [
                    ['lines', sums.hasLines ? sums.lines : null],
                    ['approved', d.expenses.length ? sums.approved : null],
                    ['waiting', sums.waitingCount ? sums.waiting : null],
                  ] as const
                ).map(([k, v]) => (
                  <div key={k} className="flex min-w-0 flex-col gap-1" data-sum={k}>
                    <dt className="text-xs text-muted">{t(`finance.new.sums.${k}`)}</dt>
                    <dd className="font-data text-base font-medium text-strong tabular [overflow-wrap:anywhere]">
                      {v === null ? '—' : fmt(v, locale)}
                    </dd>
                  </div>
                ))}
              </dl>
              <p className="text-sm leading-5 text-muted">{t('finance.new.sums.note')}</p>
              {sums.totalDiffers ? (
                <p className="text-sm leading-5 text-warning" role="status" data-new-invoice-total-differs>
                  {t('finance.new.sums.differs', {
                    total: fmt(sums.total ?? 0, locale),
                    lines: fmt(sums.lines, locale),
                  })}
                </p>
              ) : null}
            </Card>
          </div>

          {saved ? <LastSaved key={`${saved.ref}|${saved.created}`} saved={saved} /> : null}
        </div>
        {/* the three actions, once: beside the title where there is room; where the page is narrow (a phone) a bar
          that stays at the foot of the screen while the form scrolls, so Save is always in reach */}
        <div
          className="flex flex-wrap items-center justify-end gap-2 @min-[640px]:col-start-2 @min-[640px]:row-start-1 @max-[639px]:sticky @max-[639px]:bottom-[calc(0.75rem-var(--page-foot,0px))] @max-[639px]:z-20 @max-[639px]:rounded-xl @max-[639px]:border @max-[639px]:border-border @max-[639px]:bg-raised @max-[639px]:p-3 @max-[639px]:shadow-2"
          data-new-invoice-actions
          data-foot-bar
        >
          <Button
            variant="ghost"
            type="button"
            onClick={() => router.push(editing ? '/finance?tab=ledger' : '/finance')}
          >
            {t('common.cancel')}
          </Button>
          {editing ? (
            <Button
              variant="danger"
              type="button"
              disabled={busy}
              onClick={() => setRemoving(true)}
              data-remove-invoice
            >
              <Trash2 aria-hidden="true" />
              {t('finance.edit.remove')}
            </Button>
          ) : (
            <Button variant="secondary" type="button" disabled={busy} onClick={() => void save(true)} data-save-new>
              {t('finance.new.saveNew')}
            </Button>
          )}
          <Button variant="primary" type="submit" disabled={busy} data-save>
            {t('common.save')}
          </Button>
        </div>
      </form>
      {editing ? (
        <ReasonDialog
          open={removing}
          onOpenChange={setRemoving}
          title={t('finance.edit.removeTitle', { ref: editing.ref })}
          body={t('finance.edit.removeBody')}
          destructive
          words={{
            reason: t('finance.ledger.reasonRequired'),
            save: t('finance.edit.remove'),
            cancel: t('common.cancel'),
            reasonRequired: t('errors.common.reason_required'),
          }}
          onSave={removeInvoice}
        />
      ) : null}
    </div>
  );
}

function Card({
  title,
  count,
  action,
  children,
}: {
  title?: string;
  count?: number;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="@container flex min-w-0 flex-col gap-4 rounded-lg border border-border bg-raised p-4 shadow-1 sm:p-5">
      {title ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-lg font-semibold leading-6 text-strong">
            {title}
            {count ? <span className="ms-2 font-data text-sm font-normal text-muted">{count}</span> : null}
          </h2>
          {action}
        </div>
      ) : null}
      {children}
    </section>
  );
}

type Unit = {
  unit_kind: string;
  ref: string;
  counted: boolean;
  excluded_reason: string | null;
  revenue: number;
  cost: number;
  profit: number;
  cost_is: string;
};
type Read = { status: 'loading' } | { status: 'failed' } | { status: 'ready'; units: Unit[] };

type SavedRead =
  | { status: 'loading' }
  | { status: 'failed' }
  | { status: 'ready'; record: SavedInvoice | null; card: InvoiceCard | null };

/**
 * The last-saved indicator (F185): the invoice the reader saved last, as the database holds it — transaction number,
 * status, created, paid and total. Read when the form opens and again after every save and every Undo, so it is the
 * saved record itself, never what the fields happened to hold. A reader who has saved nothing sees nothing here. An
 * empty paid day or total is a dash, never today and never 0. While it is asked again the record already shown stays.
 */
function SavedRecord({ turn }: { turn: number }) {
  const t = useTranslations();
  const locale = useLocale();
  const [read, setRead] = useState<SavedRead>({ status: 'loading' });
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let live = true;
    rpc('finance_last_saved', {})
      .then(async (answer) => {
        const record = savedInvoiceOf(answer);
        // Landing 63 (A2, A3): the same record's partner, customer and expenses, read back — a card that cannot be
        // read costs only those lines, never the record itself
        const card = record?.invoiceId
          ? await rpc('finance_invoice_card', { p_invoice: record.invoiceId })
              .then(invoiceCardOf)
              .catch(() => null)
          : null;
        if (live) setRead({ status: 'ready', record, card });
      })
      .catch(() => {
        if (live) setRead({ status: 'failed' });
      });
    return () => {
      live = false;
    };
  }, [turn, retry]);
  if (read.status === 'loading') return null;
  if (read.status === 'failed')
    return (
      <DataState
        kind="failed"
        message={t('state.failed', { what: t('finance.new.lastSaved') })}
        onRetry={() => setRetry((n) => n + 1)}
        retryLabel={t('common.tryAgain')}
      />
    );
  const r = read.record;
  if (!r) return null;
  const day = (d: string | null) => (d ? (formatStoredDate(d, locale as 'en' | 'ar') ?? d) : '—');
  const facts: [string, string, ReactNode][] = [
    ['transaction', t('finance.number.transaction'), <bdi key="v">{r.ref}</bdi>],
    ['status', t('finance.number.status'), r.status ?? '—'],
    ['created', t('finance.number.created'), day(r.created)],
    ['paid', t('finance.number.paid'), day(r.paid)],
    ['total', t('finance.number.total'), r.total === null ? '—' : fmt(r.total, locale)],
  ];
  const c = read.card;
  const partner = c?.partner
    ? locale === 'ar' && c.partner.trade_name_ar
      ? c.partner.trade_name_ar
      : c.partner.trade_name_en
    : null;
  // A2: the expenses saved with it — the approved part is its cost, the rest still waits; never part of the total
  const more: [string, string, ReactNode][] = c
    ? [
        ['partner', t('finance.new.partner'), partner ?? t('finance.ledger.noPartner')],
        ['customer', t('finance.new.name'), c.customerName ?? '—'],
        ['cost', t('finance.new.sums.cost'), c.sums.approved === null ? '—' : fmt(c.sums.approved, locale)],
        ['waiting', t('finance.new.sums.waiting'), c.sums.waiting === null ? '—' : fmt(c.sums.waiting, locale)],
      ]
    : [];
  return (
    <section
      className="@container flex min-w-0 flex-col gap-3 rounded-lg border border-border bg-raised p-4 shadow-1 sm:p-5"
      aria-label={t('finance.new.lastSaved')}
      data-last-saved-record
      data-ref={r.ref}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <h2 className="font-display text-lg font-semibold leading-6 text-strong">{t('finance.new.lastSaved')}</h2>
        <StatusChip tone={savedCounts(r) ? 'success' : 'warning'}>
          {savedCounts(r) ? t('finance.new.savedCounts') : t('finance.new.savedWaits')}
        </StatusChip>
        {/* A4: the saved invoice opens to be changed or removed */}
        {c?.mayEdit ? (
          <Link
            href={`/finance/invoice/${c.id}`}
            className="ms-auto inline-flex min-h-6 items-center gap-1 text-sm font-medium text-link underline decoration-border-strong underline-offset-[3px] hover:decoration-current max-sm:min-h-11"
            data-last-saved-edit
          >
            <Pencil className="size-4" aria-hidden="true" />
            {t('finance.edit.open')}
          </Link>
        ) : null}
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 @min-[560px]:grid-cols-5">
        {[...facts, ...more].map(([k, label, value]) => (
          <div key={k} className="flex min-w-0 flex-col gap-1" data-saved-fact={k}>
            <dt className="text-xs text-muted">{label}</dt>
            <dd className="font-data text-base font-medium text-strong tabular [overflow-wrap:anywhere]">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/**
 * Last saved: the figures of the invoice just saved, as the database counts them (V610, V611, V617) — its own money
 * row, read back, never worked out here: a paid unit counts, a cost is its approved expenses, a product with no
 * supplier cost is Final at 0, an excluded one is not counted at all. Provisional sits beside Profit.
 */
function LastSaved({ saved }: { saved: { ref: string; created: string } }) {
  const t = useTranslations();
  const locale = useLocale();
  const [read, setRead] = useState<Read>({ status: 'loading' });
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    let live = true;
    rpc('finance_period_units', { p_from: saved.created, p_to: saved.created })
      .then((rows) => {
        if (live)
          setRead({ status: 'ready', units: ((rows as Unit[] | null) ?? []).filter((u) => u.ref === saved.ref) });
      })
      .catch(() => {
        if (live) setRead({ status: 'failed' });
      });
    return () => {
      live = false;
    };
  }, [saved, turn]);
  return (
    <aside
      className="flex min-w-0 flex-col gap-3 rounded-lg border border-border bg-raised p-4 shadow-1 @min-[1000px]:sticky @min-[1000px]:top-4 @min-[1000px]:self-start sm:p-5"
      aria-label={t('finance.new.lastSaved')}
      data-last-saved
    >
      <h2 className="font-display text-lg font-semibold leading-6 text-strong">
        {t('finance.new.lastSaved')} <span className="font-data tabular font-normal text-muted">{saved.ref}</span>
      </h2>
      {read.status === 'loading' ? (
        <DataState kind="loading" message={t('state.loading', { what: saved.ref })} />
      ) : null}
      {read.status === 'failed' ? (
        <DataState
          kind="failed"
          message={t('state.failed', { what: t('finance.new.lastSaved') })}
          onRetry={() => {
            setRead({ status: 'loading' });
            setTurn((n) => n + 1);
          }}
          retryLabel={t('common.tryAgain')}
        />
      ) : null}
      {read.status === 'ready' && read.units.length === 0 ? (
        <span className="self-start" data-last-none>
          <StatusChip tone="neutral">{t('finance.new.noFigures')}</StatusChip>
        </span>
      ) : null}
      {read.status === 'ready'
        ? read.units.map((u, i) => (
            <div key={`${u.unit_kind}-${i}`} className="flex flex-col gap-2" data-last-unit data-counted={u.counted}>
              <dl className="grid grid-cols-3 gap-2 rounded-lg bg-surface p-3">
                {(
                  [
                    ['revenue', u.revenue],
                    ['cost', u.cost],
                    ['profit', u.profit],
                  ] as const
                ).map(([k, v]) => (
                  <div key={k} className="flex min-w-0 flex-col gap-1" data-total={k}>
                    <dt className="text-xs text-muted">{t(`finance.tile.${k}`)}</dt>
                    <dd
                      className={cn(
                        'font-data text-base font-semibold tabular [overflow-wrap:anywhere]',
                        // Revenue is the one green figure, as on the Finance page
                        k === 'revenue' ? 'text-success' : 'text-strong',
                      )}
                    >
                      {fmt(u.counted ? v : 0, locale)}
                    </dd>
                  </div>
                ))}
              </dl>
              <div className="flex flex-wrap items-center gap-2 text-sm" data-last-state>
                <StatusChip tone={!u.counted ? 'neutral' : u.cost_is === 'provisional' ? 'warning' : 'success'}>
                  {!u.counted
                    ? t('finance.state.notCounted')
                    : u.cost_is === 'provisional'
                      ? t('finance.state.provisional')
                      : t('finance.state.final')}
                </StatusChip>
                {u.counted && u.cost_is === 'provisional' ? (
                  <span className="text-muted" data-last-provisional>
                    {t('finance.provisional')} <span className="font-data tabular">{fmt(u.profit, locale)}</span>
                  </span>
                ) : null}
              </div>
            </div>
          ))
        : null}
    </aside>
  );
}
