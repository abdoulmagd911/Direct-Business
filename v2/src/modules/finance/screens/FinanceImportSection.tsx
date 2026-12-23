'use client';
import { Check, ChevronDown, ChevronRight, FileText } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { refetchAll } from '@/core/commands/refetch';
import { rpc } from '@/core/db/rpc';
import { errorKey } from '@/core/db/words';
import { formatDate, formatMoney, formatStoredDate } from '@/core/i18n/format';
import { recordFileDownloadUrl } from '@/core/files/download-url';
import {
  applyElsewhere,
  buildPreview,
  countRuleExcluded,
  detectSignature,
  elsewhereOf,
  elsewhereRows,
  existingFromImportLedger,
  normaliseFile,
  ruleCheckOf,
  toApplyPayload,
  applySettled,
  expenseRowsToSettle,
  settledOf,
  whyOf,
  type Detection,
  type ExistingRecord,
  type HeldRow,
  type NormalisedRow,
  type Preview,
  type PreviewCounts,
  type PreviewDecisions,
  type PreviewRow,
  type RuleCheck,
  type Signature,
  type Why,
} from '@/modules/imports';
import { PartnerPicker } from '@/modules/my-day/screens/PartnerPicker';
import type { FileProblem } from '@/modules/partners/load/read-file';
import { EXPORT_FILES, readExport } from '../read-export';
import { financeWrote } from '../use-reads';
import type { PartnerRef } from '@/modules/my-day/types';
import { Button, buttonVariants } from '@/ui/Button';
import { Checkbox } from '@/ui/Checkbox';
import { StatusChip, type Tone } from '@/ui/Chip';
import { Switch } from '@/ui/Switch';
import { cn } from '@/ui/cn';
import { DataState } from '@/ui/DataState';
import { Field } from '@/ui/Field';
import { FileLinkButton } from '@/ui/record/FileLinkButton';
import { Input } from '@/ui/Input';
import { toast } from '@/ui/Toast';
import {
  ImportLeavingNote,
  ImportRuleNotes,
  ImportUndatedNote,
  importCodeStateOf,
  type ImportCodeState,
} from './ImportRuleNotes';
import { FinanceCard, TD, TH } from './parts';
import { storeImportFile } from './store-import-file';
import { WholeCompanyImport } from './WholeCompanyImport';

type Stage = 'pick' | 'unknown' | 'preview' | 'confirmed';

/** Each outcome's pill: new rows are the green ones, a row that needs linking is the one to look at. */
const OUTCOME_TONE: Record<string, Tone> = {
  new: 'success',
  updated: 'info',
  unchanged: 'neutral',
  excluded: 'neutral',
  needsLinking: 'warning',
};

const OUTCOME_KEY = {
  new: 'new',
  updated: 'updated',
  unchanged: 'unchanged',
  excluded: 'excluded',
  needs_linking: 'needsLinking',
} as const;

/** One past import batch, as api.import_batches answers it (F177): the outcome snapshot the apply step wrote. */
type PastBatch = {
  id: string;
  file_name: string;
  signature: string;
  source_promo: string | null;
  status: string;
  counts: PreviewCounts;
  problems: { row_no: number; reason: string }[];
  created_at: string;
  created_by_name: string | null;
  source_file_id: string | null;
  source_file_name: string | null;
};

/** One record a past batch first wrote, as api.import_batch_rows answers it — as it stands now, after any later
 * import that updated it; the batch's counts snapshot is the reliable per-batch totals record. */
type PastBatchRow = {
  kind: string;
  transaction_ref: string | null;
  invoice_ref: string | null;
  record_date: string | null;
  amount_sar: number | null;
  status_text: string | null;
  customer?: string | null;
  client_id?: string | null;
  branch?: string | null;
  salesman?: string | null;
  lines?: PastLine[] | null;
};

/** One line of it (V547): an item of the invoice under its product, or an approved expense with its supplier. */
type PastLine = {
  kind: string;
  amount_sar: number;
  product: string | null;
  name: string | null;
  expense_type: string | null;
  supplier: string | null;
};

/** The preview's changed-field names, as import.change.* message keys (F182). */
const CHANGE_KEY: Record<string, string> = {
  amount: 'amount',
  'wallet part': 'walletPart',
  cost: 'cost',
  status: 'status',
  'tax number': 'taxNumber',
  date: 'date',
  'transaction number': 'transactionNumber',
  'invoice number': 'invoiceNumber',
  'discount code': 'discountCode',
  'promo before': 'promoBefore',
  'promo discount': 'promoDiscount',
  'promo after': 'promoAfter',
  service: 'service',
};

/** The fields that hold money, and the one that holds a day: shown the app's way, not as the file wrote them. */
const MONEY_FIELDS = new Set(['amount', 'wallet part', 'cost', 'promo before', 'promo discount', 'promo after']);
const DATE_FIELDS = new Set(['date']);

/** A sum of riyals as the app writes it: whole riyals plainly, halalas when there are any (1,500 · 1,500.50). */
const riyals = (n: number, locale: 'en' | 'ar') => formatMoney(n, locale, Number.isInteger(n) ? 0 : 2);

/**
 * Importing a Direct export, on the Finance page (the imports module's page is Finance, where the import preview
 * lives). One batch belongs to exactly one partner: the partner is picked first, then a file. The file is read in
 * the browser, recognised by its column signature, and previewed with the five counts — nothing is written until
 * Confirm. A promo file has no code column, so the code text is recorded here before the preview can run, and the
 * upload is refused without it. Held rows are shown with their reasons and never written.
 */
