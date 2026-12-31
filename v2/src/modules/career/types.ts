// What the Career view reads (api.career_view, Landing 75). Every figure is the database's; nothing is worked out here.
import type { Step } from '@/modules/appraisal/scoring';
import type { CAREER_BLOCKS } from './module';

export type CareerBlockType = (typeof CAREER_BLOCKS)[number];
export type CareerBlock = { type: CareerBlockType; title_en: string; title_ar: string; rows: number };
export type Scoring = 'ratio' | 'points' | 'rating' | 'pass_fail';

type Item = {
  id: string;
  title_en: string;
  title_ar: string;
  unit: string | null;
  scoring: Scoring;
  rating_max: number | null;
  target: number | null;
  actual: number | null;
  pct: number | null;
};
export type CompanyKpi = Item;
export type Strength = Item & {
  direction: 'higher' | 'lower';
  achievement: { id: string; number: string; title: string; happened_on: string } | null;
};
export type CareerCycle = {
  /** The appraisal of this person in this cycle. */
  id: string;
  name: string;
  starts_on: string;
  ends_on: string;
  step: Step;
  /** The name its cycle gave the step (V891); absent while the database is older than the site. */
  step_name?: { title_en: string; title_ar: string } | null;
  /** Null until there is a whole result this reader may see. */
  result: { pct: number; grade: string | null; passed: boolean } | null;
  counted: number | null;
  /** The first day of the appraisal year whose evidence page holds these achievements. */
  evidence_from: string | null;
  company_kpis: CompanyKpi[] | null;
};
export type CareerPerson = { id: string; full_name_en: string; full_name_ar: string | null; me: boolean };
export type CareerView = {
  person: CareerPerson;
  people: CareerPerson[];
  can_edit: boolean;
  blocks: CareerBlock[];
  cycles_on_record: number;
  /** The newest first. */
  cycles: CareerCycle[];
  strengths: Strength[] | null;
  strengths_cycle: string | null;
};
