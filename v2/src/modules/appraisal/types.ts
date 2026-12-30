import type { TypedUnit } from '@/modules/perf/pace';

/**
 * The appraisal's evidence view (Landing 62; V666): what `api.appraisal_evidence` answers, and the grouping the page
 * draws — a person's own achievements of a cycle by appraisal section, each flagged when it does not count (V68).
 */
export type AppraisalAchievement = {
  id: string;
  number: string;
  title: string;
  happened_on: string | null;
  day: string;
  category_id: string;
  category_code: string;
  category_en: string;
  category_ar: string;
  scope: 'department' | 'personal';
  section: string | null;
  deal_value: number | null;
  undated: boolean;
  no_evidence: boolean;
  counted: boolean;
  linkable: boolean;
};

export type AppraisalKpi = {
  category_id: string;
  code: string;
  name_en: string;
  name_ar: string;
  year: number;
  /** Set for a KPI whose result is typed (Landing 62f): it has no counted share of one's own. */
  unit?: TypedUnit | null;
  target: number | null;
  actual: number | null;
  mine: number | null;
};

export type AppraisalPerson = { id: string; full_name_en: string; full_name_ar: string | null; me: boolean };

export type AppraisalEvidence = {
  person: {
    id: string;
    full_name_en: string;
    full_name_ar: string | null;
    job_title_en: string | null;
    job_title_ar: string | null;
    department_id: string;
    me: boolean;
  };
  cycle: { start: string; end: string; label: string };
  cycles: string[];
  totals: { all: number; counted: number; undated: number; no_evidence: number; deal_value: number };
  achievements: AppraisalAchievement[];
  kpis: AppraisalKpi[];
  people: AppraisalPerson[];
};

export type EvidenceCategory = {
  id: string;
  code: string;
  name_en: string;
  name_ar: string;
  rows: AppraisalAchievement[];
  counted: number;
};
/** One section of the page: a personal category's appraisal section (by its code), or the department's own work. */
export type EvidenceSection = { key: string; section: string | null; categories: EvidenceCategory[]; counted: number };

/**
 * The achievements grouped: the personal sections first (by their code), then the department's work; inside a section,
 * by category in the order the achievements arrive (newest day first), each category keeping that order. A personal
 * category with no section name is never made up: it sits with the department's work.
 */
export function sectionsOf(rows: readonly AppraisalAchievement[]): EvidenceSection[] {
  const sections = new Map<string, EvidenceSection>();
  for (const r of rows) {
    const section = r.scope === 'personal' ? r.section : null;
    const key = section ?? '';
    let s = sections.get(key);
    if (!s) {
      s = { key: key || 'department', section, categories: [], counted: 0 };
      sections.set(key, s);
    }
    let c = s.categories.find((x) => x.id === r.category_id);
    if (!c) {
      c = {
        id: r.category_id,
        code: r.category_code,
        name_en: r.category_en,
        name_ar: r.category_ar,
        rows: [],
        counted: 0,
      };
      s.categories.push(c);
    }
    c.rows.push(r);
    if (r.counted) {
      c.counted += 1;
      s.counted += 1;
    }
  }
  return [...sections.values()].sort((a, b) => {
    if (a.section === null) return 1;
    if (b.section === null) return -1;
    return a.section.localeCompare(b.section);
  });
}

/** `?cycle=` must be a whole date; the database finds the cycle that holds it. */
export const CYCLE_DAY = /^\d{4}-\d{2}-\d{2}$/;
export const PERSON_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