export function FinanceImportSection() {
  const t = useTranslations();
  const locale = useLocale() as 'en' | 'ar';
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [partner, setPartner] = useState<PartnerRef | null>(null);
  const [fileName, setFileName] = useState('');
  // The original file, kept from pick time: the import only reads its text, so without this the source file could
  // never be stored or re-downloaded afterwards.
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [batchId, setBatchId] = useState<string | null>(null);
  const [storedFile, setStoredFile] = useState<{ id: string; name: string } | null>(null);
  const [sourceFileFailed, setSourceFileFailed] = useState(false);
  const [storingFile, setStoringFile] = useState(false);
  const [stage, setStage] = useState<Stage>('pick');
  // V548: a file of the whole company is split by organisation; its own part of the card reads and confirms it
  const [whole, setWhole] = useState(false);
  const [detection, setDetection] = useState<Detection | null>(null);
  const [signature, setSignature] = useState<Signature | null>(null);
  const [emptyFile, setEmptyFile] = useState(false);
  // an Excel file that could not be read at all: locked, too big, the old .xls …
  const [readProblem, setReadProblem] = useState<FileProblem | null>(null);
  const [parsed, setParsed] = useState<{ header: string[]; rows: string[][] } | null>(null);
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState('');
  const [existing, setExisting] = useState<ExistingRecord[]>([]);
  const [records, setRecords] = useState<NormalisedRow[]>([]);
  const [held, setHeld] = useState<HeldRow[]>([]);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [decisions, setDecisions] = useState<PreviewDecisions>({});
  // What the exclusion list does to this import, and what its code text matched (Landing 32): asked once per
  // preview, shown above it. A check that did not answer is said in words — the preview is never silent about it.
  const [ruleCheck, setRuleCheck] = useState<RuleCheck | null>(null);
  const [ruleFailed, setRuleFailed] = useState(false);
  const [codeState, setCodeState] = useState<ImportCodeState | null>(null);
  const [loading, setLoading] = useState(false);
  const [existingFailed, setExistingFailed] = useState(false);
  // a whole-file stop: its English sentence and its reason code, worded on screen in the person's language
  const [fileProblem, setFileProblem] = useState<{ text: string; why: Why | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmed, setConfirmed] = useState<PreviewCounts | null>(null);
  // Past imports for the picked partner (F177): the batches this partner already confirmed, re-viewable with
  // their counts, held rows and source file. Null until read; a failed read shows a line, never blocks the import.
  const [batches, setBatches] = useState<PastBatch[] | null>(null);
  const [batchesFailed, setBatchesFailed] = useState(false);
  const [openBatch, setOpenBatch] = useState<string | null>(null);
  const [batchRows, setBatchRows] = useState<PastBatchRow[] | null>(null);
  const [batchRowsFailed, setBatchRowsFailed] = useState(false);
  // The preview read's generation (F180): a Start over, a partner change or a newer preview supersedes a read
  // still in flight, and its late answer must not resurrect the cleared preview.
  const previewGen = useRef(0);
  // The past batch whose rows were asked for last, and the partner whose batches were: an older answer that lands
  // later belongs to something no longer on screen.
  const openedBatch = useRef<string | null>(null);
  const askedPartner = useRef<string | null>(null);

  // The derived import state, without touching the file input element (F181): picking a file must not wipe the
  // control that shows its name. Start over and partner change use resetFile, which clears the input too.
  const resetDerived = () => {
    setFileName('');
    setSourceFile(null);
    setBatchId(null);
    setStoredFile(null);
    setSourceFileFailed(false);
    setStoringFile(false);
    setDetection(null);
    setSignature(null);
    setEmptyFile(false);
    setReadProblem(null);
    setParsed(null);
    setCode('');
    setCodeError('');
    setExisting([]);
    setRecords([]);
    setHeld([]);
    setPreview(null);
    setDecisions({});
    setRuleCheck(null);
    setRuleFailed(false);
    setCodeState(null);
    setLoading(false);
    setExistingFailed(false);
    setFileProblem(null);
    setConfirmed(null);
    setStage('pick');
  };

  const resetFile = () => {
    previewGen.current += 1;
    if (fileRef.current) fileRef.current.value = '';
    resetDerived();
  };

  const loadBatches = async (partnerId: string) => {
    askedPartner.current = partnerId;
    try {
      const answer = (await rpc('import_batches', { p_partner: partnerId }, { retry: true })) as unknown as PastBatch[];
      // the partner was changed while this was read: these are the other partner's imports, never shown under this one
      if (askedPartner.current !== partnerId) return;
      setBatches(Array.isArray(answer) ? answer : []);
    } catch {
      if (askedPartner.current === partnerId) setBatchesFailed(true);
    }
  };

  useEffect(() => {
    if (!partner) return;
    // The first read runs after the paint (the compiler's rule: no state set inside the effect itself).
    queueMicrotask(() => void loadBatches(partner.id));
    // The partner's id only: the picker hands a fresh object per pick, and the batches belong to the partner.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [partner?.id]);

  const toggleBatch = async (batch: PastBatch) => {
    if (openBatch === batch.id) {
      openedBatch.current = null;
      setOpenBatch(null);
      setBatchRows(null);
      return;
    }
    openedBatch.current = batch.id;
    setOpenBatch(batch.id);
    setBatchRows(null);
    setBatchRowsFailed(false);
    try {
      const answer = (await rpc(
        'import_batch_rows',
        { p_batch: batch.id },
        { retry: true },
      )) as unknown as PastBatchRow[];
      // a late answer for a batch the person has since closed or swapped is dropped, never shown under another one
      if (openedBatch.current !== batch.id) return;
      setBatchRows(Array.isArray(answer) ? answer : []);
    } catch {
      if (openedBatch.current === batch.id) setBatchRowsFailed(true);
    }
  };

  const runPreview = async (sig: Signature, header: string[], rows: string[][], codeText: string | null) => {
    if (!partner) return;
    const gen = ++previewGen.current;
    setLoading(true);
    setExistingFailed(false);
    try {
      // Three reads, asked together: what is stored, what the exclusion list does to this import, and — when the
      // batch carries a code text — what that text matches. Only the first can stop the preview; the other two
      // answer in words when they fail, so a preview is never shown as if nothing were excluded.
      const [answer, rule, codeFound] = await Promise.all([
        rpc('import_ledger', { p_partner: partner.id }),
        rpc(
          'finance_import_rule_check',
          { p_partner: partner.id, ...(codeText ? { p_source_promo: codeText } : {}) },
          { retry: true },
        ).then(
          (a) => ruleCheckOf(a),
          () => null,
        ),
        codeText
          ? rpc('import_code_check', { p_text: codeText }, { retry: true }).then(
              (a) => importCodeStateOf(a),
              () => 'unchecked' as const,
            )
          : Promise.resolve(null),
      ]);
      // A Start over (or a newer preview) landed while this read was in flight: its answer is stale, and
      // applying it would resurrect the cleared preview (F180). Drop it silently.
      if (gen !== previewGen.current) return;
      const stored = existingFromImportLedger(answer);
      const norm = normaliseFile(sig.key, header, rows, { sourcePromo: codeText });
      if (norm.fileProblem) {
        setFileProblem({ text: norm.fileProblem, why: norm.fileWhy });
        return;
      }
      // Landing 47 (A3 + A4): an expense file is settled by the database before it is shown — the cost Confirm will
      // store (what is stored + what is new, a repeated line counted once) and the rows it holds because their
      // reference is a tax invoice number. A read that fails stops the preview: a cost is never shown by guess.
      let settledRows = { records: norm.records, held: norm.held };
      const toSettle = expenseRowsToSettle(norm.records);
      if (toSettle.length > 0) {
        const settled = settledOf(
          await rpc('import_expense_preview', { p_partner: partner.id, p_rows: toSettle as never }),
        );
        if (gen !== previewGen.current) return;
        if (settled === null) throw new Error('import_expense_preview');
        settledRows = applySettled(norm.records, norm.held, settled);
      }
      // One invoice sits under one organisation (V542): the rows whose number another one already has are held here,
      // as Confirm will hold them. A read that fails stops the preview, so a sale is never shown as new by guess.
      const toCheck = elsewhereRows(settledRows.records);
      if (toCheck.length > 0) {
        const found = elsewhereOf(await rpc('import_elsewhere', { p_partner: partner.id, p_rows: toCheck as never }));
        if (gen !== previewGen.current) return;
        if (found === null) throw new Error('import_elsewhere');
        settledRows = applyElsewhere(settledRows.records, settledRows.held, found);
      }
      setFileProblem(null);
      setExisting(stored);
      setRecords(settledRows.records);
      setHeld(settledRows.held);
      setDecisions({});
      setRuleCheck(rule);
      setRuleFailed(rule === null);
      setCodeState(codeFound);
      setPreview(buildPreview(stored, settledRows.records, settledRows.held, {}));
      setStage('preview');
    } catch {
      if (gen === previewGen.current) setExistingFailed(true);
    } finally {
      if (gen === previewGen.current) setLoading(false);
    }
  };

  // Store the import's source file against its batch (kind import_file, restricted): register, store, finish —
  // the same doors the record Files sections use. A failure here never blocks the import itself; the confirmed
  // view says the file was not stored and offers a retry from the file still held in state.
  const storeSourceFile = async (batch: string, file: File) => {
    setStoringFile(true);
    setSourceFileFailed(false);
    try {
      setStoredFile({ id: await storeImportFile(batch, file), name: file.name });
    } catch {
      setSourceFileFailed(true);
    } finally {
      setStoringFile(false);
    }
  };

  const onFile = async (file: File | null) => {
    if (!file || !partner) return;
    // Reset the derived state only (F181): clearing the input element here would wipe the just-picked file out
    // of the control, which would read "No file chosen" although the file was accepted.
    previewGen.current += 1;
    resetDerived();
    setFileName(file.name);
    setSourceFile(file);
    const gen = previewGen.current;
    const read = await readExport(file);
    // another file was picked while this one was read
    if (gen !== previewGen.current) return;
    if ('problem' in read) {
      setReadProblem(read.problem);
      return;
    }
    const all = read.rows;
    const header = all[0] ?? [];
    const rows = all.slice(1);
    setParsed({ header, rows });
    if (all.length === 0 || (all.length === 1 && header.every((h) => h.trim() === ''))) {
      setEmptyFile(true);
      setDetection({ recognised: false, columns: [], reason: 'unknown' });
      setStage('unknown');
      return;
    }
    const found = detectSignature(header);
    setDetection(found);
    if (!found.recognised) {
      setStage('unknown');
      return;
    }
    setSignature(found.signature);
    if (found.signature.kind === 'promo') {
      // The code text is recorded before the preview can run: the file has no code column.
      setStage('preview');
      return;
    }
    await runPreview(found.signature, header, rows, null);
  };

  const onReview = async () => {
    if (!signature || !parsed) return;
    if (signature.kind === 'promo' && code.trim() === '') {
      setCodeError(t('import.noCodeForFile'));
      return;
    }
    setCodeError('');
    await runPreview(signature, parsed.header, parsed.rows, signature.kind === 'promo' ? code.trim() : null);
  };

  // A code typed after Review makes the preview stale: its rows carry the code they were reviewed with, and Confirm
  // would start the batch under the new one. So a changed code asks for Review again.
  const onCode = (text: string) => {
    setCode(text);
    setCodeError('');
    if (!preview && !loading) return;
    previewGen.current += 1;
    setLoading(false);
    setPreview(null);
    setRecords([]);
    setHeld([]);
    setDecisions({});
    setRuleCheck(null);
    setRuleFailed(false);
    setCodeState(null);
    setFileProblem(null);
  };

  const onKeepDuplicate = (rowNo: number, keep: boolean) => {
    const next: PreviewDecisions = { ...decisions, [rowNo]: keep ? 'keep' : 'skip' };
    setDecisions(next);
    setPreview(buildPreview(existing, records, held, next));
  };

  const onConfirm = async () => {
    if (!partner || !signature || !preview || busy) return;
    setBusy(true);
    try {
      const batch = (await rpc('import_batch_start', {
        p_partner: partner.id,
        p_signature: signature.key,
        p_file_name: fileName,
        ...(signature.kind === 'promo' ? { p_source_promo: code.trim() } : {}),
      })) as { id?: string } | null;
      const batchId = batch?.id;
      if (!batchId) throw new Error('import_batch_start answered without a batch id');
      setBatchId(batchId);
      if (sourceFile) await storeSourceFile(batchId, sourceFile);
      const payload = toApplyPayload(preview, records, decisions);
      const done = (await rpc('import_apply', {
        p_batch: batchId,
        p_rows: payload.rows as never,
        p_held: payload.held as never,
        p_decisions: payload.decisions as never,
      })) as { counts?: PreviewCounts } | null;
      setConfirmed(done?.counts ?? preview.counts);
      toast.done(t('import.confirmed'));
      financeWrote();
      refetchAll();
      setStage('confirmed');
      // the batch just confirmed belongs in Previous imports at once, not after a reload
      void loadBatches(partner.id);
    } catch (e) {
      const { key, detail } = errorKey(e, (k) => t.has(k));
      toast.failed(t(key, { detail }));
    } finally {
      setBusy(false);
    }
  };

  const counts = (c: PreviewCounts) => (
    <ul className="flex flex-wrap gap-2" data-import-counts>
      {(
        [
          ['new', c.new],
          ['updated', c.updated],
          ['unchanged', c.unchanged],
          ['excluded', c.excluded],
          ['needsLinking', c.needs_linking],
        ] as const
      ).map(([key, n]) => (
        <li key={key}>
          <StatusChip tone={n > 0 ? (OUTCOME_TONE[key] ?? 'neutral') : 'neutral'}>
            {t(`import.${key}`)} · <span className="font-data tabular">{n}</span>
          </StatusChip>
        </li>
      ))}
    </ul>
  );

  // A changed field's label (F182): the message key when one exists, else the field's own plain name.
  const changeLabel = (field: string) => {
    const key = CHANGE_KEY[field];
    return key && t.has(`import.change.${key}`) ? t(`import.change.${key}`) : field;
  };

  // A value as shown: empty stays a dash, never a blank or a guessed 0; money and days are written the app's way
  // (1,500 · 5 Oct 2026), anything else (a number, a status, a code) as the file had it.
  const shown = (field: string, v: unknown): string => {
    if (v === null || v === undefined || v === '') return '—';
    if (MONEY_FIELDS.has(field) && typeof v === 'number') return riyals(v, locale);
    if (DATE_FIELDS.has(field) && typeof v === 'string') return formatStoredDate(v, locale) ?? v;
    return String(v);
  };
  // what the file said beside the figures: who and where on one line, then each item and each expense with its amount
  const said = (row: PastBatchRow): string[] => {
    const who = [row.customer, row.client_id, row.branch, row.salesman].filter(Boolean).join(' · ');
    const items = (row.lines ?? []).map((l) =>
      [l.product ?? l.expense_type, l.name, l.supplier, shown('amount', Number(l.amount_sar))]
        .filter(Boolean)
        .join(' · '),
    );
    return [who, ...items].filter((s) => s !== '');
  };
  const line = (field: string, v: unknown) => `${changeLabel(field)}: ${shown(field, v)}`;
  // a change reads in the direction of the language: before → after, and in Arabic before ← after
  const arrow = locale === 'ar' ? '←' : '→';

  // A reason in the person's language (import.why.*): from its code, or — for a sentence read back from a past
  // import — from the code that sentence stands for. A sentence that is none of the engine's is shown as stored.
  const word = (why: Why | null | undefined, text: string): string => {
    const w = why ?? whyOf(text);
    if (!w || !t.has(`import.why.${w.code}`)) return text;
    const values: Record<string, string> = {};
    for (const [name, v] of Object.entries(w.values ?? {})) {
      if (name === 'organisation' && locale === 'ar' && w.values?.organisation_ar)
        values.organisation = String(w.values.organisation_ar);
      else if (name === 'status') values.status = v === '' ? t('import.statusNone') : String(v);
      else if ((name === 'total' || name === 'stored' || name === 'amount') && Number.isFinite(Number(v)))
        values[name] = riyals(Number(v), locale);
      else values[name] = String(v);
    }
    if (w.fields) values.fields = w.fields.map(changeLabel).join(locale === 'ar' ? '، ' : ', ');
    return t(`import.why.${w.code}`, values);
  };
  /** A preview row's reasons, each in words, and — when the file had no creation date — which date stood in. */
  const reasonsOf = (r: PreviewRow): string[] => {
    const said = r.reasons.map((text, i) => word(r.whys[i], text));
    const note = records.find((x) => x.rowNos[0] === r.row_no)?.date_note;
    return note && r.outcome !== 'excluded' ? [...said, word(note, '')] : said;
  };

  // A needs-linking row's own values, as plain lines (F182, L14 #6): the refs first (a dash
  // where the other half is still missing), then only the values the row carries. A promo row
  // carries discount figures, not an amount; a fully-paid or provisional row says so.
  const rowValues = (r: PreviewRow): string[] => {
    const v = r.values;
    if (!v) return [];
    const lines = [line('transaction number', v.transaction_ref), line('invoice number', v.invoice_ref)];
    if (v.amount !== null) lines.push(line('amount', v.amount));
    if (v.cost !== null) lines.push(line('cost', v.cost));
    if (v.wallet_topup > 0) lines.push(line('wallet part', v.wallet_topup));
    if (v.record_date !== null) lines.push(line('date', v.record_date));
    if (v.product !== null) lines.push(line('service', v.product));
    if (v.status_text !== null) lines.push(line('status', v.status_text));
    if (v.tax_no !== null) lines.push(line('tax number', v.tax_no));
    if (v.source_promo !== null) lines.push(line('discount code', v.source_promo));
    if (r.promo_before !== null) lines.push(line('promo before', r.promo_before));
    if (r.promo_discount !== null) lines.push(line('promo discount', r.promo_discount));
    if (r.promo_after !== null) lines.push(line('promo after', r.promo_after));
    if (v.fully_paid) lines.push(t('import.fullyPaid'));
    if (v.provisional) lines.push(t('import.provisional'));
    return lines;
  };

  const anyDuplicate = !!preview?.rows.some((r) => r.duplicate);
  // The rows the exclusion list catches, added to "Left out by rule" (they are still stored on Confirm).
  const ruleCount = preview ? countRuleExcluded(preview, ruleCheck) : null;
  const ruleRows = new Set(ruleCount?.rowNos ?? []);

  /** What a preview row says: its reasons, the stored record it matched and what changes on it, or its own values. */
  const reasonCell = (r: PreviewRow) => {
    const said = reasonsOf(r).join(' · ');
    const values = r.outcome === 'needs_linking' && r.values ? rowValues(r) : null;
    return (
      <>
        {ruleRows.has(r.row_no) ? (
          <span className="mb-1 block font-medium text-warning" data-import-row-rule-excluded>
            {t('import.rowRuleExcluded')}
          </span>
        ) : null}
        {/* a dash only when the row says nothing at all, never above the record it matched */}
        {said || (r.matched || values ? null : '—')}
        {r.matched ? (
          <span className={cn('block text-xs', said && 'mt-1')}>
            <span className="block font-medium text-text">
              {t('import.matchedRow', {
                ref: r.matched.transaction_ref ?? r.matched.invoice_ref ?? '—',
              })}
            </span>
            {r.changes.map((c) => (
              <span key={c.field} className="block">
                {changeLabel(c.field)}: {shown(c.field, c.before)} {arrow} {shown(c.field, c.after)}
              </span>
            ))}
          </span>
        ) : null}
        {values ? (
          <span className={cn('block text-xs', (said || r.matched) && 'mt-1')}>
            {r.matched ? null : <span className="block font-medium text-text">{t('import.noMatchedRecord')}</span>}
            {values.map((l) => (
              <span key={l} className="block">
                {l}
              </span>
            ))}
          </span>
        ) : null}
      </>
    );
  };

  return (
    <FinanceCard id="finance-import" title={t('import.title')} data-finance-import-section>
      <div className="flex flex-col gap-4 px-4 pb-4 sm:px-5 sm:pb-5">
        {/* the three steps of the 13 Nov import boards, lit as far as this import has come */}
        <ol
          className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-base"
          aria-label={t('import.step.label')}
          data-import-steps
        >
          {(['choose', 'review', 'done'] as const).map((key, i) => {
            const at = stage === 'confirmed' ? 2 : stage === 'preview' ? 1 : 0;
            return (
              <li
                key={key}
                className={cn('flex items-center gap-1.5', i <= at ? 'font-medium text-strong' : 'text-muted')}
                aria-current={i === at ? 'step' : undefined}
                data-import-step={key}
                data-on={i <= at ? '' : undefined}
              >
                {i > 0 ? <ChevronRight className="size-4 text-muted rtl:-scale-x-100" aria-hidden="true" /> : null}
                <span
                  className={cn(
                    'inline-grid size-6 shrink-0 place-items-center rounded-pill font-data text-xs font-semibold',
                    i <= at ? 'bg-primary text-on-primary' : 'bg-pressed text-muted',
                  )}
                >
                  {i + 1}
                </span>
                {t(`import.step.${key}`)}
              </li>
            );
          })}
        </ol>
        <p className="text-base text-muted">{t('import.nothingSavedYet')}</p>

        <label className="flex min-h-11 items-center gap-3 text-base sm:min-h-0" data-import-whole-switch>
          <Switch
            checked={whole}
            disabled={busy}
            label={t('import.whole.switch')}
            onCheckedChange={(on) => {
              resetFile();
              setWhole(on);
            }}
          />
          <span aria-hidden="true">{t('import.whole.switch')}</span>
        </label>
        {whole ? <WholeCompanyImport onStage={setStage} /> : null}

        {whole ? null : (
          <>
            {/* the two labels on one line: a picked partner is two lines tall, so the boxes line up at their top */}
            <div className="grid items-start gap-3 @min-[600px]:grid-cols-2">
              <Field label={t('import.choosePartner')} className="min-w-0">
                {({ id }) => (
                  <PartnerPicker
                    id={id}
                    value={partner}
                    onChange={(p) => {
                      resetFile();
                      // The past batches belong to the picked partner: a cleared or changed partner clears them.
                      setBatches(null);
                      setBatchesFailed(false);
                      openedBatch.current = null;
                      askedPartner.current = null;
                      setOpenBatch(null);
                      setBatchRows(null);
                      setPartner(p);
                    }}
                  />
                )}
              </Field>
              <Field label={t('import.chooseFile')} className="min-w-0">
                {({ id }) => (
                  <Input
                    id={id}
                    ref={fileRef}
                    type="file"
                    accept={EXPORT_FILES}
                    disabled={!partner}
                    onChange={(e) => void onFile(e.target.files?.[0] ?? null)}
                    // the browser's own Choose file button, drawn like the app's, in the middle of the box
                    className="py-1 leading-[calc(var(--control-h)-0.6rem)] file:me-3 file:rounded-pill file:border-0 file:bg-surface file:px-3 file:font-medium file:text-strong"
                    data-import-file
                  />
                )}
              </Field>
            </div>

            {loading ? <DataState kind="loading" message={t('state.loading', { what: t('import.title') })} /> : null}

            {readProblem ? (
              <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2.5 text-base text-danger">
                {t(`partners.load.problem.${readProblem}`)}
              </p>
            ) : null}
            {stage === 'unknown' && detection && !detection.recognised ? (
              <div className="flex flex-col gap-3" data-import-unknown>
                <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2.5 text-base text-danger">
                  {emptyFile
                    ? t('import.emptyFile')
                    : detection.reason === 'binary'
                      ? t('import.binaryFile')
                      : detection.reason === 'own_report'
                        ? t('import.ownReport')
                        : t('import.unknownSignature')}
                </p>
                {!emptyFile && detection.reason === 'unknown' ? (
                  <p className="text-base text-muted">{t('import.unknownSignatureBody')}</p>
                ) : null}
                {detection.reason === 'unknown' && detection.columns.length ? (
                  <>
                    <h3 className="text-sm font-semibold text-strong">{t('import.columns')}</h3>
                    <ul className="flex flex-wrap gap-2">
                      {detection.columns.map((c, i) => (
                        <li key={`${i}:${c}`} className="max-w-full">
                          {/* a long column name wraps inside its pill, never off the card */}
                          <StatusChip
                            tone="neutral"
                            className="h-auto min-h-6 max-w-full whitespace-normal py-0.5 font-data"
                          >
                            <bdi className="[overflow-wrap:anywhere]">{c}</bdi>
                          </StatusChip>
                        </li>
                      ))}
                    </ul>
                  </>
                ) : null}
                <div>
                  <Button variant="secondary" onClick={resetFile} data-import-start-over>
                    {t('import.startOver')}
                  </Button>
                </div>
              </div>
            ) : null}

            {stage === 'preview' && signature ? (
              <div className="flex flex-col gap-4" data-import-preview>
                <p className="flex flex-wrap items-center gap-x-1.5 text-base" data-import-file-type>
                  <FileText className="size-4 shrink-0 text-muted" aria-hidden="true" />
                  <span className="text-muted">{t('import.fileType')}: </span>
                  <span className="font-medium">{t(`import.signature.${signature.key}`)}</span>
                  {fileName ? <span className="text-muted"> · </span> : null}
                  {/* the file's own name keeps its own direction, so in Arabic it never splits across the line */}
                  {fileName ? <bdi className="font-data [overflow-wrap:anywhere]">{fileName}</bdi> : null}
                </p>

                {signature.kind === 'promo' ? (
                  <div className="flex flex-wrap items-start gap-3">
                    <Field
                      label={t('import.code')}
                      error={codeError || undefined}
                      required={t('common.required')}
                      className="min-w-[12rem] flex-1"
                    >
                      {({ id, ...p }) => (
                        <Input id={id} {...p} value={code} onChange={(e) => onCode(e.target.value)} data-import-code />
                      )}
                    </Field>
                    <Button variant="primary" className="mt-6" onClick={() => void onReview()} data-import-review>
                      {t('import.review')}
                    </Button>
                  </div>
                ) : null}

                {existingFailed && !preview ? (
                  <DataState
                    kind="failed"
                    what={t('import.title')}
                    message={t('import.existingFailed')}
                    onRetry={() => void onReview()}
                    retryLabel={t('common.tryAgain')}
                  />
                ) : null}

                {fileProblem ? (
                  <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2.5 text-base text-danger">
                    {word(fileProblem.why, fileProblem.text)}
                  </p>
                ) : null}

                {preview && ruleCount ? (
                  <>
                    <ImportRuleNotes
                      check={ruleCheck}
                      checkFailed={ruleFailed}
                      count={ruleCount}
                      codeState={codeState}
                    />
                    <ImportLeavingNote leaving={preview.leaving} />
                    <ImportUndatedNote undated={preview.undated} />
                    {counts(ruleCount.counts)}
                    {/* a narrow card (a phone, or a small window beside the open drawer) reads each row as a card, the reason
                  in full under its number; a card wide enough keeps the table — by the card's width, so neither ever
                  scrolls sideways */}
                    <ul
                      className="flex flex-col overflow-hidden rounded-lg border border-border bg-raised @min-[640px]:hidden"
                      data-import-rows-phone
                    >
                      {preview.rows.map((r) => (
                        <li
                          key={r.row_no}
                          className="flex flex-col gap-1 border-b border-border px-3 py-2.5 last:border-b-0"
                        >
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                            <span className="font-data tabular text-muted">
                              {t('import.row')} {r.row_no}
                            </span>
                            <span className="font-data tabular">{r.transaction_ref ?? r.invoice_ref ?? '—'}</span>
                            <StatusChip tone={OUTCOME_TONE[OUTCOME_KEY[r.outcome]] ?? 'neutral'}>
                              {t(`import.${OUTCOME_KEY[r.outcome]}`)}
                            </StatusChip>
                            {r.duplicate ? (
                              // on a phone there is no column heading, so the box says what it keeps
                              <label className="ms-auto inline-flex items-center gap-1 text-sm">
                                <Checkbox
                                  checked={decisions[r.row_no] === 'keep'}
                                  onCheckedChange={(v) => onKeepDuplicate(r.row_no, v)}
                                  label={t('import.keep')}
                                />
                                <span aria-hidden="true">{t('import.keep')}</span>
                              </label>
                            ) : null}
                          </div>
                          <div className="text-sm text-muted">{reasonCell(r)}</div>
                        </li>
                      ))}
                    </ul>
                    <div className="hidden overflow-hidden rounded-lg border border-border bg-raised @min-[640px]:block">
                      <table className="w-full border-collapse">
                        <thead>
                          <tr className="border-b border-border bg-surface">
                            <th className={TH}>{t('import.row')}</th>
                            <th className={TH}>{t('import.reference')}</th>
                            <th className={TH}>{t('import.outcome')}</th>
                            <th className={TH}>{t('import.reason')}</th>
                            {/* the Keep column only when the file has a duplicate to keep */}
                            {anyDuplicate ? <th className={TH}>{t('import.keep')}</th> : null}
                          </tr>
                        </thead>
                        <tbody>
                          {preview.rows.map((r) => (
                            <tr key={r.row_no} className="border-b border-border last:border-b-0">
                              <td className={cn(TD, 'font-data tabular')}>{r.row_no}</td>
                              <td className={cn(TD, 'font-data tabular [overflow-wrap:anywhere]')}>
                                {r.transaction_ref ?? r.invoice_ref ?? '—'}
                              </td>
                              <td className={TD}>
                                <StatusChip tone={OUTCOME_TONE[OUTCOME_KEY[r.outcome]] ?? 'neutral'}>
                                  {t(`import.${OUTCOME_KEY[r.outcome]}`)}
                                </StatusChip>
                              </td>
                              <td className={cn(TD, 'text-muted [overflow-wrap:anywhere]')}>{reasonCell(r)}</td>
                              {anyDuplicate ? (
                                <td className={TD}>
                                  {r.duplicate ? (
                                    <Checkbox
                                      checked={decisions[r.row_no] === 'keep'}
                                      onCheckedChange={(v) => onKeepDuplicate(r.row_no, v)}
                                      label={t('import.keep')}
                                    />
                                  ) : null}
                                </td>
                              ) : null}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {preview.clashes.length ? (
                      <div className="flex flex-col gap-1" data-import-clashes>
                        <h3 className="text-sm font-semibold text-strong">{t('import.held')}</h3>
                        <ul className="flex flex-col gap-1 text-sm">
                          {preview.clashes.map((c) => (
                            <li key={c.row_no}>
                              <span className="font-data tabular">{c.row_no}</span>
                              <span className="text-muted"> · {word(c.why, c.reason)}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                    {/* the board's foot: the way out first, the one filled button last, on the end edge */}
                    <div className="flex flex-wrap justify-end gap-2">
                      <Button variant="secondary" onClick={resetFile} data-import-start-over>
                        {t('import.startOver')}
                      </Button>
                      <Button variant="primary" loading={busy} onClick={() => void onConfirm()} data-import-confirm>
                        {t('import.confirm')}
                      </Button>
                    </div>
                  </>
                ) : null}
              </div>
            ) : null}

            {stage === 'confirmed' && confirmed ? (
              <div
                className="flex flex-col gap-3 rounded-lg border border-success/30 bg-success-soft p-4"
                role="status"
                data-import-confirmed
              >
                <p className="flex items-center gap-3 font-display text-lg font-semibold text-strong">
                  <span
                    aria-hidden="true"
                    className="inline-grid size-10 shrink-0 place-items-center rounded-pill bg-raised text-success"
                  >
                    <Check className="size-5" />
                  </span>
                  {t('import.confirmed')}
                </p>
                {counts(confirmed)}
                {storedFile ? (
                  <p className="flex flex-wrap items-center gap-2 text-sm" data-import-source-file>
                    <span className="text-muted">{t('import.sourceFile')}: </span>
                    <bdi className="font-data [overflow-wrap:anywhere]">{storedFile.name}</bdi>
                    <a
                      href={recordFileDownloadUrl(storedFile.id, locale)}
                      target="_blank"
                      rel="noreferrer"
                      className={buttonVariants({ size: 'xs' })}
                      data-import-source-download
                    >
                      {t('record.files.download')}
                    </a>
                    <FileLinkButton fileId={storedFile.id} />
                  </p>
                ) : sourceFileFailed ? (
                  <p className="flex flex-wrap items-center gap-2 text-sm" data-import-source-file-failed role="alert">
                    <span className="text-danger">{t('import.sourceFileFailed')}</span>
                    {batchId && sourceFile ? (
                      <Button
                        size="xs"
                        loading={storingFile}
                        onClick={() => void storeSourceFile(batchId, sourceFile)}
                        data-import-source-retry
                      >
                        {t('common.tryAgain')}
                      </Button>
                    ) : null}
                  </p>
                ) : null}
                <div>
                  <Button variant="secondary" onClick={resetFile} data-import-start-over>
                    {t('import.startOver')}
                  </Button>
                </div>
              </div>
            ) : null}

            {partner ? (
              <div className="flex flex-col gap-2" data-import-past>
                <h3 className="font-display text-base font-semibold text-strong">{t('import.pastTitle')}</h3>
                {batchesFailed ? (
                  <p role="alert" className="text-sm text-danger">
                    {t('import.pastFailed')}{' '}
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setBatchesFailed(false);
                        void loadBatches(partner.id);
                      }}
                    >
                      {t('common.tryAgain')}
                    </Button>
                  </p>
                ) : null}
                {batches === null && !batchesFailed ? (
                  <p className="text-sm text-muted">{t('state.loading', { what: t('import.pastTitle') })}</p>
                ) : null}
                {batches?.length === 0 ? <p className="text-sm text-muted">{t('import.pastNone')}</p> : null}
                {batches?.map((batch) => (
                  <div key={batch.id} className="rounded-lg border border-border bg-raised p-1" data-import-past-batch>
                    {/* the file's name on its own line (it wraps, never runs off a phone), when and who under it */}
                    <button
                      type="button"
                      onClick={() => void toggleBatch(batch)}
                      aria-expanded={openBatch === batch.id}
                      className="flex min-h-11 w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-start text-sm hover:bg-surface focus-visible:outline-2 focus-visible:outline-focus"
                    >
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="font-data font-medium [overflow-wrap:anywhere]">{batch.file_name}</span>
                        <span className="text-muted">
                          {formatDate(batch.created_at, locale)} ·{' '}
                          {batch.status === 'confirmed' ? t('import.confirmed') : t('import.pastDraft')}
                          {batch.created_by_name ? ` · ${batch.created_by_name}` : ''}
                        </span>
                      </span>
                      <ChevronDown
                        className={cn(
                          'size-4 shrink-0 text-muted transition-transform',
                          openBatch === batch.id && 'rotate-180',
                        )}
                        aria-hidden="true"
                      />
                    </button>
                    {openBatch === batch.id ? (
                      <div className="flex flex-col gap-2 px-2.5 pb-2 pt-1 text-sm">
                        <p className="text-muted">
                          {t(`import.signature.${batch.signature}`)}
                          {batch.source_promo ? ` · ${batch.source_promo}` : ''}
                        </p>
                        {counts(batch.counts)}
                        {batch.problems.length > 0 ? (
                          <div>
                            <p className="font-medium">{t('import.held')}</p>
                            <ul className="list-disc ps-5 text-muted">
                              {batch.problems.map((p) => (
                                <li key={p.row_no}>
                                  {t('import.row')} {p.row_no}: {word(null, p.reason)}
                                </li>
                              ))}
                            </ul>
                          </div>
                        ) : null}
                        {batch.source_file_id ? (
                          <p className="flex flex-wrap items-center gap-3">
                            <span className="text-muted">{t('import.sourceFile')}:</span>
                            <a
                              href={recordFileDownloadUrl(batch.source_file_id!, locale)}
                              target="_blank"
                              rel="noreferrer"
                              className={buttonVariants({ variant: 'ghost', size: 'sm' })}
                            >
                              {t('record.files.download')}
                            </a>
                            <FileLinkButton fileId={batch.source_file_id} size="sm" />
                          </p>
                        ) : null}
                        {batchRowsFailed ? (
                          <p role="alert" className="text-sm text-danger">
                            {t('import.pastRowsFailed')}
                          </p>
                        ) : null}
                        {batchRows === null && !batchRowsFailed ? (
                          <p className="text-sm text-muted">{t('state.loading', { what: t('import.pastRows') })}</p>
                        ) : null}
                        {batchRows && batchRows.length > 0 ? (
                          <div>
                            <p className="font-medium">{t('import.pastRows')}</p>
                            <div className="mt-1">
                              <table className="w-full text-sm">
                                <thead>
                                  <tr className="border-b border-border text-muted">
                                    <th className="px-2 py-1 text-start font-medium">{t('import.reference')}</th>
                                    <th className="px-2 py-1 text-start font-medium">{t('import.pastDate')}</th>
                                    <th className="px-2 py-1 text-end font-medium">{t('import.pastAmount')}</th>
                                    <th className="px-2 py-1 text-start font-medium">{t('import.pastStatus')}</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {batchRows.map((row, i) => (
                                    <tr
                                      key={`${row.transaction_ref ?? row.invoice_ref ?? i}`}
                                      className="border-b border-border last:border-b-0"
                                    >
                                      <td className="px-2 py-1 font-data tabular [overflow-wrap:anywhere]">
                                        {row.transaction_ref ?? row.invoice_ref ?? '—'}
                                        {said(row).map((s, k) => (
                                          <bdi key={k} className="block font-sans text-xs text-muted" data-import-said>
                                            {s}
                                          </bdi>
                                        ))}
                                      </td>
                                      <td className="whitespace-nowrap px-2 py-1">{shown('date', row.record_date)}</td>
                                      <td className="px-2 py-1 text-end font-data tabular">
                                        {shown('amount', row.amount_sar === null ? null : Number(row.amount_sar))}
                                      </td>
                                      <td className="px-2 py-1 [overflow-wrap:anywhere]">{row.status_text ?? '—'}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : null}
          </>
        )}
      </div>
    </FinanceCard>
  );
}
