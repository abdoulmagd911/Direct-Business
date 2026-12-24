// A report as plain titles, tables and lines in one language: what the CSV and the PowerPoint are both made of, so the
// two never say different figures. The words come from the caller's translator, in the language of the export.
import { formatDate, formatNumber } from '@/core/i18n/format';
import type { FunnelAnswer } from '@/modules/overview/types';
import { csvCell } from '@/modules/perf/screens/ReportSummary';
import {
  pickName,
  placeOf,
  type Change,
  type IndicatorRow,
  type IndicatorSource,
  type Kind,
  type KpiRow,
  type Money,
  type Report,
  type Section,
} from '../types';

export type Cell = { text: string; n?: number };
export type Part = { title: string; tables: { name?: string; head: string[]; rows: Cell[][] }[]; lines: string[] };
export type Outline = {
  rtl: boolean;
  number: string;
  /** The kind of report. */
  title: string;
  period: string;
  facts: [string, string][];
  parts: Part[];
};
/** A translator of `pages.numberedReports`, in whatever language the caller speaks. */
export type Speak = (key: string, values?: Record<string, string | number>) => string;

const noon = (day: string) => `${day}T12:00:00+03:00`;
export const day = (d: string | null, locale: 'en' | 'ar') => (d ? formatDate(noon(d), locale) : '—');

/** `November 2026`, `Q3 2026`, `H1 2026`, `2026`; an appraisal period names its appraisal year. */
export function periodName(
  kind: Pick<Kind, 'months' | 'follows'>,
  from: string,
  locale: 'en' | 'ar',
  t: Speak,
  short = false,
  /** The first day of the year it stands in, for a kind that follows the appraisal year. */
  yearStart?: string,
): string {
  if (kind.months === 1)
    return formatDate(noon(from), locale, { day: undefined, month: short ? 'short' : 'long', year: 'numeric' });
  const { year, nth } = placeOf(kind, from, yearStart);
  return kind.months === 12
    ? // a year made longer by a change of its first month holds a second, shorter part (V596)
      t(nth > 1 ? 'period.yearPart' : 'period.year', { nth, year })
    : t(kind.months === 3 ? 'period.quarter' : 'period.half', { nth, year });
}

/** A kind's name: `Monthly report`. */
export const reportName = (kind: Pick<Kind, 'name_en' | 'name_ar'>, locale: string, t: Speak) =>
  t('kindReport', { name: pickName(locale, kind) });

/** A section's own name, else its type's word — "Next month", "Next quarter" by the months the report covers. */
export function sectionName(
  s: Pick<Section, 'type' | 'name_en' | 'name_ar'>,
  months: number,
  locale: string,
  t: Speak,
): string {
  return pickName(locale, s) || t(s.type === 'next_targets' ? `types.next_targets.m${months}` : `types.${s.type}`);
}

/** What a KPI or an indicator is measured in: a value in SAR says so beside its name. */
export function measureName(
  r: {
    name_en: string | null;
    name_ar: string | null;
    source?: IndicatorSource;
    measure?: KpiRow['measure'];
    unit?: KpiRow['unit'];
  },
  locale: string,
  t: Speak,
): string {
  const own = pickName(locale, r);
  if (r.source && ['revenue', 'cost', 'profit', 'bookings'].includes(r.source)) return own || t(`sources.${r.source}`);
  return r.measure === 'value' || r.source === 'kpi_value' || r.unit === 'sar' ? t('inSar', { name: own }) : own;
}

/**
 * What a figure still misses, in the same words on the sheet and in its files: a typed KPI's months nobody typed (V572),
 * and any figure that may still change, Finance's money too (V362). Null when it misses nothing.
 */
export function typedNote(r: Pick<KpiRow, 'unit' | 'measured' | 'months' | 'provisional'>, t: Speak): string | null {
  const measured = r.measured ?? 0;
  const months = r.months ?? 0;
  const parts = [
    measured < months ? t('typedMonths', { measured, months }) : null,
    r.provisional ? t('provisional') : null,
  ].filter(Boolean);
  return parts.length ? parts.join(' · ') : null;
}

