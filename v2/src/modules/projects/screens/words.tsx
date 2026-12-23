'use client';
import { Check, CircleCheck, Pause } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { formatDate, formatMoney, formatNumber } from '@/core/i18n/format';
import { nameOf, type OrgPerson } from '@/modules/org/types';
import { StatusChip, type Tone } from '@/ui/Chip';
import { progressOf } from '../project';
import type { Category, Column, Health, Project } from '../types';

type Lang = 'en' | 'ar';
export const partnerOf = (p: Pick<Project, 'partner_en' | 'partner_ar'>, locale: string) =>
  (locale === 'ar' && p.partner_ar ? p.partner_ar : p.partner_en) ?? '';
export const statusOf = (p: Pick<Project, 'status_en' | 'status_ar'>, locale: string) =>
  locale === 'ar' ? p.status_ar : p.status_en;

const TONE: Record<Category, Tone> = {
  planned: 'neutral',
  active: 'success',
  on_hold: 'warning',
  done: 'neutral',
  cancelled: 'neutral',
};
/** A project's status: its own name, in the look of what it counts as. */
export function StatusPill({ project }: { project: Pick<Project, 'category' | 'status_en' | 'status_ar'> }) {
  const locale = useLocale();
  const Icon = { active: CircleCheck, done: Check, on_hold: Pause, planned: null, cancelled: null }[project.category];
  return (
    <StatusChip tone={TONE[project.category]}>
      {Icon ? <Icon aria-hidden="true" /> : null}
      {statusOf(project, locale)}
    </StatusChip>
  );
}
export const HEALTH_TONE: Record<Health, Tone> = { on_track: 'success', at_risk: 'warning', off_track: 'danger' };

/** The bar under a project's percent; the numbers beside it say the same in words. */
export function ProgressBar({ value, className }: { value: number; className?: string }) {
  return (
    <span className={`block h-1.5 overflow-hidden rounded-pill bg-pressed ${className ?? ''}`} aria-hidden="true">
      <span className="block h-full rounded-pill bg-primary" style={{ inlineSize: `${value}%` }} />
    </span>
  );
}

/** A column's words for a project, '' when there is nothing to say. */
export function useColumnWords(people: OrgPerson[]) {
  const locale = useLocale() as Lang;
  const t = useTranslations('pages.projects');
  const person = (id: string | undefined | null) => {
    const p = people.find((x) => x.id === id);
    return p ? nameOf(p, locale) : '';
  };
  return (p: Project, c: Column): string => {
    if (c.built_in)
      switch (c.key) {
        case 'number':
          return p.number;
        case 'name':
          return p.name;
        case 'partner':
          return partnerOf(p, locale);
        case 'owner':
          return person(p.owner_id);
        case 'status':
          return statusOf(p, locale);
        case 'type':
          return t(`types.${p.work_type}`);
        case 'value':
          return p.value_sar === null ? '' : formatMoney(Number(p.value_sar), locale);
        case 'progress':
          return `${formatNumber(progressOf(p), locale)}%`;
        default:
          return [p.start_on, p.due_on].map((d) => (d ? formatDate(d, locale) : '')).join(' ');
      }
    const v = p.columns[c.key];
    if (!v) return '';
    if (c.kind === 'person') return person(v);
    if (c.kind === 'date') return formatDate(v, locale);
    if (c.kind === 'number') return formatNumber(Number(v), locale, { maximumFractionDigits: 2 });
    if (c.kind === 'list') {
      const o = c.options.find((x) => x.key === v);
      return o ? (locale === 'ar' ? o.ar : o.en) : '';
    }
    return v;
  };
}
