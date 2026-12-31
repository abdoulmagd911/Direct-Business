'use client';
import { Check, Lock, Send, TrendingDown, TrendingUp, Undo2 } from 'lucide-react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { command } from '@/core/commands/command';
import { rpc } from '@/core/db/rpc';
import { formatDate, formatNumber } from '@/core/i18n/format';
import { useWords } from '@/modules/partners/screens/record/words';
import { Button, buttonVariants } from '@/ui/Button';
import { StatusChip } from '@/ui/Chip';
import { cn } from '@/ui/cn';
import { Confirm } from '@/ui/Confirm';
import { Dialog } from '@/ui/Dialog';
import { Field } from '@/ui/Field';
import { Input, Textarea } from '@/ui/Input';
import { Select } from '@/ui/Select';
import {
  shownSteps,
  STEPS,
  startSteps,
  stepTitle,
  type Step,
  pointsOf,
  sharesOf,
  treeOf,
  valuesOf,
  type Appraisal,
  type Draft,
  type DraftKey,
  type ItemMeta,
  type ScoredNode,
  type TreeRow,
} from '../scoring';
import { AppraisalBanner, StepTrack } from './AppraisalBanner';

const stamp = (iso: string, locale: 'en' | 'ar') =>
  formatDate(iso, locale, { day: 'numeric', month: 'short', year: 'numeric' });

const day = (d: string, locale: 'en' | 'ar') =>
  formatDate(`${d}T12:00:00+03:00`, locale, { day: 'numeric', month: 'short', year: 'numeric' });

type Ask = 'next' | 'send_back' | 'acknowledge' | 'lock' | null;

/**
 * One appraisal (Landing 62c; V668, V667; the look is the Session 2 boards 11 to 18): the six steps as a track, the
 * template one section at a time — each item with its weight, its target, the person's own column and, where the
 * reader may see it, the manager's — the totals, and the one thing this reader may do now: score their column and
 * save, set the person's own target, move the step, acknowledge, lock. From calibration on, the result sits on top:
 * the score, the grade against the bands in force, each section side by side, and who signed. The database decides
 * every score and every permission (`can`); this page draws what it was given and offers only what `can` allows.
 */