/** Some of the report is closed to this reader, so its list of changes may leave something out. */
export const partlyClosed = (r: Pick<Report, 'sections'>) =>
  r.sections.some((s) => s.closed || (s.type === 'plan_indicators' && !!s.data?.rows.some((i) => i.hidden)));

/**
 * What changed, in plain lines under the sections they stand in: `Revenue (SAR): was 400, now 450 (+50)`. The same words
 * on the screen, on paper and in the files (V773).
 */
export function changesOf(
  changes: Change[],
  months: number,
  locale: 'en' | 'ar',
  t: Speak,
  person: (id: string | null) => string,
): { key: string; title: string; lines: string[] }[] {
  const num = (v: number | null, after = '') =>
    v === null ? '—' : `\u2066${formatNumber(Number(v), locale, { maximumFractionDigits: 2 })}${after}\u2069`;
  const by = (a: number | null, b: number | null) => {
    if (a === null || b === null) return '';
    const d = Number(b) - Number(a);
    return ` (\u2066${d > 0 ? '+' : ''}${formatNumber(d, locale, { maximumFractionDigits: 2 })}\u2069)`;
  };
  const moved = (name: string, before: string, after: string, more = '') =>
    t('changes.fromTo', { name, before, after }) + more;
  const linesOf = (c: Change): string[] => {
    const only = (what: string) => t(`changes.${c.how}`, { what });
    switch (c.kind) {
      case 'section':
        return [t(c.how === 'added' ? 'changes.sectionAdded' : 'changes.sectionRemoved')];
      case 'figure': {
        const own = t(c.item.figure === 'units' ? 'sources.bookings' : `sources.${c.item.figure}`);
        const when = c.item.month
          ? periodName({ months: 1, follows: 'department' }, c.item.month, locale, t, true)
          : c.item.at === 'before'
            ? t('cols.yearBefore')
            : null;
        const name = when ? `${own} · ${when}` : own;
        return c.how === 'changed'
          ? [moved(name, num(c.before), num(c.after), by(c.before, c.after))]
          : [only(`${name} ${num(c.after ?? c.before)}`)];
      }
      case 'measure': {
        const name = measureName(
          { ...c.item, source: c.item.source ?? undefined, measure: c.item.measure ?? undefined },
          locale,
          t,
        );
        const sign = c.item.percent || c.item.unit === 'percent' ? '%' : '';
        if (!c.before || !c.after) return [only(name)];
        const { before, after } = c;
        return (['target', 'actual'] as const)
          .filter(
            (k) => (before[k] === null ? null : Number(before[k])) !== (after[k] === null ? null : Number(after[k])),
          )
          .map((k) =>
            moved(`${name} · ${t(`cols.${k}`)}`, num(before[k], sign), num(after[k], sign), by(before[k], after[k])),
          );
      }
      case 'total':
        return [moved(t('types.achievements'), num(c.before), num(c.after), by(c.before, c.after))];
      case 'achievement': {
        const say = (a: { en: string; ar: string | null; on: string }) =>
          `${(locale === 'ar' && a.ar) || a.en} · ${day(a.on, locale)}`;
        return c.before && c.after
          ? [t('changes.wasNow', { before: say(c.before), after: say(c.after) })]
          : [only(say((c.after ?? c.before)!))];
      }
      case 'line': {
        const say = (l: { person_id: string | null; on: string | null; open: boolean }) =>
          [
            l.person_id ? person(l.person_id) : null,
            l.on ? day(l.on, locale) : null,
            c.type === 'challenges' ? t(l.open ? 'open' : 'solved') : null,
          ]
            .filter(Boolean)
            .join(' · ') || '—';
        return c.before && c.after ? [moved(c.item.body, say(c.before), say(c.after))] : [only(c.item.body)];
      }
    }
  };
  const out: { key: string; title: string; lines: string[] }[] = [];
  for (const c of changes) {
    if (out.at(-1)?.key !== c.section)
      out.push({ key: c.section, title: sectionName(c, months, locale, t), lines: [] });
    out.at(-1)!.lines.push(...linesOf(c));
  }
  return out;
}

