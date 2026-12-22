'use client';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { formatDate, formatMoney, formatNumber } from '@/core/i18n/format';
import { buttonVariants } from '@/ui/Button';
import { StatusChip } from '@/ui/Chip';
import { cn } from '@/ui/cn';
import { DataState } from '@/ui/DataState';
import { PageHeader } from '@/ui/PageHeader';
import { Select } from '@/ui/Select';
import { sectionsOf, type AppraisalEvidence as Evidence, type AppraisalPerson } from '../types';
import { AppraisalTabs } from './AppraisalTabs';

const day = (d: string, locale: 'en' | 'ar') =>
  formatDate(`${d}T12:00:00+03:00`, locale, { day: 'numeric', month: 'short', year: 'numeric' });

/**
 * The appraisal, first version (Landing 62; V666): a person's own achievements of an appraisal cycle (1 April to 31
 * March), grouped by appraisal section, each marked when it does not count (no date, no evidence — V68), with the
 * department's KPIs of the cycle beside them and the person's own counted share of each. Seen by the person, their
 * direct manager and an admin (V96): the database decides, this page draws what it was given and changes nothing.
 */
export function AppraisalEvidence({ answer, cycle, person }: { answer: Evidence; cycle: string; person: string }) {
  const t = useTranslations('pages.appraisal');
  const tc = useTranslations();
  const locale = useLocale() as 'en' | 'ar';
  const router = useRouter();
  const name = (p: { full_name_en: string; full_name_ar: string | null }) =>
    (locale === 'ar' && p.full_name_ar) || p.full_name_en;
  const hrefOf = (c: string, p: string) => `/appraisal?cycle=${c}${p ? `&person=${p}` : ''}`;
  const sections = sectionsOf(answer.achievements);
  const who = answer.person;
  const choosable = answer.people.length > 1;
  const stat = (label: string, value: string, key: string) => (
    <div
      className="flex min-w-32 flex-col gap-0.5 rounded-md border border-border bg-raised p-3"
      data-appraisal-stat={key}
    >
      <span className="text-sm text-muted">{label}</span>
      <span className="font-data text-xl font-semibold">{value}</span>
    </div>
  );
  return (
    <>
      <PageHeader
        title={tc('nav.appraisal')}
        meta={
          <span data-appraisal-cycle={answer.cycle.label}>
            {name(who)} ·{' '}
            {t('cycleOf', {
              label: answer.cycle.label,
              from: day(answer.cycle.start, locale),
              to: day(answer.cycle.end, locale),
            })}
          </span>
        }
      />
      <AppraisalTabs value="evidence" />
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <div className="flex items-center gap-2" role="group" aria-label={t('cycle')} data-appraisal-cycles>
          <span className="text-sm text-muted">{t('cycle')}</span>
          {answer.cycles.map((c) => {
            const label = `${c.slice(0, 4)}-${String(Number(c.slice(0, 4)) + 1).slice(2)}`;
            const here = c === answer.cycle.start;
            return (
              <Link
                key={c}
                href={hrefOf(c, person)}
                aria-current={here ? 'true' : undefined}
                className={cn(
                  buttonVariants({ variant: here ? 'secondary' : 'ghost', size: 'sm' }),
                  'font-data max-sm:h-11',
                  here && 'border-sel bg-sel text-on-sel hover:bg-sel',
                )}
              >
                {label}
              </Link>
            );
          })}
        </div>
        {choosable ? (
          <div className="flex items-center gap-2" data-appraisal-people>
            <span className="text-sm text-muted">{t('person')}</span>
            <Select
              className="w-56"
              aria-label={t('person')}
              value={who.id}
              options={answer.people.map((p: AppraisalPerson) => ({ value: p.id, label: name(p) }))}
              onValueChange={(id) => router.push(hrefOf(cycle, id))}
            />
          </div>
        ) : null}
      </div>

      <div className="flex flex-wrap gap-3" data-appraisal-totals>
        {stat(t('counted'), formatNumber(answer.totals.counted, locale), 'counted')}
        {stat(t('noDate'), formatNumber(answer.totals.undated, locale), 'undated')}
        {stat(t('noEvidence'), formatNumber(answer.totals.no_evidence, locale), 'no_evidence')}
        {stat(t('dealValue'), formatMoney(answer.totals.deal_value, locale), 'deal_value')}
      </div>
      <p className="text-sm text-muted">{t('rule')}</p>

      <section aria-labelledby="appraisal-achievements" className="flex flex-col gap-4" data-appraisal-achievements>
        <h2 id="appraisal-achievements" className="font-display text-lg font-semibold">
          {t('title')}
        </h2>
        {sections.length === 0 ? (
          <DataState kind="empty" message={t('empty')} />
        ) : (
          sections.map((s) => (
            <div key={s.key} className="flex flex-col gap-3" data-appraisal-section={s.key}>
              <h3 className="text-base font-semibold">
                {s.section ? t('sectionOf', { code: s.section }) : t('sectionDepartment')}{' '}
                <span className="font-data font-normal text-muted">· {formatNumber(s.counted, locale)}</span>
              </h3>
              {s.categories.map((c) => (
                <div key={c.id} className="flex flex-col gap-1" data-appraisal-category={c.code}>
                  <h4 className="text-sm font-medium text-muted">
                    {locale === 'ar' ? c.name_ar : c.name_en} · {t('count', { count: c.rows.length })}
                  </h4>
                  <ul className="flex flex-col divide-y divide-border rounded-md border border-border bg-raised">
                    {c.rows.map((r) => (
                      <li
                        key={r.id}
                        className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 p-3"
                        data-appraisal-row={r.id}
                        data-counted={r.counted ? 'true' : 'false'}
                      >
                        <div className="flex min-w-0 flex-col">
                          {r.linkable ? (
                            <Link href={`/kpis/achievements/${r.id}`} className="truncate text-link hover:underline">
                              {r.title}
                            </Link>
                          ) : (
                            <span className="truncate">{r.title}</span>
                          )}
                          <span className="font-data text-sm text-muted">
                            {r.number}
                            {r.happened_on ? ` · ${day(r.happened_on, locale)}` : ''}
                          </span>
                        </div>
                        {r.undated ? (
                          <StatusChip tone="warning">{t('notCountedNoDate')}</StatusChip>
                        ) : r.no_evidence ? (
                          <StatusChip tone="warning">{t('notCountedNoEvidence')}</StatusChip>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          ))
        )}
      </section>

      <section aria-labelledby="appraisal-kpis" className="flex flex-col gap-3" data-appraisal-kpis>
        <h2 id="appraisal-kpis" className="font-display text-lg font-semibold">
          {t('kpisTitle')}
        </h2>
        {answer.kpis.length === 0 ? (
          <DataState kind="empty" message={t('kpisEmpty')} />
        ) : (
          <div className="overflow-x-auto rounded-md border border-border bg-raised">
            <table className="w-full min-w-96 text-start text-sm">
              <thead className="text-muted">
                <tr>
                  <th className="p-3 text-start font-medium">{t('kpi')}</th>
                  <th className="p-3 text-end font-medium">{t('kpiTarget')}</th>
                  <th className="p-3 text-end font-medium">{t('kpiActual')}</th>
                  <th className="p-3 text-end font-medium">{t('kpiMine')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {answer.kpis.map((k) => (
                  <tr key={`${k.category_id}:${k.year}`} data-appraisal-kpi={k.code}>
                    <td className="p-3">{locale === 'ar' ? k.name_ar : k.name_en}</td>
                    <td className="font-data p-3 text-end">{formatNumber(k.target, locale)}</td>
                    <td className="font-data p-3 text-end">{formatNumber(k.actual, locale)}</td>
                    <td className="font-data p-3 text-end">{formatNumber(k.mine, locale)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
