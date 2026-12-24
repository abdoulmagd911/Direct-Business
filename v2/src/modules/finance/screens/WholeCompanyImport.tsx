'use client';
import { FileText } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { refetchAll } from '@/core/commands/refetch';
import { rpc } from '@/core/db/rpc';
import { errorKey } from '@/core/db/words';
import { formatMoney } from '@/core/i18n/format';
import {
  confirmAll,
  detectSignature,
  normaliseFile,
  parseCsv,
  planAll,
  routeRows,
  splitByOrganisation,
  totalsOf,
  type Ask,
  type HeldRow,
  type OrganisationPlan,
  type PreviewCounts,
  type Signature,
  type WholeResult,
} from '@/modules/imports';
import { Button } from '@/ui/Button';
import { StatusChip, type Tone } from '@/ui/Chip';
import { DataState } from '@/ui/DataState';
import { Field } from '@/ui/Field';
import { Input } from '@/ui/Input';
import { financeWrote } from '../use-reads';
import { ImportLeavingNote, ImportUndatedNote } from './ImportRuleNotes';
import { storeImportFile } from './store-import-file';

type Stage = 'pick' | 'preview' | 'confirmed';
type Read = { signature: Signature; plans: OrganisationPlan[]; unplaced: HeldRow[]; held: HeldRow[] };

const ask: Ask = (name, args) => rpc(name as never, args as never) as Promise<unknown>;

const COUNTS: readonly [keyof PreviewCounts, string, Tone][] = [
  ['new', 'new', 'success'],
  ['updated', 'updated', 'info'],
  ['needs_linking', 'needsLinking', 'warning'],
  ['unchanged', 'unchanged', 'neutral'],
  ['excluded', 'excluded', 'neutral'],
];

/**
 * A file of the whole company (V548): each row goes to its organisation, and each organisation's rows are read and
 * confirmed as its own import. Shown before Confirm: what each organisation gets, and every row that has none, with why.
 */