export function outlineOf(r: Report, locale: 'en' | 'ar', t: Speak, person: (id: string | null) => string): Outline {
  const n = (v: number | null, after = ''): Cell =>
    v === null
      ? { text: '—' }
      : { text: `${formatNumber(Number(v), locale, { maximumFractionDigits: 2 })}${after}`, n: Number(v) };
  const pct = (v: number | null): Cell => (v === null ? { text: '—' } : { text: `${v}%`, n: v });
  const w = (text: string): Cell => ({ text });
  /** A KPI's name, with what its figure still misses. */
  const named = (r: KpiRow | IndicatorRow): Cell => {
    const note = typedNote(r, t);
    return w(note ? `${measureName(r, locale, t)} · ${note}` : measureName(r, locale, t));
  };
  const day_ = (d: string | null) => day(d, locale);
  const money = (key: 'revenue' | 'cost' | 'profit' | 'units', now: Money, before: Money): Cell[] => [
    w(t(key === 'units' ? 'sources.bookings' : `sources.${key}`)),
    n(now[key]),
    n(before[key]),
  ];
  const funnel = (f: FunnelAnswer) => ({
    name: pickName(locale, f),
    head: [t('cols.stage'), t('cols.cards'), t('cols.value'), t('cols.toNext')],
    rows: f.stages.map((s) => [w(pickName(locale, s)), n(s.count), n(s.value_sar), pct(s.next)]),
  });
  /** What the sheet's chip says (V611): some of the period's costs are not known yet. It stands over the table (V362). */
  const mark = (m: Money) => (Number(m.provisional.units) > 0 ? { name: t('provisional') } : {});
  const partOf = (s: Section): Omit<Part, 'title'> => {
    if (s.closed || !s.data) return { tables: [], lines: [t('closed')] };
    switch (s.type) {
      case 'results':
        return {
          lines: [],
          tables: [
            {
              ...mark(s.data.now),
              head: [t('cols.figure'), t('cols.thisPeriod'), t('cols.yearBefore')],
              rows: (['revenue', 'cost', 'profit', 'units'] as const).map((k) => money(k, s.data!.now, s.data!.before)),
            },
          ],
        };
      case 'kpi_pace':
        return {
          lines: s.data.rows.length ? [] : [t('none')],
          tables: s.data.rows.length
            ? [
                {
                  head: [t('cols.kpi'), t('responsible'), t('cols.target'), t('cols.actual'), t('cols.pace')],
                  rows: s.data.rows.map((k) => [
                    named(k),
                    w(person(k.person_id)),
                    n(k.target, k.unit === 'percent' ? '%' : ''),
                    n(k.actual, k.unit === 'percent' ? '%' : ''),
                    pct(k.pace),
                  ]),
                },
              ]
            : [],
        };
      case 'pipeline':
        return {
          lines: [],
          tables: s.data.boards.map((b) => {
            const board = funnel(b);
            const { as_of } = s.data!;
            return as_of ? { ...board, name: `${board.name} · ${t('asItStood', { day: day_(as_of) })}` } : board;
          }),
        };
      case 'achievements':
        return {
          lines: s.data.total ? [] : [t('none')],
          tables: s.data.total
            ? [
                {
                  // the whole department's (V734)
                  name: [
                    `${t('department')} ${s.data.total}`,
                    ...s.data.categories.map((c) => `${pickName(locale, c)} ${c.count}`),
                  ].join(' · '),
                  head: [t('cols.achievement'), t('cols.number'), t('cols.date')],
                  rows: s.data.rows.map((a) => [w((locale === 'ar' && a.ar) || a.en), w(a.number), w(day_(a.on))]),
                },
              ]
            : [],
        };
      case 'plan_indicators':
        return {
          lines: s.data.rows.length ? [] : [t('none')],
          tables: s.data.rows.length
            ? [
                {
                  head: [t('cols.indicator'), t('cols.target'), t('cols.actual'), t('cols.pace'), t('cols.status')],
                  rows: s.data.rows.map((i) => [
                    named(i),
                    n(i.target, i.percent ? '%' : ''),
                    n(i.actual, i.percent ? '%' : ''),
                    pct(i.pace),
                    w(t(`status.${i.status}`)),
                  ]),
                },
              ]
            : [],
        };
      case 'finance_summary':
        return {
          lines: [],
          tables: [
            {
              ...mark(s.data),
              head: [
                t('cols.month'),
                t('sources.revenue'),
                t('sources.cost'),
                t('sources.profit'),
                t('sources.bookings'),
              ],
              rows: (s.data.months ?? []).map((m) => [
                w(formatDate(noon(m.month_on), locale, { day: undefined, month: 'long', year: 'numeric' })),
                n(m.revenue),
                n(m.cost),
                n(m.profit),
                n(m.units),
              ]),
            },
          ],
        };
      default:
        return {
          tables: [],
          lines: s.data.lines.length
            ? s.data.lines.map((l) =>
                [
                  l.body,
                  l.person_id ? person(l.person_id) : null,
                  l.on ? day_(l.on) : null,
                  s.type === 'challenges' ? t(l.open ? 'open' : 'solved') : null,
                ]
                  .filter(Boolean)
                  .join(' · '),
              )
            : [t('none')],
        };
    }
  };
  return {
    rtl: locale === 'ar',
    number: r.number ?? t('draft'),
    title: reportName(r.kind, locale, t),
    period: periodName(r.kind, r.from, locale, t, false, r.year_start),
    facts: [
      [t('number'), r.number ?? t('noNumber')],
      [t('version'), String(r.edition)],
      ...(r.corrects ? [[t('corrects'), r.corrects.number] as [string, string]] : []),
      ...(r.reason ? [[t('reason'), r.reason.replace(/\s+/g, ' ')] as [string, string]] : []),
      ...(r.replaced_by ? [[t('replacedBy'), r.replaced_by.number] as [string, string]] : []),
      [t('periodWord'), `${day_(r.from)} – ${day_(r.to)}`],
      [t('issued'), day_(r.issued_on)],
      [t('issuedBy'), person(r.issued_by)],
    ],
    parts: [
      ...r.sections.map((s) => ({ title: sectionName(s, r.kind.months, locale, t), ...partOf(s) })),
      ...(r.corrects
        ? [
            {
              title: t('changes.from', { number: r.corrects.number }),
              tables: [],
              lines: [
                ...(r.corrects.changes.length
                  ? changesOf(r.corrects.changes, r.kind.months, locale, t, person).flatMap((g) =>
                      g.lines.map((l) => `${g.title} · ${l}`),
                    )
                  : [t('changes.none')]),
                ...(partlyClosed(r) ? [t('changes.closed')] : []),
              ],
            },
          ]
        : []),
    ],
  };
}

/** The figures as a spreadsheet file: a byte-order mark first, so Arabic opens as Arabic; a number stays a number. */
export function csvOf(o: Outline): string {
  const row = (cells: (string | number)[]) => cells.map(csvCell).join(',');
  const out = [row([o.title, o.period]), ...o.facts.map((f) => row(f)), ''];
  o.parts.forEach((p, i) => {
    out.push(row([`${i + 1}`, p.title]));
    for (const l of p.lines) out.push(row([l]));
    for (const t of p.tables) {
      if (t.name) out.push(row([t.name]));
      out.push(row(t.head), ...t.rows.map((r) => row(r.map((c) => c.n ?? c.text))));
    }
    out.push('');
  });
  return `\ufeff${out.join('\r\n')}`;
}
