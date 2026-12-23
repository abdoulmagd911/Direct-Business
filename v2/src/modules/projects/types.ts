// What api.projects_screen and api.project answer (V706–V709).
import type { FieldKind, FieldOption, Named } from '@/modules/pipeline/types';
import type { Meaning } from '@/modules/tasks/types';

export type Category = 'planned' | 'active' | 'on_hold' | 'done' | 'cancelled';
export type Status = Named & {
  id: string;
  key: string;
  /** What the status counts as; never changed (V401). */
  category: Category;
  shown: boolean;
  /** How many live projects stand at it, whoever sees them. */
  projects: number;
  version: number;
};
export type Column = Named & {
  id: string;
  key: string;
  kind: FieldKind;
  built_in: boolean;
  options: FieldOption[];
  shown: boolean;
  version: number;
};
export type Section = Named & { id: string; key: string; built_in: boolean; shown: boolean; version: number };
export type Layout = { statuses: Status[]; columns: Column[]; sections: Section[] };
export type Health = 'on_track' | 'at_risk' | 'off_track';
export type Update = { health: Health; line: string; happened_on: string; by: string };
export type Can = { add: boolean; edit_layout: boolean; assign: boolean };

export type Project = {
  id: string;
  number: string;
  name: string;
  description: string | null;
  work_type: 'client' | 'internal';
  partner_id: string | null;
  partner_en: string | null;
  partner_ar: string | null;
  owner_id: string;
  department_id: string;
  status: string;
  status_en: string;
  status_ar: string;
  category: Category;
  start_on: string | null;
  due_on: string | null;
  value_sar: number | null;
  /** The added columns' values, by the column's key. */
  columns: Record<string, string>;
  health: Update | null;
  tasks_done: number;
  tasks_total: number;
  may_edit: boolean;
  version: number;
};
export type ProjectTask = {
  id: string;
  number: string;
  title: string;
  owner_id: string | null;
  due_on: string | null;
  status: string;
  meaning: Meaning;
  blocked_reason: string | null;
  open_action_items: number;
  may_act: boolean;
  version: number;
};
export type Happening = {
  kind: 'created' | 'status' | 'changed' | 'person' | 'update' | 'task_done' | 'file';
  at: string;
  by: string | null;
  what_en: string | null;
  what_ar: string | null;
};
export type ProjectCard = { entity: 'deal' | 'tender' | 'opportunity'; id: string; number: string; title: string };
/** One project's page (api.project). */
export type ProjectDetail = Project & {
  layout: Layout;
  can: Can;
  /** What is written in the added sections, by the section's key. */
  sections: Record<string, string>;
  people: { id: string; part: 'responsible' | 'member' }[];
  card: ProjectCard | null;
  tasks: ProjectTask[];
  activity: Happening[];
  health_history: Update[];
};
export type ProjectsAnswer = { layout: Layout; can: Can; projects: Project[] };