export function WholeCompanyImport({ onStage }: { onStage: (stage: Stage) => void }) {
  const t = useTranslations();
  const locale = useLocale() as 'en' | 'ar';
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [read, setRead] = useState<Read | null>(null);
  const [done, setDone] = useState<number | null>(null);
  const [result, setResult] = useState<WholeResult | null>(null);
  const [fileKept, setFileKept] = useState(true);
  // a Start over, or a newer file, supersedes a read still on its way
  const gen = useRef(0);
  useEffect(
    () => () => {
      gen.current += 1;
    },
    [],
  );

  const clear = () => {
    gen.current += 1;
    setProblem(null);
    setLoading(false);
    setFailed(false);
    setRead(null);
    setDone(null);
    setResult(null);
    setFileKept(true);
    onStage('pick');
  };
  const startOver = () => {
    if (fileRef.current) fileRef.current.value = '';
    setFile(null);
    clear();
  };

  const onFile = async (picked: File | null) => {
    if (!picked) return;
    clear();
    setFile(picked);
    const mine = gen.current;
    setLoading(true);
    try {
      const all = parseCsv(await picked.text());
      if (mine !== gen.current) return;
      const found = detectSignature(all[0] ?? []);
      if (!found.recognised) {
        setProblem(all.length < 2 ? t('import.emptyFile') : t('import.unknownSignature'));
        return;
      }
      if (found.signature.kind === 'promo') {
        setProblem(t('import.whole.promo'));
        return;
      }
      const norm = normaliseFile(found.signature.key, all[0]!, all.slice(1));
      const split = splitByOrganisation(
        norm.records,
        norm.held,
        await ask('import_route', { p_rows: routeRows(norm.records, norm.held) }),
      );
      if (split === null) throw new Error('import_route');
      const plans = await planAll(ask, split);
      if (mine !== gen.current) return;
      setRead({ signature: found.signature, plans, unplaced: split.unplaced, held: split.held });
      onStage('preview');
    } catch {
      // nothing is shown by guess: a read that failed is said, with the way to ask again
      if (mine === gen.current) setFailed(true);
    } finally {
      if (mine === gen.current) setLoading(false);
    }
  };

  const onConfirm = async () => {
    if (!read || !file || done !== null) return;
    setDone(0);
    const out = await confirmAll(
      ask,
      read.plans,
      { signature: read.signature.key, name: file.name },
      {
        started: async (batch) => {
          try {
            await storeImportFile(batch, file);
          } catch {
            setFileKept(false);
          }
        },
        progress: setDone,
      },
    );
    setResult(out);
    setDone(null);
    financeWrote();
    refetchAll();
    onStage('confirmed');
  };

  const riyals = (n: number) => formatMoney(n, locale, Number.isInteger(n) ? 0 : 2);
  const name = (o: { name_en: string; name_ar: string }) => (locale === 'ar' ? o.name_ar : o.name_en);
  const word = (h: HeldRow): string => {
    if (!h.why || !t.has(`import.why.${h.why.code}`)) return h.reason;
    const { organisation_ar, ...values } = { ...(h.why.values ?? {}) } as Record<string, string | number | undefined>;
    if (locale === 'ar' && organisation_ar) values.organisation = organisation_ar;
    if (values.status === '') values.status = t('import.statusNone');
    return t(`import.why.${h.why.code}`, values as Record<string, string>);
  };
  /** Held rows by what is said of them: one line for each reason, with how many rows and which come first. */
  const reasons = (rows: HeldRow[]) => {
    const by = new Map<string, number[]>();
    for (const h of rows) by.set(word(h), [...(by.get(word(h)) ?? []), h.row_no]);
    return (
      <ul className="flex flex-col gap-1 text-sm text-muted">
        {[...by].map(([said, nos]) => (
          <li key={said} className="[overflow-wrap:anywhere]">
            {said} · {t('import.whole.rows')}{' '}
            <bdi className="font-data tabular">
              {nos.slice(0, 5).join(', ')}
              {nos.length > 5 ? ` … (${nos.length})` : ''}
            </bdi>
          </li>
        ))}
      </ul>
    );
  };
  const totals = read ? totalsOf(read.plans) : null;
  const money =
    read?.signature.key === 'invoice_export' ? 'revenue' : read?.signature.kind === 'expense' ? 'cost' : null;

  return (
    <div className="flex flex-col gap-4" data-import-whole>
      <p className="text-base text-muted">{t('import.whole.body')}</p>
      <Field label={t('import.chooseFile')} className="min-w-0">
        {({ id }) => (
          <Input
            id={id}
            ref={fileRef}
            type="file"
            accept=".csv,text/csv"
            disabled={done !== null}
            onChange={(e) => void onFile(e.target.files?.[0] ?? null)}
            className="py-1 leading-[calc(var(--control-h)-0.6rem)] file:me-3 file:rounded-pill file:border-0 file:bg-surface file:px-3 file:font-medium file:text-strong"
            data-import-whole-file
          />
        )}
      </Field>

      {loading ? <DataState kind="loading" message={t('state.loading', { what: t('import.title') })} /> : null}
      {failed ? (
        <DataState
          kind="failed"
          what={t('import.title')}
          message={t('import.existingFailed')}
          onRetry={() => void onFile(file)}
          retryLabel={t('common.tryAgain')}
        />
      ) : null}
      {problem ? (
        <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2.5 text-base text-danger">
          {problem}
        </p>
      ) : null}

      {read && totals && !result ? (
        <>
          <p className="flex flex-wrap items-center gap-x-1.5 text-base">
            <FileText className="size-4 shrink-0 text-muted" aria-hidden="true" />
            <span className="font-medium">{t(`import.signature.${read.signature.key}`)}</span>
          </p>
          <ImportLeavingNote leaving={totals.leaving} />
          <ImportUndatedNote undated={totals.undated} />
          {read.plans.length === 0 ? (
            <p className="text-base">{t('import.whole.nobody')}</p>
          ) : (
            <ul
              className="flex flex-col overflow-hidden rounded-lg border border-border bg-raised"
              data-import-whole-plans
            >
              {read.plans.map((p) => (
                <li
                  key={p.organisation.id}
                  className="flex flex-col gap-1.5 border-b border-border px-3 py-2.5 last:border-b-0"
                  data-import-whole-organisation
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                    <bdi className="font-medium text-strong [overflow-wrap:anywhere]">{name(p.organisation)}</bdi>
                    {money ? (
                      <span className="text-sm">
                        <span className="text-muted">{t(`import.whole.${money}`)} </span>
                        <bdi className="font-data tabular">{riyals(p[money])}</bdi>
                      </span>
                    ) : null}
                  </div>
                  <ul className="flex flex-wrap gap-2">
                    {COUNTS.filter(([key]) => p.count.counts[key] > 0).map(([key, label, tone]) => (
                      <li key={key}>
                        <StatusChip tone={tone}>
                          {t(`import.${label}`)} · <span className="font-data tabular">{p.count.counts[key]}</span>
                        </StatusChip>
                      </li>
                    ))}
                  </ul>
                  {p.excluded ? <p className="text-sm text-warning">{t('import.whole.excluded')}</p> : null}
                  {p.preview.problems.length > 0 ? reasons(p.preview.problems) : null}
                </li>
              ))}
            </ul>
          )}
          {read.unplaced.length > 0 ? (
            <div
              role="alert"
              className="flex flex-col gap-1 rounded-lg bg-warning-soft px-3 py-2.5"
              data-import-whole-unplaced={read.unplaced.length}
            >
              <p className="text-base font-medium text-warning">
                {t('import.whole.unplaced', { count: read.unplaced.length })}
              </p>
              {reasons(read.unplaced)}
            </div>
          ) : null}
          {read.held.length > 0 ? (
            <div className="flex flex-col gap-1">
              <p className="text-base font-medium">{t('import.whole.held', { count: read.held.length })}</p>
              {reasons(read.held)}
            </div>
          ) : null}
          <div className="flex flex-wrap items-center justify-end gap-2">
            {done !== null ? (
              <span role="status" className="text-sm text-muted">
                {t('import.whole.progress', { done, total: read.plans.length })}
              </span>
            ) : null}
            <Button variant="secondary" disabled={done !== null} onClick={startOver} data-import-start-over>
              {t('import.startOver')}
            </Button>
            {read.plans.length > 0 ? (
              <Button
                variant="primary"
                loading={done !== null}
                onClick={() => void onConfirm()}
                data-import-whole-confirm
              >
                {t('import.confirm')}
              </Button>
            ) : null}
          </div>
        </>
      ) : null}

      {result ? (
        <div className="flex flex-col gap-3" data-import-whole-confirmed>
          <p role="status" className="rounded-lg bg-success-soft p-4 font-display text-lg font-semibold text-strong">
            {t('import.whole.confirmed', { count: result.done.length })}
          </p>
          {result.failed.length > 0 ? (
            <div
              role="alert"
              className="flex flex-col gap-1 rounded-lg bg-danger-soft px-3 py-2.5 text-base text-danger"
            >
              {result.failed.map((f) => {
                const { key, detail } = errorKey(f.error, (k) => t.has(k));
                return (
                  <p key={f.organisation.id}>
                    {t('import.whole.failed', { organisation: name(f.organisation), reason: t(key, { detail }) })}
                  </p>
                );
              })}
              <p>{t('import.whole.again')}</p>
            </div>
          ) : null}
          {fileKept ? null : (
            <p role="alert" className="text-sm text-danger">
              {t('import.sourceFileFailed')}
            </p>
          )}
          <div>
            <Button variant="secondary" onClick={startOver} data-import-start-over>
              {t('import.startOver')}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