export function AppraisalRecord({ a }: { a: Appraisal }) {
  const t = useTranslations('pages.appraisal');
  const tc = useTranslations();
  const locale = useLocale() as 'en' | 'ar';
  const router = useRouter();
  const words = useWords();
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [bad, setBad] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState<Ask>(null);
  const [note, setNote] = useState('');

  const name = (p: { full_name_en: string; full_name_ar: string | null }) =>
    (locale === 'ar' && p.full_name_ar) || p.full_name_en;
  const num = (n: number | null) => (n === null ? '—' : formatNumber(n, locale, { maximumFractionDigits: 2 }));
  const pct = (n: number | null) => (n === null ? '—' : `${num(n)}%`);
  const items = a.self.nodes.filter((n) => n.kind === 'item').length;
  // a column with no value at all has no score yet; a part-filled one shows its running figure beside what is missing
  const total = (n: number | null, missing: number) => (missing >= items ? '—' : pct(n));
  const person = name(a.person);
  const evaluator = name(a.evaluator);
  const rows = treeOf(a.self.nodes);
  const shares = sharesOf(a.self.nodes);
  // one section at a time, as the board draws it: each top node with everything under it
  const sections: { node: ScoredNode; rows: TreeRow[] }[] = [];
  for (const r of rows) {
    if (r.depth === 0) sections.push({ node: r.node, rows: r.node.kind === 'item' ? [r] : [] });
    else sections[sections.length - 1]?.rows.push(r);
  }
  const [tab, setTab] = useState(sections[0]?.node.id ?? '');
  const lead = new Map((a.manager?.nodes ?? []).map((n) => [n.id, n]));
  const showManager = a.manager !== null;
  const editing = a.can.self || a.can.manager || a.can.target;
  const dirty = Object.keys(drafts).length > 0;

  const stored = (n: ScoredNode, key: DraftKey): string => {
    const text = (v: number | string | null | undefined) => (v === null || v === undefined ? '' : String(v));
    if (key === 'self_value') return text(n.actual);
    if (key === 'manager_value') return text(lead.get(n.id)?.actual);
    if (key === 'target') return text(n.target);
    if (key === 'self_comment') return text(a.comments[n.id]?.self);
    return text(a.comments[n.id]?.manager);
  };
  const shown = (n: ScoredNode, key: DraftKey) => drafts[n.id]?.[key] ?? stored(n, key);
  const put = (n: ScoredNode, key: DraftKey, value: string) => {
    setBad((b) => b.filter((x) => x !== n.id));
    setDrafts((d) => {
      const mine: Draft = { ...d[n.id] };
      if (value === stored(n, key)) delete mine[key];
      else mine[key] = value;
      const next = { ...d };
      if (Object.keys(mine).length === 0) delete next[n.id];
      else next[n.id] = mine;
      return next;
    });
  };

  const save = async () => {
    const writes: { node: string; values: Record<string, number | string | null> }[] = [];
    const wrong: string[] = [];
    for (const [node, draft] of Object.entries(drafts)) {
      const values = valuesOf(draft);
      if (values === null) wrong.push(node);
      else if (Object.keys(values).length > 0) writes.push({ node, values });
    }
    setBad(wrong);
    if (wrong.length > 0) {
      const at = sections.find((x) => x.rows.some((r) => r.node.id === wrong[0]));
      if (at) setTab(at.node.id);
      return;
    }
    setBusy(true);
    await command(
      words(t('saved')),
      async () => {
        for (const w of writes)
          await rpc('appraisal_score_set', { p_id: a.id, p_node: w.node, p_values: w.values as never });
        return null;
      },
      {
        after: () => {
          setDrafts({});
          router.refresh();
        },
      },
    );
    setBusy(false);
  };

  const done = () => {
    setAsk(null);
    setNote('');
    router.refresh();
  };
  const move = async (step: 'self' | 'manager_review' | 'calibration', said: string) => {
    setBusy(true);
    await command(
      words(said),
      () =>
        rpc('appraisal_step_to', { p_id: a.id, p_step: step, p_version: a.version }) as Promise<{
          request_id?: string | null;
        } | null>,
      { after: done, afterUndo: () => router.refresh() },
    );
    setBusy(false);
  };
  const acknowledge = async () => {
    setBusy(true);
    await command(
      words(t('done.acknowledged')),
      () =>
        rpc('appraisal_acknowledge', { p_id: a.id, p_comment: note, p_version: a.version }) as Promise<{
          request_id?: string | null;
        } | null>,
      { after: done, afterUndo: () => router.refresh() },
    );
    setBusy(false);
  };
  const lock = async () => {
    setBusy(true);
    await command(
      words(t('done.locked')),
      async () => {
        // no Undo on a lock: a locked appraisal does not change again (V668)
        await rpc('appraisal_lock', { p_id: a.id, p_comment: note, p_version: a.version });
        return null;
      },
      { after: done },
    );
    setBusy(false);
  };

  const missing =
    a.can.next === 'manager_review' ? a.self.missing : a.can.next === 'calibration' ? (a.manager?.missing ?? 0) : 0;
  const role = a.mine ? 'person' : 'lead';
  // the cycle's own steps, by the names an admin gave them; a hidden one is not drawn (V891)
  const every = a.steps ?? startSteps((s) => t(`step.${s}`));
  const steps = shownSteps(every, [a.step]);
  const here = steps.find((s) => s.step === a.step);
  const stepName = (s: Step) => stepTitle(every, s, locale);
  const said = {
    person,
    evaluator,
    self: stepName('self'),
    manager_review: stepName('manager_review'),
    calibration: stepName('calibration'),
  };
  // no step to acknowledge at: the evaluator locks from calibration
  const straight = a.step === 'calibration' && every.some((s) => s.step === 'acknowledged' && s.hidden);

  const valueControl = (n: ScoredNode, m: ItemMeta, key: 'self_value' | 'manager_value', label: string) => {
    const value = shown(n, key);
    const wholeMax = m.rating_max !== null && Number.isInteger(m.rating_max) && m.rating_max <= 10 ? m.rating_max : 0;
    if (m.scoring === 'rating' && wholeMax > 0)
      return (
        <Select
          aria-label={label}
          value={value}
          onValueChange={(v) => put(n, key, v === 'none' ? '' : v)}
          placeholder={t('choose')}
          options={[
            { value: 'none', label: t('noScore') },
            ...Array.from({ length: wholeMax }, (_, i) => ({
              value: String(i + 1),
              label: t('ratingOf', { n: i + 1, max: wholeMax }),
            })),
          ]}
        />
      );
    if (m.scoring === 'pass_fail' && (n.target === null || n.target === 1))
      return (
        <Select
          aria-label={label}
          value={value}
          onValueChange={(v) => put(n, key, v === 'none' ? '' : v)}
          placeholder={t('choose')}
          options={[
            { value: 'none', label: t('noScore') },
            { value: '1', label: t('met') },
            { value: '0', label: t('notMet') },
          ]}
        />
      );
    return (
      <Input
        aria-label={label}
        mono
        inputMode="decimal"
        value={value}
        onChange={(e) => put(n, key, e.target.value)}
        aria-invalid={bad.includes(n.id) ? true : undefined}
      />
    );
  };
  const valueText = (n: ScoredNode, m: ItemMeta, v: number | null) => {
    if (v === null) return '—';
    if (m.scoring === 'rating' && m.rating_max !== null) return t('ratingOf', { n: num(v), max: num(m.rating_max) });
    if (m.scoring === 'pass_fail' && (n.target === null || n.target === 1)) return v >= 1 ? t('met') : t('notMet');
    return m.unit ? `${num(v)} ${m.unit}` : num(v);
  };

  const title = (n: { title_en: string; title_ar: string }) => (locale === 'ar' ? n.title_ar : n.title_en);
  const scoreLine = (node: ScoredNode | undefined, n: ScoredNode, m: ItemMeta, big: boolean) => {
    const p = node?.pct ?? null;
    const share = shares.get(n.id) ?? 0;
    return (
      <div className="flex flex-col">
        <span className={cn('font-data text-strong', big ? 'text-base font-semibold' : 'text-sm')} data-item-pct>
          {pct(p)}
        </span>
        {p !== null ? (
          <span className="font-data text-sm text-muted" data-item-points>
            {t('ofPoints', { n: num(pointsOf(p, share)), max: num(share) })}
          </span>
        ) : null}
        {p !== null && m.scoring === 'ratio' && m.cap_pct > 100 && p >= m.cap_pct ? (
          <span className="text-sm text-muted">{t('cappedAt', { n: num(m.cap_pct) })}</span>
        ) : null}
      </div>
    );
  };
  const side = (n: ScoredNode, m: ItemMeta, which: 'self' | 'manager') => {
    const valueKey = which === 'self' ? 'self_value' : 'manager_value';
    const node = which === 'self' ? n : lead.get(n.id);
    const can = which === 'self' ? a.can.self : a.can.manager;
    const heading = which === 'self' ? t('selfColumn') : t('managerColumn');
    const comment = stored(n, 'self_comment');
    return (
      <div className="col-span-2 flex min-w-0 flex-col gap-2 lg:col-span-1" data-appraisal-side={which}>
        <span className="text-sm font-medium text-muted lg:hidden">{heading}</span>
        {m.source !== 'corporate' && can ? (
          valueControl(n, m, valueKey, `${heading}: ${title(n)}`)
        ) : (
          <span className="font-data text-strong" data-item-value>
            {valueText(n, m, node?.actual ?? null)}
          </span>
        )}
        {showManager ? scoreLine(node, n, m, false) : null}
        {which !== 'self' || m.source === 'corporate' ? null : can ? (
          <Textarea
            aria-label={`${t('comment')} · ${heading}: ${title(n)}`}
            rows={2}
            maxLength={2000}
            placeholder={t('comment')}
            value={shown(n, 'self_comment')}
            onChange={(e) => put(n, 'self_comment', e.target.value)}
          />
        ) : comment ? (
          <p className="text-sm whitespace-pre-wrap [overflow-wrap:anywhere]">{comment}</p>
        ) : null}
      </div>
    );
  };
  const cols = showManager
    ? 'lg:grid-cols-[minmax(0,2fr)_4rem_minmax(0,0.8fr)_minmax(0,1.2fr)_minmax(0,1.2fr)_minmax(0,1.4fr)]'
    : 'lg:grid-cols-[minmax(0,2.2fr)_4.5rem_minmax(0,1fr)_minmax(0,1.4fr)_minmax(0,1fr)]';
  const section = sections.find((x) => x.node.id === tab) ?? sections[0];
  const points = (node: ScoredNode | undefined, id: string) => num(pointsOf(node?.pct ?? null, shares.get(id) ?? 0));
  const resultShown = a.manager !== null && STEPS.indexOf(a.step) >= STEPS.indexOf('calibration');
  const finalPct = a.final_pct_locked ?? (a.manager && a.manager.missing === 0 ? a.manager.final_pct : null);
  const finalGrade = a.grade_locked ?? (a.manager && a.manager.missing === 0 ? a.manager.grade : null);
  const blocked = (a.can.acknowledge || a.can.lock) && (a.manager?.missing ?? 0) > 0;
  const filling = a.manager && !a.can.self ? a.manager : a.self;

  return (
    <>
      <AppraisalBanner
        eyebrow={
          <Link
            href={`/appraisal/scoring?cycle=${a.cycle_id}`}
            className="underline-offset-[3px] hover:underline"
            data-appraisal-record={a.id}
          >
            {tc('nav.appraisal')} · {a.cycle.name}
          </Link>
        }
        title={person}
        sub={
          <>
            {t('dates', { from: day(a.cycle.starts_on, locale), to: day(a.cycle.ends_on, locale) })} ·{' '}
            {t('evaluatorIs', { evaluator })}
          </>
        }
      >
        <Link
          href={`/appraisal?person=${a.person_id}&cycle=${a.cycle.starts_on}`}
          className={cn(buttonVariants({ size: 'sm' }), 'max-sm:h-11')}
          data-appraisal-evidence-link
        >
          {t('seeEvidence')}
        </Link>
      </AppraisalBanner>

      <StepTrack
        steps={steps}
        step={a.step}
        label={t('stepWord')}
        word={stepName}
        due={(s) => (s.due_on ? t('stepDue', { day: day(s.due_on, locale) }) : null)}
        now={[
          t('stepOf', { n: num(steps.indexOf(here!) + 1), total: num(steps.length), name: stepName(a.step) }),
          ...(here?.due_on ? [t('stepDue', { day: day(here.due_on, locale) })] : []),
        ].join(' · ')}
      />

      {a.step === 'locked' && a.locked_at ? (
        <p
          className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-raised px-4 py-3 text-base"
          data-appraisal-locked
        >
          <Lock aria-hidden="true" className="size-4 shrink-0 text-muted" />
          <span className="font-semibold text-strong">{t('lockedOn', { day: stamp(a.locked_at, locale) })}</span>
          <span className="text-muted">{t('lockedNote')}</span>
        </p>
      ) : (
        <p className="text-base" data-appraisal-now>
          {t(`now.${straight ? 'calibration_last' : a.step}.${role}`, said)}
        </p>
      )}

      {resultShown && a.manager ? (
        <section
          className="flex flex-col gap-5 rounded-xl border border-border bg-raised p-4 shadow-1 sm:p-6"
          data-appraisal-result
        >
          <div className="flex flex-wrap items-end gap-x-10 gap-y-4">
            <div className="flex flex-col gap-0.5" data-total="manager">
              <span className="text-sm text-muted">{a.step === 'locked' ? t('finalResult') : t('managerTotal')}</span>
              <span className="font-data text-[32px] font-semibold leading-10 text-strong">{pct(finalPct)}</span>
              {a.manager.missing > 0 && a.final_pct_locked === null ? (
                <span className="text-sm text-muted" data-total-note>
                  {t('notScored', { count: a.manager.missing })}
                </span>
              ) : null}
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="text-sm text-muted">{t('grade')}</span>
              <span data-result-grade>
                {finalGrade ? (
                  <StatusChip tone="success">
                    <bdi>{finalGrade}</bdi>
                  </StatusChip>
                ) : (
                  <span className="font-data">—</span>
                )}
              </span>
            </div>
            <div className="flex flex-col gap-0.5" data-total="pass">
              <span className="text-sm text-muted">{t('passMark')}</span>
              <span className="font-data text-lg font-semibold text-strong">{pct(a.cycle.pass_mark)}</span>
            </div>
          </div>
          {a.bands.length > 0 ? (
            <ul className="flex flex-wrap gap-2" aria-label={t('grade')} data-appraisal-bands>
              {a.bands.map((b) => (
                <li
                  key={b.label}
                  aria-current={b.label === finalGrade ? 'true' : undefined}
                  className={cn(
                    'flex items-baseline gap-2 rounded-md border px-3 py-1.5 text-sm',
                    b.label === finalGrade ? 'border-sel bg-sel text-on-sel' : 'border-border text-muted',
                  )}
                >
                  <bdi className="font-semibold">{b.label}</bdi>
                  <span className="font-data">
                    {num(b.from_pct)}–{num(b.to_pct)}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
          <div className="overflow-x-auto">
            <table className="w-full text-start text-sm" data-appraisal-sections>
              <thead className="text-muted">
                <tr>
                  <th className="py-2 pe-3 text-start font-medium">{t('section')}</th>
                  <th className="px-3 py-2 text-end max-sm:px-2 font-medium">{t('selfColumn')}</th>
                  <th className="py-2 ps-3 text-end font-medium">{t('managerColumn')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {sections.map(({ node: sn }) => (
                  <tr key={sn.id}>
                    <td className="py-2 pe-3 [overflow-wrap:anywhere] max-sm:pe-2">
                      {title(sn)} <span className="font-data text-muted">· {num(shares.get(sn.id) ?? 0)}%</span>
                    </td>
                    <td className="px-3 py-2 text-end max-sm:px-2 font-data">{points(sn, sn.id)}</td>
                    <td className="py-2 ps-3 text-end font-data">{points(lead.get(sn.id), sn.id)}</td>
                  </tr>
                ))}
                <tr className="font-semibold text-strong">
                  <td className="py-2 pe-3">{t('total')}</td>
                  <td className="px-3 py-2 text-end max-sm:px-2 font-data">
                    {total(a.self.final_pct, a.self.missing)}
                  </td>
                  <td className="py-2 ps-3 text-end font-data">
                    {a.final_pct_locked !== null
                      ? pct(a.final_pct_locked)
                      : total(a.manager.final_pct, a.manager.missing)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          {a.employee_signed_at || a.locked_at ? (
            <div className="grid gap-3 sm:grid-cols-2" data-appraisal-signed>
              {a.employee_signed_at ? (
                <div className="flex flex-col gap-1 rounded-md border border-border p-3" data-signed="person">
                  <span className="text-sm font-semibold text-strong">{t('personSign', { person })}</span>
                  <span className="text-sm text-muted">
                    {t('acknowledgedBy', { person, day: stamp(a.employee_signed_at, locale) })}
                  </span>
                  {a.self_closing_note ? (
                    <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{a.self_closing_note}</p>
                  ) : null}
                </div>
              ) : null}
              {a.locked_at ? (
                <div className="flex flex-col gap-1 rounded-md border border-border p-3" data-signed="evaluator">
                  <span className="text-sm font-semibold text-strong">{t('managerSign', { evaluator })}</span>
                  <span className="text-sm text-muted">
                    {t('lockedBy', { evaluator, day: stamp(a.locked_at, locale) })}
                  </span>
                  {a.lead_closing_note ? (
                    <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{a.lead_closing_note}</p>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}
        </section>
      ) : null}

      <section
        aria-label={t('tabScoring')}
        className="flex flex-col overflow-hidden rounded-xl border border-border bg-raised shadow-1"
        data-appraisal-tree
      >
        <div
          className="flex flex-wrap gap-x-2 gap-y-1 border-b border-border px-2 pt-2 sm:px-4"
          role="group"
          aria-label={t('sections')}
        >
          {sections.map(({ node: sn }) => {
            const on = sn.id === section?.node.id;
            return (
              <button
                key={sn.id}
                type="button"
                aria-pressed={on}
                onClick={() => setTab(sn.id)}
                className={cn(
                  'flex min-h-11 items-center gap-2 border-b-2 px-2 pb-2 pt-1.5 text-[15px] outline-none focus-visible:ring-2 focus-visible:ring-focus',
                  on ? 'border-primary font-semibold text-strong' : 'border-transparent text-text hover:text-strong',
                )}
                data-appraisal-tab={sn.code}
              >
                <span className="[overflow-wrap:anywhere]">{title(sn)}</span>
                <span className="rounded-pill bg-pressed px-2 py-0.5 font-data text-xs font-semibold text-strong">
                  {num(shares.get(sn.id) ?? 0)}%
                </span>
              </button>
            );
          })}
        </div>
        <div
          className={cn('hidden gap-4 border-b border-border px-5 py-3 text-sm font-medium text-muted lg:grid', cols)}
        >
          <span>{t('item')}</span>
          <span>{t('weight')}</span>
          <span>{t('target')}</span>
          <span>{t('selfColumn')}</span>
          <span>{showManager ? t('managerColumn') : t('score')}</span>
          {showManager ? <span>{t('managerComment')}</span> : null}
        </div>
        {(section?.rows ?? []).map(({ node: n }) => {
          if (n.kind !== 'item')
            return (
              <div
                key={n.id}
                className="flex items-center justify-between gap-3 border-b border-border bg-bg px-4 py-2.5 text-sm font-semibold text-strong sm:px-5"
                data-appraisal-node={n.code}
                data-kind={n.kind}
              >
                <h3 className="min-w-0 [overflow-wrap:anywhere]">{title(n)}</h3>
                <span className="font-data">{num(shares.get(n.id) ?? 0)}%</span>
              </div>
            );
          const m = a.meta[n.id];
          if (!m) return null;
          const tied = a.evidence?.[n.id];
          const managerComment = stored(n, 'manager_comment');
          return (
            <div
              key={n.id}
              className={cn('grid grid-cols-2 gap-x-4 gap-y-3 border-b border-border px-4 py-4 sm:px-5', cols)}
              data-appraisal-node={n.code}
              data-kind="item"
            >
              <div className="col-span-2 flex min-w-0 flex-col gap-1 lg:col-span-1">
                <span className="text-[15px] font-semibold text-strong [overflow-wrap:anywhere]">{title(n)}</span>
                <span className="flex flex-wrap items-center gap-x-1.5 text-sm text-muted">
                  {m.scoring === 'ratio' || m.scoring === 'points' ? (
                    <>
                      {m.direction === 'lower' ? (
                        <TrendingDown aria-hidden="true" className="size-3.5" />
                      ) : (
                        <TrendingUp aria-hidden="true" className="size-3.5" />
                      )}
                      {m.direction === 'lower' ? t('lowerBetter') : t('higherBetter')}
                      <span aria-hidden="true">·</span>
                    </>
                  ) : null}
                  {t(`ruleOf.${m.scoring}`, { max: num(m.rating_max) })}
                </span>
                {m.definition ? <p className="text-sm text-muted [overflow-wrap:anywhere]">{m.definition}</p> : null}
                {tied ? (
                  <p
                    className="flex flex-wrap items-center gap-x-1.5 text-sm text-muted"
                    data-appraisal-counted={tied.code}
                  >
                    <bdi>{locale === 'ar' ? tied.name_ar : tied.name_en}</bdi>
                    <span aria-hidden="true">·</span>
                    <span className="font-medium text-strong">{t('countedIn', { count: tied.count })}</span>
                    {tied.count > 0 ? (
                      <>
                        <span aria-hidden="true">·</span>
                        <Link
                          href={`/appraisal?person=${a.person_id}&cycle=${a.cycle.starts_on}#category-${tied.code}`}
                          className="text-link hover:underline max-sm:inline-flex max-sm:min-h-11 max-sm:items-center"
                          aria-label={`${t('viewThem')}: ${locale === 'ar' ? tied.name_ar : tied.name_en}`}
                        >
                          {t('viewThem')}
                        </Link>
                      </>
                    ) : null}
                  </p>
                ) : null}
                {m.source === 'corporate' ? (
                  <p className="text-sm text-muted">
                    <span className="font-medium text-strong">{t('corporate')}</span> · {t('corporateNote')}
                  </p>
                ) : null}
                {bad.includes(n.id) ? (
                  <p className="text-sm text-danger" role="alert">
                    {t('numberOnly')}
                  </p>
                ) : null}
              </div>
              <div className="flex min-w-0 flex-col gap-1">
                <span className="text-sm font-medium text-muted lg:hidden">{t('weight')}</span>
                <span className="font-data text-strong">{num(shares.get(n.id) ?? 0)}%</span>
              </div>
              <div className="flex min-w-0 flex-col gap-1" data-appraisal-side="target">
                <span className="text-sm font-medium text-muted lg:hidden">{t('target')}</span>
                {a.can.target && m.source !== 'corporate' && m.scoring !== 'rating' ? (
                  <Input
                    aria-label={`${t('target')}: ${title(n)}`}
                    mono
                    inputMode="decimal"
                    value={shown(n, 'target')}
                    onChange={(e) => put(n, 'target', e.target.value)}
                  />
                ) : (
                  <span className="font-data text-strong">
                    {m.scoring === 'rating' && m.rating_max !== null
                      ? t('outOf', { max: num(m.rating_max) })
                      : m.scoring === 'pass_fail' && (n.target === null || n.target === 1)
                        ? t('met')
                        : n.target === null
                          ? '—'
                          : m.unit
                            ? `${num(n.target)} ${m.unit}`
                            : num(n.target)}
                  </span>
                )}
              </div>
              {side(n, m, 'self')}
              {showManager ? (
                <>
                  {side(n, m, 'manager')}
                  <div className="col-span-2 flex min-w-0 flex-col gap-1 lg:col-span-1" data-appraisal-side="comment">
                    <span className="text-sm font-medium text-muted lg:hidden">{t('managerComment')}</span>
                    {m.source === 'corporate' ? (
                      <span className="text-muted">—</span>
                    ) : a.can.manager ? (
                      <Textarea
                        aria-label={`${t('managerComment')}: ${title(n)}`}
                        rows={2}
                        maxLength={2000}
                        placeholder={t('comment')}
                        value={shown(n, 'manager_comment')}
                        onChange={(e) => put(n, 'manager_comment', e.target.value)}
                      />
                    ) : managerComment ? (
                      <p className="text-sm whitespace-pre-wrap [overflow-wrap:anywhere]">{managerComment}</p>
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </div>
                </>
              ) : (
                <div className="col-span-2 flex min-w-0 flex-col gap-1 lg:col-span-1" data-appraisal-side="score">
                  <span className="text-sm font-medium text-muted lg:hidden">{t('score')}</span>
                  {scoreLine(n, n, m, true)}
                </div>
              )}
            </div>
          );
        })}
        {section ? (
          <div
            className="flex flex-wrap items-baseline justify-end gap-x-6 gap-y-1 bg-bg px-4 py-3 text-sm sm:px-5"
            data-appraisal-subtotal={section.node.code}
          >
            <span className="font-semibold text-strong">{t('subtotal')}</span>
            <span className="text-muted">
              {t('selfColumn')}{' '}
              <span className="font-data font-semibold text-strong" data-node-self>
                {t('ofPoints', {
                  n: points(section.node, section.node.id),
                  max: num(shares.get(section.node.id) ?? 0),
                })}
              </span>
            </span>
            {showManager ? (
              <span className="text-muted">
                {t('managerColumn')}{' '}
                <span className="font-data font-semibold text-strong" data-node-manager>
                  {t('ofPoints', {
                    n: points(lead.get(section.node.id), section.node.id),
                    max: num(shares.get(section.node.id) ?? 0),
                  })}
                </span>
              </span>
            ) : null}
          </div>
        ) : null}
      </section>

      <section
        className="flex flex-wrap items-center gap-x-8 gap-y-4 rounded-xl border border-border bg-raised p-4 shadow-1 sm:px-6"
        data-appraisal-totals
      >
        <div className="flex flex-col gap-0.5" data-total="self">
          <span className="text-sm text-muted">{t('selfTotal')}</span>
          <span className="font-data text-2xl font-semibold text-strong">
            {total(a.self.final_pct, a.self.missing)}
          </span>
        </div>
        {a.manager && !resultShown ? (
          <div className="flex flex-col gap-0.5" data-total="manager">
            <span className="text-sm text-muted">{t('managerTotal')}</span>
            <span className="font-data text-2xl font-semibold text-strong">
              {total(a.manager.final_pct, a.manager.missing)}
            </span>
          </div>
        ) : null}
        <span className="text-sm text-muted" data-appraisal-scored>
          {t('scoredOf', { done: num(items - filling.missing), total: num(items) })}
        </span>
        {!resultShown ? (
          <span className="text-sm text-muted" data-total="pass">
            {t('passMark')} <span className="font-data font-semibold text-strong">{pct(a.cycle.pass_mark)}</span>
          </span>
        ) : null}
        {editing || a.can.next || a.can.send_back || a.can.acknowledge || a.can.lock ? (
          <div className="ms-auto flex flex-wrap items-center gap-2" data-appraisal-actions>
            {dirty ? <span className="text-sm text-muted">{t('saveFirst')}</span> : null}
            {editing ? (
              <Button
                variant={dirty ? 'primary' : 'secondary'}
                disabled={!dirty}
                loading={busy && dirty}
                onClick={() => void save()}
                data-appraisal-save
              >
                {tc('common.save')}
              </Button>
            ) : null}
            {a.can.send_back ? (
              <Button disabled={dirty || busy} onClick={() => setAsk('send_back')} data-appraisal-send-back>
                <Undo2 aria-hidden="true" />
                {t('sendBack')}
              </Button>
            ) : null}
            {a.can.next ? (
              <Button
                variant={dirty ? 'secondary' : 'primary'}
                disabled={dirty || busy}
                onClick={() => setAsk('next')}
                data-appraisal-next={a.can.next}
              >
                <Send aria-hidden="true" />
                {t(`next.${a.can.next}`, said)}
              </Button>
            ) : null}
            {a.can.acknowledge ? (
              <Button
                variant="primary"
                disabled={busy || blocked}
                onClick={() => setAsk('acknowledge')}
                data-appraisal-acknowledge
              >
                <Check aria-hidden="true" />
                {t('acknowledge')}
              </Button>
            ) : null}
            {a.can.lock ? (
              <Button variant="primary" disabled={busy || blocked} onClick={() => setAsk('lock')} data-appraisal-lock>
                <Lock aria-hidden="true" />
                {t('lock')}
              </Button>
            ) : null}
          </div>
        ) : null}
        {blocked ? (
          <p className="basis-full text-sm text-danger" role="status" data-appraisal-unscored>
            {t('unscoredBlocks', { count: a.manager?.missing ?? 0 })}
          </p>
        ) : null}
      </section>

      <Confirm
        open={ask === 'next' && a.can.next !== null}
        onOpenChange={(o) => !o && setAsk(null)}
        title={a.can.next ? t(`ask.${a.can.next}`, said) : ''}
        body={
          missing > 0 ? (
            <span data-appraisal-missing>{t('missing', { count: missing })}</span>
          ) : a.can.next ? (
            t(`askBody.${a.can.next}`, said)
          ) : undefined
        }
        cancelLabel={tc('common.cancel')}
        confirmLabel={a.can.next ? t(`next.${a.can.next}`, said) : ''}
        focus="confirm"
        busy={busy}
        onConfirm={() => (a.can.next ? move(a.can.next, t(`done.${a.can.next}`, said)) : undefined)}
      />
      <Confirm
        open={ask === 'send_back'}
        onOpenChange={(o) => !o && setAsk(null)}
        title={t('ask.send_back', said)}
        body={t('askBody.send_back', said)}
        cancelLabel={tc('common.cancel')}
        confirmLabel={t('sendBack')}
        focus="confirm"
        busy={busy}
        onConfirm={() => move('manager_review', t('done.send_back', said))}
      />
      <Dialog
        open={ask === 'acknowledge' || ask === 'lock'}
        onOpenChange={(o) => {
          if (!o) {
            setAsk(null);
            setNote('');
          }
        }}
        title={ask === 'lock' ? t('ask.lock', { person }) : t('ask.acknowledge')}
        description={ask === 'lock' ? t('askBody.lock') : t('askBody.acknowledge', { evaluator })}
        closeLabel={tc('common.close')}
        size="sm"
        footer={
          <>
            <Button onClick={() => setAsk(null)}>{tc('common.cancel')}</Button>
            <Button
              variant="primary"
              loading={busy}
              onClick={() => void (ask === 'lock' ? lock() : acknowledge())}
              data-appraisal-confirm={ask ?? undefined}
            >
              {ask === 'lock' ? t('lock') : t('acknowledge')}
            </Button>
          </>
        }
      >
        <Field label={t('closingNote')}>
          {(p) => <Textarea {...p} rows={4} maxLength={4000} value={note} onChange={(e) => setNote(e.target.value)} />}
        </Field>
      </Dialog>
    </>
  );
}
