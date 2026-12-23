'use client';
import { Undo2 } from 'lucide-react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { commandFinished, commandStarted, refetchAll } from '@/core/commands/refetch';
import { undoRequest } from '@/core/commands/undo';
import { DbError } from '@/core/db/errors';
import { rpc } from '@/core/db/rpc';
import { formatNumber } from '@/core/i18n/format';
import { errorKey } from '@/core/db/words';
import { nameOf as personName, type OrgPerson } from '@/modules/org/types';
import { Button } from '@/ui/Button';
import { buttonVariants } from '@/ui/button-variants';
import { StatusChip, type Tone } from '@/ui/Chip';
import { Checkbox } from '@/ui/Checkbox';
import { cn } from '@/ui/cn';
import { DataState } from '@/ui/DataState';
import { Field } from '@/ui/Field';
import { Input } from '@/ui/Input';
import { Select } from '@/ui/Select';
import { toast } from '@/ui/Toast';
import { markPartnersChanged } from '../list/freshness';
import { MANY, guessColumns, headingRow, readHeading, targetsOf, type Target } from '../load/columns';
import {
  groupsOf,
  loadParts,
  startOf,
  type Outcome,
  type PartAnswer,
  type PlanRow,
  type Progress,
  type Ref,
} from '../load/parts';
import { readFile, type FileProblem, type Sheet } from '../load/read-file';
import { buildRows, finder, kindOf, type Choice, type LoadRow } from '../load/rows';
import { SIDE_ROUTE, nameOf, type ListEntry, type Side } from '../types';

const MAX_ROWS = 5000;
const NONE = 'none';
const PAGE = 100;

type View = 'all' | 'look' | 'like' | 'new' | 'add' | 'held' | 'bad' | 'notes';
const TONE: Record<Outcome, Tone> = {
  new: 'success',
  join: 'success',
  add: 'info',
  held: 'neutral',
  look: 'warning',
  bad: 'danger',
  skip: 'neutral',
};

const card = 'flex flex-col gap-4 rounded-xl border border-border bg-raised p-5 max-sm:p-4';

/**
 * Load from a file: choose it, match its columns, see what each row would do, load. The database makes the preview
 * and the load with one function (partner.import_plan), so this screen decides nothing about repeats — it shows them,
 * and asks a person where two organisations hold one number.
 */
export function LoadFromFile({
  side,
  meId,
  mayAssign,
  people,
  types,
}: {
  side: Side;
  meId: string;
  mayAssign: boolean;
  people: OrgPerson[];
  types: ListEntry[];
}) {
  const t = useTranslations();
  const locale = useLocale() as 'en' | 'ar';
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState('');
  const [reading, setReading] = useState(false);
  const [problem, setProblem] = useState<FileProblem | null>(null);
  const [sheets, setSheets] = useState<Sheet[]>([]);
  const [sheet, setSheet] = useState(0);
  const [bare, setBare] = useState(false);
  const [columns, setColumns] = useState<(Target | null)[]>([]);
  const [type, setType] = useState('');
  const [owner, setOwner] = useState(meId);
  const [status, setStatus] = useState(NONE);
  const [plan, setPlan] = useState<PlanRow[] | null>(null);
  const [choices, setChoices] = useState<Record<number, Choice>>({});
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState('');
  const [view, setView] = useState<View>('all');
  const [shown, setShown] = useState(PAGE);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [total, setTotal] = useState(0);
  const [running, setRunning] = useState(false);
  const [undoing, setUndoing] = useState(false);
  const [undone, setUndone] = useState(false);
  /** The check last asked for: an answer that comes back after a newer question is dropped. */
  const asked = useRef(0);

  const look = useMemo(
    () => ({
      type: finder(
        types,
        (x) => [x.key, x.name_en, x.name_ar],
        (x) => x.key,
      ),
      owner: finder(
        people,
        (p) => [p.full_name_en, p.full_name_ar, p.display_name_en, p.display_name_ar],
        (p) => p.id,
      ),
    }),
    [types, people],
  );
  const targets = useMemo(() => targetsOf(side).filter((x) => x !== 'owner' || mayAssign), [side, mayAssign]);

  const rows = sheets[sheet]?.rows;
  const headed = useMemo(() => (rows ? headingRow(rows) : 0), [rows]);
  /** No heading was recognised: the first row may be an organisation itself, which only the person can say. */
  const unsure = useMemo(() => !!rows && !(rows[headed] ?? []).some((c) => readHeading(c)), [rows, headed]);
  const top = bare && unsure ? headed - 1 : headed;
  const headings = useMemo(() => {
    if (!rows) return [];
    const width = rows.reduce((n, r) => Math.max(n, r.length), 0);
    return Array.from({ length: width }, (_, i) =>
      (top < headed ? '' : (rows[top]?.[i] ?? '')).replace(/\s+/g, ' ').trim(),
    );
  }, [rows, top, headed]);
  const body = useMemo(() => rows?.slice(top + 1) ?? [], [rows, top]);
  const samples = useMemo(
    () =>
      headings.map((_, i) =>
        body
          .map((r) => (r[i] ?? '').replace(/\s+/g, ' ').trim())
          .filter(Boolean)
          .slice(0, 2)
          .join(' · '),
      ),
    [headings, body],
  );
  const built = useMemo(() => buildRows(body, columns, side, look, top + 2), [body, columns, side, look, top]);

  const failure = useCallback(
    (e: unknown) => {
      const { key, detail } = errorKey(e, (k) => t.has(k));
      return t(key, { detail });
    },
    [t],
  );

  const clearPreview = () => {
    asked.current++;
    setPlan(null);
    setChoices({});
    setChecking(false);
    setError('');
    setView('all');
    setShown(PAGE);
  };
  const openSheet = (list: Sheet[], n: number) => {
    clearPreview();
    setSheet(n);
    setBare(false);
    const all = list[n]!.rows;
    const at = headingRow(all);
    const width = all.reduce((m, r) => Math.max(m, r.length), 0);
    const names = Array.from({ length: width }, (_, i) => all[at]?.[i] ?? '');
    const guessed = guessColumns(names, all.slice(at + 1), side, (target, value) =>
      target === 'type' ? !!look.type(value) : target === 'owner' ? !!look.owner(value) : !!kindOf(value),
    );
    setColumns(guessed.map((g) => (g && targets.includes(g) ? g : null)));
  };
  const reset = () => {
    clearPreview();
    setSheets([]);
    setSheet(0);
    setFileName('');
    setProblem(null);
    setProgress(null);
    setUndone(false);
    if (fileRef.current) fileRef.current.value = '';
  };
  const onFile = async (file: File | undefined) => {
    if (!file) return;
    clearPreview();
    setSheets([]);
    setProblem(null);
    setProgress(null);
    setUndone(false);
    setFileName(file.name);
    setReading(true);
    const answer = await file
      .arrayBuffer()
      .then((b) => readFile(new Uint8Array(b)))
      .catch(() => ({ problem: 'broken' as const }));
    setReading(false);
    if ('problem' in answer) setProblem(answer.problem);
    else {
      setSheets(answer.sheets);
      openSheet(answer.sheets, 0);
    }
  };

  const named = columns.some(
    (c) => c === 'trade_name_en' || c === 'trade_name_ar' || c === 'official_name_en' || c === 'official_name_ar',
  );
  const withChoices = (list: LoadRow[], c: Record<number, Choice>) =>
    list.map((r) => (c[r.row] ? { ...r, choice: c[r.row] } : r));

  const check = async (c: Record<number, Choice>) => {
    const mine = ++asked.current;
    setChecking(true);
    setError('');
    try {
      const answer = (await rpc(
        'partner_import_check',
        { p_side: side, p_rows: withChoices(built.rows, c) as never },
        { retry: true },
      )) as unknown as PlanRow[];
      if (mine === asked.current) setPlan(answer);
    } catch (e) {
      if (mine === asked.current) setError(failure(e));
    } finally {
      if (mine === asked.current) setChecking(false);
    }
  };
  const choose = (which: number[], choice: Choice | null) => {
    const next = { ...choices };
    for (const r of which) {
      if (choice) next[r] = choice;
      else delete next[r];
    }
    setChoices(next);
    void check(next);
  };

  // leaving the page half-way would stop the load: the browser asks first
  useEffect(() => {
    if (!running) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [running]);

  const run = async (from: Progress) => {
    setRunning(true);
    setError('');
    setProgress(from);
    commandStarted();
    try {
      const end = await loadParts(
        from,
        async (key, part) =>
          (await rpc('partner_import', {
            p_request: {
              side,
              file: fileName,
              type,
              ...(mayAssign ? { owner_id: owner } : {}),
              ...(status !== NONE ? { status } : {}),
              key,
              ...(part ? { rows: part } : {}),
            } as never,
          })) as unknown as PartAnswer | null,
        {
          step: setProgress,
          refusal: (e) => e instanceof DbError && e.kind !== 'Unavailable' && e.kind !== 'PermissionDenied',
        },
      );
      toast.done(t('partners.load.done', { count: end.created }));
    } catch (e) {
      setError(failure(e));
    } finally {
      commandFinished();
      setRunning(false);
      markPartnersChanged();
      refetchAll();
    }
  };
  const load = () => {
    const groups = groupsOf(withChoices(built.rows, choices), plan!);
    setTotal(groups.length);
    void run(startOf(groups));
  };
  const undoAll = async () => {
    if (!progress) return;
    setUndoing(true);
    setError('');
    commandStarted();
    let left = progress.requests;
    try {
      // the last part first: a later part may have added to what an earlier one made
      while (left.length) {
        await undoRequest(left[left.length - 1]!);
        left = left.slice(0, -1);
        setProgress((p) => (p ? { ...p, requests: left } : p));
      }
      setUndone(true);
      toast.done(t('activity.undone'));
    } catch (e) {
      setError(failure(e));
    } finally {
      commandFinished();
      setUndoing(false);
      markPartnersChanged();
      refetchAll();
    }
  };

  const facts = useMemo(() => {
    const byRow = new Map(built.rows.map((r) => [r.row, r]));
    const orgs = new Set<number>();
    const counts: Record<View, number> = { all: 0, look: 0, like: 0, new: 0, add: 0, held: 0, bad: 0, notes: 0 };
    for (const p of plan ?? []) {
      counts.all++;
      if (p.outcome === 'new') counts.new++;
      if (p.outcome === 'add') counts.add++;
      if (p.outcome === 'held') counts.held++;
      if (p.outcome === 'bad') counts.bad++;
      if (clashes(p)) counts.look++;
      else if (alike(p, choices)) counts.like++;
      if (built.notes.has(p.row)) counts.notes++;
      if (p.outcome === 'new' || p.outcome === 'add' || p.outcome === 'join') orgs.add(p.org);
    }
    return { byRow, counts, orgs: orgs.size };
  }, [plan, built, choices]);
  const listed = useMemo(
    () =>
      (plan ?? []).filter((p) =>
        view === 'all'
          ? true
          : view === 'look'
            ? clashes(p)
            : view === 'like'
              ? !clashes(p) && alike(p, choices)
              : view === 'notes'
                ? built.notes.has(p.row)
                : view === 'new'
                  ? p.outcome === 'new' || p.outcome === 'join'
                  : p.outcome === view,
      ),
    [plan, view, choices, built],
  );

  const targetWord = (x: Target) =>
    x === 'owner' && side !== 'client' ? t('partners.relationshipOwner') : t(`partners.load.target.${x}`);
  /** Rows the plan itself leaves out: still to decide, cannot load, or left out by a person. */
  const leftOut = (plan ?? []).filter(
    (p) => p.outcome === 'look' || p.outcome === 'bad' || p.outcome === 'skip',
  ).length;
  const locked = running || undoing;

  return (
    <div className="flex flex-col gap-4" data-load-from-file>
      <section className={card}>
        <Field label={t('partners.load.file')} className="max-w-xl">
          {({ id }) => (
            <Input
              id={id}
              ref={fileRef}
              type="file"
              accept=".xlsx,.xlsm,.csv,.tsv,.txt,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              disabled={locked}
              // the same file, changed and chosen again, is read again
              onClick={(e) => {
                e.currentTarget.value = '';
              }}
              onChange={(e) => void onFile(e.target.files?.[0])}
              className="py-1 leading-[calc(var(--control-h)-0.6rem)] file:me-3 file:rounded-pill file:border-0 file:bg-surface file:px-3 file:font-medium file:text-strong"
              data-load-file
            />
          )}
        </Field>
        {sheets.length && !reading ? (
          <p className="text-base text-muted" data-load-count>
            {t('partners.load.rows', { count: built.rows.length })}
          </p>
        ) : null}
        {reading ? <DataState kind="loading" message={t('common.loading')} /> : null}
        {problem ? <Wrong>{t(`partners.load.problem.${problem}`)}</Wrong> : null}
        {sheets.length > 1 ? (
          <Field label={t('partners.load.sheet')} className="max-w-xs">
            {(p) => (
              <Select
                {...p}
                value={String(sheet)}
                disabled={locked || !!progress}
                onValueChange={(v) => openSheet(sheets, +v)}
                options={sheets.map((s, i) => ({ value: String(i), label: s.name || String(i + 1) }))}
              />
            )}
          </Field>
        ) : null}
      </section>

      {sheets.length && !progress ? (
        <section className={card} aria-labelledby="load-columns">
          <h2 id="load-columns" className="text-lg font-semibold text-strong">
            {t('partners.load.columns')}
          </h2>
          {unsure ? (
            <label className="flex min-h-11 items-center gap-2 text-base" data-load-no-headings>
              <Checkbox
                checked={bare}
                onCheckedChange={(v) => {
                  clearPreview();
                  setBare(v);
                }}
                label={t('partners.load.noHeadings')}
              />
              {t('partners.load.noHeadings')}
            </label>
          ) : null}
          <ul className="grid gap-x-6 gap-y-3 md:grid-cols-2" data-load-columns>
            {headings.map((h, i) =>
              h || samples[i] ? (
                <li key={i} className="grid items-center gap-x-3 gap-y-1.5 sm:grid-cols-2">
                  <span className="min-w-0">
                    <span className="block font-medium text-strong [overflow-wrap:anywhere]">
                      <bdi>{h || t('partners.load.noHeading', { number: i + 1 })}</bdi>
                    </span>
                    <span className="block truncate text-sm text-muted">
                      <bdi>{samples[i]}</bdi>
                    </span>
                  </span>
                  <Select
                    aria-label={t('partners.load.fieldFor', { heading: h || String(i + 1) })}
                    value={columns[i] ?? NONE}
                    onValueChange={(v) => {
                      clearPreview();
                      const pick = v === NONE ? null : (v as Target);
                      // a field read from one column only moves here from where it was
                      setColumns(
                        columns.map((c, j) => (j === i ? pick : pick && c === pick && !MANY.includes(pick) ? null : c)),
                      );
                    }}
                    options={[
                      { value: NONE, label: t('partners.load.notLoaded') },
                      ...targets.map((x) => ({ value: x, label: targetWord(x) })),
                    ]}
                    className={cn('w-full', !columns[i] && 'text-muted')}
                  />
                </li>
              ) : null,
            )}
          </ul>
          {!named ? <Wrong>{t('partners.load.needName')}</Wrong> : null}
          {built.rows.length > MAX_ROWS ? <Wrong>{t('partners.load.tooMany', { count: MAX_ROWS })}</Wrong> : null}
          <div className="grid gap-4 border-t border-border pt-4 sm:grid-cols-3">
            <Field label={t('partners.load.typeFor')} required={t('common.required')}>
              {(p) => (
                <Select
                  {...p}
                  value={type}
                  placeholder={t('partners.chooseType')}
                  onValueChange={setType}
                  options={types.map((x) => ({ value: x.key, label: nameOf(x, locale) }))}
                />
              )}
            </Field>
            {mayAssign ? (
              <Field label={side === 'client' ? t('partners.accountManager') : t('partners.relationshipOwner')}>
                {(p) => (
                  <Select
                    {...p}
                    value={owner}
                    onValueChange={setOwner}
                    options={people.map((x) => ({ value: x.id, label: personName(x, locale) }))}
                  />
                )}
              </Field>
            ) : null}
            <Field label={t('partners.columns.status')}>
              {(p) => (
                <Select
                  {...p}
                  value={status}
                  onValueChange={setStatus}
                  options={[NONE, 'prospect', 'active'].map((s) => ({ value: s, label: t(`partners.status.${s}`) }))}
                />
              )}
            </Field>
          </div>
          {!plan ? (
            <div>
              <Button
                variant="primary"
                loading={checking}
                disabled={!named || !built.rows.length || built.rows.length > MAX_ROWS}
                onClick={() => void check(choices)}
                data-load-preview
              >
                {t('partners.load.preview')}
              </Button>
            </div>
          ) : null}
          {error && !plan ? <Wrong>{error}</Wrong> : null}
        </section>
      ) : null}

      {plan && !progress ? (
        <section className={card} aria-labelledby="load-preview" aria-busy={checking} data-load-plan>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="load-preview" className="text-lg font-semibold text-strong">
              {t('partners.load.previewTitle')}
            </h2>
            <Button
              variant="primary"
              disabled={!type || !facts.orgs || checking || !!error}
              onClick={load}
              data-load-start
            >
              {t('partners.load.start', { count: facts.orgs })}
            </Button>
          </div>
          {!type ? <Wrong>{t('partners.load.needType')}</Wrong> : null}
          {error ? (
            <Wrong>
              {error}{' '}
              <button type="button" className="font-semibold underline" onClick={() => void check(choices)}>
                {t('common.tryAgain')}
              </button>
            </Wrong>
          ) : null}
          <div className="flex flex-wrap gap-2" role="group" aria-label={t('common.filter')} data-load-views>
            {(['all', 'look', 'like', 'new', 'add', 'held', 'bad', 'notes'] as const).map((v) =>
              v === 'all' || facts.counts[v] ? (
                <button
                  key={v}
                  type="button"
                  aria-pressed={view === v}
                  onClick={() => {
                    setView(v);
                    setShown(PAGE);
                  }}
                  data-load-view={v}
                  className={cn(
                    'inline-flex h-[34px] items-center gap-1.5 whitespace-nowrap rounded-pill border px-3.5 text-sm font-medium max-sm:h-11 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
                    view === v ? 'border-sel bg-surface text-strong' : 'border-border-strong bg-raised text-text',
                  )}
                >
                  {t(`partners.load.view.${v}`)}{' '}
                  <span className="font-data">{formatNumber(facts.counts[v], locale)}</span>
                </button>
              ) : null,
            )}
          </div>
          {view === 'look' && facts.counts.look > 1 ? (
            <div className="flex flex-wrap items-center gap-2" data-load-choose-all>
              <span className="text-sm text-muted">{t('partners.load.chooseAll')}</span>
              {([null, 'same', 'separate'] as const).map((c) => (
                <Button
                  key={c ?? NONE}
                  size="sm"
                  disabled={checking}
                  onClick={() =>
                    choose(
                      listed.map((p) => p.row),
                      c,
                    )
                  }
                >
                  {t(`partners.load.choice.${c ?? 'leave'}`)}
                </Button>
              ))}
            </div>
          ) : null}
          <ul className="flex flex-col overflow-hidden rounded-lg border border-border" data-load-rows>
            {listed.slice(0, shown).map((p) => (
              <PlanLine
                key={p.row}
                side={side}
                plan={p}
                row={facts.byRow.get(p.row)}
                notes={(built.notes.get(p.row) ?? []).map((n) =>
                  t(`partners.load.note.${n.code}`, { field: targetWord(n.target), value: n.value }),
                )}
                choice={choices[p.row]}
                busy={checking}
                onChoose={(c) => choose([p.row], c)}
              />
            ))}
          </ul>
          {listed.length > shown ? (
            <div className="flex flex-wrap items-center gap-3">
              <Button onClick={() => setShown(shown + PAGE)} data-load-more>
                {t('partners.load.more')}
              </Button>
              <span className="text-sm text-muted">{t('partners.load.showing', { shown, total: listed.length })}</span>
            </div>
          ) : null}
        </section>
      ) : null}

      {progress ? (
        <section className={card} aria-labelledby="load-result" data-load-result>
          <h2 id="load-result" className="text-lg font-semibold text-strong" role="status">
            {undone
              ? t('activity.undone')
              : undoing
                ? t('common.undoing')
                : running
                  ? t('partners.load.running', { done: total - progress.rest.length, total })
                  : progress.rest.length
                    ? t('partners.load.stopped', { done: total - progress.rest.length, total })
                    : t('partners.load.finished')}
          </h2>
          {running ? (
            <progress
              className="h-2 w-full accent-[var(--accent)]"
              max={total}
              value={total - progress.rest.length}
              aria-labelledby="load-result"
            />
          ) : null}
          {error ? <Wrong>{error}</Wrong> : null}
          {!undone ? (
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-5" data-load-totals>
              {(['created', 'updated', 'contacts', 'client_ids', 'rows_left'] as const).map((k) =>
                k === 'client_ids' && side !== 'client' ? null : (
                  <div key={k}>
                    <dt className="text-sm text-muted">{t(`partners.load.total.${k}`)}</dt>
                    <dd className="font-data text-xl text-strong" data-load-total={k}>
                      {formatNumber(
                        k === 'rows_left' ? leftOut + progress.left.length + progress.refused.length : progress[k],
                        locale,
                      )}
                    </dd>
                  </div>
                ),
              )}
            </dl>
          ) : null}
          {!running && !undone && (progress.refused.length || progress.left.length) ? (
            <ul className="flex flex-col gap-1 text-base" data-load-left>
              {progress.refused.map((r) => (
                <li key={`r${r.row}`}>{t('partners.load.leftRow', { row: r.row, why: failure(r.error) })}</li>
              ))}
              {progress.left.map((r) => (
                <li key={`l${r.row}`}>
                  {t('partners.load.leftRow', {
                    row: r.row,
                    why: t(r.why ? `partners.load.why.${r.why}` : 'partners.load.changedSince'),
                  })}
                </li>
              ))}
            </ul>
          ) : null}
          {!running ? (
            <div className="flex flex-wrap gap-2">
              {progress.rest.length && !undone ? (
                <Button variant="primary" disabled={undoing} onClick={() => void run(progress)} data-load-continue>
                  {t('partners.load.continue')}
                </Button>
              ) : (
                <Link href={SIDE_ROUTE[side]} className={buttonVariants({ variant: 'primary' })} data-load-open-list>
                  {t('partners.load.openList', {
                    list: side === 'client' ? t('nav.clients') : t('nav.suppliers_partners'),
                  })}
                </Link>
              )}
              {progress.requests.length && !undone ? (
                <Button icon={<Undo2 />} loading={undoing} onClick={() => void undoAll()} data-load-undo>
                  {t('partners.load.undoAll')}
                </Button>
              ) : null}
              <Button disabled={undoing} onClick={reset} data-load-another>
                {t('partners.load.another')}
              </Button>
            </div>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}

/** A number in the row is held under another name: a person chooses (the answer given stays here, to be changed). */
const clashes = (p: PlanRow) => !!p.clash?.length;
/** The row's name looks like another's, or a person has just said what to do about that. */
const alike = (p: PlanRow, choices: Record<number, Choice>) => !!p.like || !!choices[p.row];

function Wrong({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2.5 text-base text-danger">
      {children}
    </p>
  );
}

function PlanLine({
  side,
  plan: p,
  row,
  notes,
  choice,
  busy,
  onChoose,
}: {
  side: Side;
  plan: PlanRow;
  row: LoadRow | undefined;
  notes: string[];
  choice: Choice | undefined;
  busy: boolean;
  onChoose: (c: Choice | null) => void;
}) {
  const t = useTranslations();
  const names = [row?.trade_name_en ?? row?.official_name_en, row?.trade_name_ar ?? row?.official_name_ar].filter(
    Boolean,
  );
  const person = row?.contact?.name_en ?? row?.contact?.email ?? row?.contact?.phone;
  const ref = (r: Ref) => (
    <Link href={`${SIDE_ROUTE[side]}/${r.id}`} target="_blank" className="font-medium underline">
      <bdi>{r.name}</bdi> <span className="font-data">({r.number})</span>
    </Link>
  );
  const clashing = clashes(p);
  const lines: React.ReactNode[] = [];
  if (p.why) lines.push(t(`partners.load.why.${p.why}`));
  if (p.partner) lines.push(t.rich('partners.load.inApp', { name: () => ref(p.partner!) }));
  if (p.outcome === 'join') lines.push(t('partners.load.withRow', { row: p.with ?? 0 }));
  for (const c of p.clash ?? [])
    lines.push(
      t.rich(c.partner ? 'partners.load.heldBy' : 'partners.load.heldByRow', {
        kind: t(`partners.identifier.kinds.${c.kind}`),
        value: () => <bdi className="font-data">{c.value}</bdi>,
        row: c.row ?? 0,
        name: () => (c.partner ? ref(c.partner) : null),
      }),
    );
  if (p.like)
    lines.push(
      p.like.partner
        ? t.rich('partners.load.looksLike', { name: () => ref(p.like!.partner!) })
        : t.rich('partners.load.looksLikeRow', { row: p.like.row ?? 0, name: () => <bdi>{p.like!.name}</bdi> }),
    );
  for (const d of p.drop ?? [])
    if (d.blocked)
      lines.push(
        t.rich('partners.load.blocked', {
          kind: t(`partners.identifier.kinds.${d.kind}`),
          value: () => <bdi className="font-data">{d.value}</bdi>,
        }),
      );
  if (p.adds?.length)
    lines.push(
      t('partners.load.adds', {
        list: p.adds.map((a) => t(`partners.load.added.${a}`)).join(t('partners.load.comma')),
      }),
    );
  if (p.kept?.length)
    lines.push(
      t('partners.load.kept', {
        list: p.kept.map((k) => t(`partners.load.target.${k}`)).join(t('partners.load.comma')),
      }),
    );
  // a number held elsewhere waits for an answer; a name that only looks alike goes in unless a person says otherwise
  const options: (Choice | 'leave')[] = clashing ? ['leave', 'same', 'separate'] : ['leave', 'same', 'skip'];
  return (
    <li
      className="grid gap-x-4 gap-y-2 border-b border-border px-3 py-2.5 last:border-b-0 sm:grid-cols-[3.5rem_minmax(0,1fr)_auto]"
      data-load-row={p.row}
      data-outcome={p.outcome}
    >
      <span className="font-data text-sm text-muted">{p.row}</span>
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {names.length ? (
            names.map((n, i) => (
              <bdi key={i} className="font-medium text-strong [overflow-wrap:anywhere]">
                {n}
              </bdi>
            ))
          ) : (
            <span className="text-muted">{t('partners.load.noName')}</span>
          )}
          <StatusChip tone={TONE[p.outcome]}>{t(`partners.load.outcome.${p.outcome}`)}</StatusChip>
        </span>
        <span className="flex flex-wrap gap-x-3 text-sm text-muted">
          {row?.client_ids?.length ? (
            <span>
              {t('partners.identifier.kinds.payments_client_id')}{' '}
              <bdi className="font-data">{row.client_ids.map((c) => c.value).join(' · ')}</bdi>
            </span>
          ) : null}
          {person ? <bdi>{person}</bdi> : null}
        </span>
        {[...lines, ...notes].map((l, i) => (
          <span key={i} className="text-sm">
            {l}
          </span>
        ))}
      </div>
      {clashing || p.like || choice ? (
        <Select
          aria-label={t('partners.load.choiceFor', { row: p.row })}
          value={choice ?? 'leave'}
          disabled={busy}
          onValueChange={(v) => onChoose(v === 'leave' ? null : (v as Choice))}
          options={options.map((o) => ({
            value: o,
            label: t(`partners.load.choice.${o === 'leave' && !clashing ? 'separateNew' : o}`),
          }))}
          className="w-56 max-sm:w-full"
        />
      ) : null}
    </li>
  );
}
