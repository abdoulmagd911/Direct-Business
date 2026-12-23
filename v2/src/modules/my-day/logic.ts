import { START_RULES } from '@/core/settings/rules';
import { DEFAULT_WEEKEND_NUMBERS, type Weekend } from '@/core/settings/week';
import { TURN_KINDS, type MyDayAnswer, type TodayTask, type MyNote, type NoteLink, type TurnKind } from './types';

/** Every block on My day draws this many rows at most, then a "more" link (V433: 5–7 rows, Comfortable, never cramped). */
export const BLOCK_ROWS = 7;

export function blockOf<T>(rows: T[], total: number): { rows: T[]; more: boolean } {
  return { rows: rows.slice(0, BLOCK_ROWS), more: Math.max(total, rows.length) > BLOCK_ROWS };
}

/**
 * Turn into (V433): a logged meeting or call and a reminder now. A task, an action item and an achievement wait on their
 * own flag — set when their Turn into dialog and the database door accept them (`note_turn_into` answers `not_yet` for
 * all three until then) — not on their page being built, which only gives the + menu and the record address (V270,
 * V377). Until its flag is set the menu leaves a kind out, never greyed (GC-1, cut 3, V605 (3)).
 */
export const TURN_NEEDS: Partial<Record<TurnKind, string>> = {
  task: 'tasks.turn_into_task',
  action_item: 'tasks.turn_into',
  achievement: 'kpis.turn_into',
};

/**
 * The Turn into flags that are set: their dialog and their database door are both in (V605 (3)) — an achievement
 * (V381), a task (V226: the task door and the checklist option are live in production since 7 Oct) and an item on a
 * task's checklist (V647: the database door has taken it since 3 Oct; the picker is in).
 */
export const TURN_READY: ReadonlySet<string> = new Set(['kpis.turn_into', 'tasks.turn_into_task', 'tasks.turn_into']);

export function turnLive(kind: TurnKind, built: ReadonlySet<string>): boolean {
  const flag = TURN_NEEDS[kind];
  return !flag || built.has(flag);
}

/** The Turn into kinds the menu offers: a kind whose flag is not set is left out, never greyed (GC-1, cut 3). */
export const liveKinds = (built: ReadonlySet<string>): TurnKind[] => TURN_KINDS.filter((k) => turnLive(k, built));

/** A note's line: its title, else its first words, else its first checklist row. */
export function noteTitle(n: Pick<MyNote, 'title' | 'body' | 'items'>): string {
  return (
    n.title?.trim() || n.body?.trim().split('\n')[0]?.trim() || n.items.find((i) => i.text.trim())?.text.trim() || ''
  );
}

/**
 * A text cut to at most `max` characters between words — never in the middle of one (Landing 34, item 22). `head` ends at
 * the last space at or before the cap and `rest` is everything after it, so nothing is lost. Only one unbroken word longer
 * than the cap (a web address) is cut inside, there being no space to cut at.
 */
export function cutAtWord(text: string, max: number): { head: string; rest: string } {
  if (text.length <= max) return { head: text, rest: '' };
  // one character past the cap is looked at too: a space right there means a word ended exactly at the cap
  const lead = /^[\s\S]*\s/u.exec(text.slice(0, max + 1));
  const at = lead && lead[0].trim() ? lead[0].length - 1 : max;
  return { head: text.slice(0, at).trimEnd(), rest: text.slice(at).trim() };
}

/** The whole note as one text, for the line of the activity it becomes. */
export function noteText(n: Pick<MyNote, 'title' | 'body' | 'items'>): string {
  return [n.title?.trim(), n.body?.trim(), ...n.items.map((i) => `- ${i.text.trim()}`)].filter(Boolean).join('\n');
}

export function checklistCount(n: Pick<MyNote, 'items'>): { done: number; total: number } {
  return { done: n.items.filter((i) => i.done).length, total: n.items.length };
}

/**
 * The count on a checklist's card: the action items of the task it became when it made some (they are what gets ticked
 * once it is a task), else its own rows.
 */
export function cardCount(n: Pick<MyNote, 'items' | 'task_items'>): { done: number; total: number } {
  return n.task_items?.total ? n.task_items : checklistCount(n);
}

/** Where a "turned into" chip leads: a logged call or meeting opens its organisation's record; a reminder has no page. */
export function linkRoute(link: NoteLink): string | null {
  // the call a note became is a line of the organisation's Activity: the chip opens it there
  if (link.entity === 'activity' && link.partner_id) return `/partners/${link.partner_id}?tab=activity`;
  if (link.entity === 'achievement') return `/kpis/achievements/${link.id}`;
  if ((link.entity === 'task' || link.entity === 'action_item') && link.number) return `/tasks/${link.number}`;
  return null;
}

/** A note's own page, under My day: where a "from note" chip and a note's row lead. */
export const noteRoute = (id: string) => `/my-day/notes/${id}`;

/**
 * Wrap up today (V433) walks my open captures: api.my_day's Me answer is already the notes not done and due by today, and
 * what a meeting finished or a note turned into something has been handled.
 */
export function openCaptures(notes: MyNote[]): MyNote[] {
  return notes.filter((n) => n.mine && !n.finished_at && n.links.length === 0);
}

/** Whether a day (at noon UTC) is one of the weekend's. */
export const isWeekend = (d: Date, weekend: Weekend): boolean => weekend.some((n) => n === d.getUTCDay());

/**
 * The next working day in Riyadh: the first day after `day` outside the weekend (Settings › Work, "Weekend days",
 * Landing 83) — Sunday after a Thursday with Friday and Saturday off. Mirrors core.next_working_day.
 */
export function nextWorkingDay(day: string, weekend: Weekend = DEFAULT_WEEKEND_NUMBERS): string {
  const d = new Date(`${day}T12:00:00Z`);
  do d.setUTCDate(d.getUTCDate() + 1);
  while (isWeekend(d, weekend));
  return d.toISOString().slice(0, 10);
}

export type TodayGroups = { overdue: TodayTask[]; today: TodayTask[]; next: TodayTask[] };

/**
 * The Today block's three groups (Overdue, Today, Next). The database already names each task's group by its Riyadh due
 * day (D3); a task without one is grouped here from `day` — Riyadh's date, never the browser's (V40, D20). Tasks I only
 * help on are not mine to chase and stay out.
 */
export function todayGroups(tasks: TodayTask[], day: string): TodayGroups {
  const out: TodayGroups = { overdue: [], today: [], next: [] };
  for (const t of tasks) {
    if (t.role === 'helper' || t.group === 'helping') continue;
    const g = t.group ?? (!t.due_on ? 'next' : t.due_on < day ? 'overdue' : t.due_on === day ? 'today' : 'next');
    out[g].push(t);
  }
  return out;
}

/** The Today list's four boxes, in the order they are drawn (V661, V514 (4)). */
export const TODAY_BOXES = ['do_now', 'plan_it', 'quick', 'later'] as const;
export type TodayBox = (typeof TODAY_BOXES)[number];

/** Whole days from `day` to `due` (both Riyadh dates, YYYY-MM-DD); negative when overdue. */
function daysUntil(due: string, day: string): number {
  return Math.round((Date.parse(`${due}T00:00:00Z`) - Date.parse(`${day}T00:00:00Z`)) / 86_400_000);
}

/**
 * One task's box (V661). Urgent is overdue, or due within the days set in Settings › Work (V514 (2), Landing 84): starred and urgent = Do now; starred = Plan it; urgent = Quick or hand off; else Later.
 */
export function todayBox(
  t: Pick<TodayTask, 'starred' | 'due_on'>,
  day: string,
  urgentDays: number = START_RULES.urgent_days,
): TodayBox {
  const urgent = !!t.due_on && daysUntil(t.due_on, day) <= urgentDays;
  if (t.starred) return urgent ? 'do_now' : 'plan_it';
  return urgent ? 'quick' : 'later';
}

/**
 * The Today list sorted into its four boxes (V661): my own tasks, each box by due day then number. Tasks I only help on
 * are not mine to chase and stay out, as in `todayGroups`.
 */
export function todayBoxes(
  tasks: TodayTask[],
  day: string,
  urgentDays: number = START_RULES.urgent_days,
): Record<TodayBox, TodayTask[]> {
  const out: Record<TodayBox, TodayTask[]> = { do_now: [], plan_it: [], quick: [], later: [] };
  for (const t of tasks) {
    if (t.role === 'helper' || t.group === 'helping') continue;
    out[todayBox(t, day, urgentDays)].push(t);
  }
  for (const b of TODAY_BOXES) out[b].sort(byDueThenNumber);
  return out;
}

/** The order inside a box or a group of Today's three: the nearest due day first (no day last), then the task number. */
const byDueThenNumber = (x: TodayTask, y: TodayTask) =>
  (x.due_on ?? '9999').localeCompare(y.due_on ?? '9999') || x.number.localeCompare(y.number);

/** Today's three (Landing 34): the three groups at the top of My day, in the order they are drawn. */
export const THREE_GROUPS = ['important', 'short', 'maintenance'] as const;
export type ThreeGroup = (typeof THREE_GROUPS)[number];
export type TodaysThree = Record<ThreeGroup, TodayTask[]> & { rest: TodayTask[]; totals: Record<ThreeGroup, number> };

/**
 * Today's three — the daily practice: important, short and maintenance (three of each at the start; Settings › Work,
 * Landing 84) from the person's OWN open tasks (never the
 * ones they only help on, never a system-wide list). Landing 34b: the DATABASE picks them (`api.my_day` → `three`, from
 * my.my_three) out of ALL the person's own open tasks — Important = starred; Short = not starred and due today or
 * within the urgent days; Maintenance = the rest (overdue, later, or with no due day) — in one fixed order, so the
 * section is the same on every load. The screen picks nothing itself: the Today list it used to pick from only holds
 * this week's tasks, which is why an undated task was in no group and an overdue one counted as Short.
 * `totals` is how many each group holds in all; `rest` is what stays in the Today block below: the tasks of the Today
 * list that were not picked into the three (mine and the ones I help on), drawn once.
 */
export function todaysThree(
  three: MyDayAnswer['three'],
  tasks: TodayTask[],
  each: number = START_RULES.three_each,
): TodaysThree {
  const out: TodaysThree = {
    important: [],
    short: [],
    maintenance: [],
    rest: [],
    totals: { important: 0, short: 0, maintenance: 0 },
  };
  const picked = new Set<string>();
  for (const g of THREE_GROUPS) {
    const rows = Array.isArray(three?.[g]) ? (three?.[g] ?? []) : [];
    // the database's own order and its limit; a row without an id, or one already drawn in an earlier group, is dropped
    for (const row of rows) {
      if (!row || typeof row.id !== 'string' || picked.has(row.id) || out[g].length >= each) continue;
      picked.add(row.id);
      out[g].push(row);
    }
    const total = three?.totals?.[g];
    out.totals[g] =
      typeof total === 'number' && Number.isFinite(total) ? Math.max(Math.floor(total), out[g].length) : out[g].length;
  }
  out.rest = tasks.filter((task) => !picked.has(task.id));
  return out;
}

/** How far the day's three are worked down (Landing 53): the rows ticked done today, out of the rows drawn — "7 of 9 done today". */
export function threeProgress(three: TodaysThree): { done: number; total: number } {
  const rows = THREE_GROUPS.flatMap((g) => three[g]);
  return { done: rows.filter((task) => task.done).length, total: rows.length };
}

/** How many of a group's tasks are not drawn in Today's three (they are in the Today block or on Tasks). */
export const threeMore = (three: TodaysThree, g: ThreeGroup): number => Math.max(three.totals[g] - three[g].length, 0);

/** The person's streak as `api.my_streak` answers it: working days in a row with Today's three done. */
export type Streak = { days: number; today_done: number; target: number };

/** `api.my_streak`'s answer, read with care: anything that is not a streak (a failed read, an older database) is null — the line is then simply not drawn. */
export function readStreak(raw: unknown): Streak | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.days !== 'number' || !Number.isFinite(r.days) || r.days < 0) return null;
  const done = typeof r.today_done === 'number' && r.today_done > 0 ? Math.floor(r.today_done) : 0;
  const target = typeof r.target === 'number' && r.target > 0 ? Math.floor(r.target) : 3;
  return { days: Math.floor(r.days), today_done: done, target };
}

/** One person of my team and their streak (`api.team_streaks`). */
export type TeamStreak = {
  person_id: string;
  full_name_en: string | null;
  full_name_ar: string | null;
  days: number;
  today_done: number;
};

/** `api.team_streaks`' answer, read with care: the longest streak first, then by name; anything else is no list. */
export function readTeamStreaks(raw: unknown): TeamStreak[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (r): r is TeamStreak =>
        !!r && typeof r === 'object' && typeof r.person_id === 'string' && typeof r.days === 'number' && r.days >= 0,
    )
    .map((r) => ({ ...r, today_done: typeof r.today_done === 'number' ? r.today_done : 0 }))
    .sort((a, b) => b.days - a.days || (a.full_name_en ?? '').localeCompare(b.full_name_en ?? ''));
}

/**
 * The groups of the Today block, in the order they are drawn (P5-7, V661): the reminders that are due, then the four boxes
 * of my own tasks, then the tasks I only help on. A chip each.
 */
export const TASK_GROUPS = ['reminders', ...TODAY_BOXES, 'helping'] as const;
export type TaskGroup = (typeof TASK_GROUPS)[number];

/** The one view that comes with the page: all four groups. Which groups to show is the chips' job, so no second control repeats them. */
export const FIXED_TASK_VIEWS: Record<'all', TaskGroup[]> = { all: [] };

/** The groups a saved view keeps; an unknown word is dropped, and none at all means every group is drawn. */
export function readTaskView(query: Record<string, unknown> | undefined): TaskGroup[] {
  const raw = Array.isArray(query?.groups) ? (query!.groups as unknown[]) : [];
  return TASK_GROUPS.filter((g) => raw.includes(g));
}

/** The tasks I only help on (they are not mine to chase, so `todayGroups` leaves them out), the nearest day first. */
export function helpingTasks(tasks: TodayTask[]): TodayTask[] {
  return tasks
    .filter((t) => t.role === 'helper' || t.group === 'helping')
    .sort((a, b) => (a.due_on ?? '9999').localeCompare(b.due_on ?? '9999'));
}

/**
 * A block draws 5–7 rows, then "Show all" (V433, WRK-026): of the Today block's groups, in the order they are drawn and each
 * group's reminders before its tasks, only the first `limit` rows are kept. A group whose rows are all cut is dropped;
 * `total` is each group's full count, for the heading that counts what is overdue.
 */
export function capRows<A, B>(
  groups: readonly { key: string; reminders: readonly B[]; rows: readonly A[] }[],
  limit: number,
): { key: string; reminders: B[]; rows: A[]; total: number }[] {
  let left = limit;
  const out: { key: string; reminders: B[]; rows: A[]; total: number }[] = [];
  for (const g of groups) {
    const reminders = g.reminders.slice(0, Math.max(left, 0));
    left -= reminders.length;
    const rows = g.rows.slice(0, Math.max(left, 0));
    left -= rows.length;
    if (reminders.length || rows.length)
      out.push({ key: g.key, reminders, rows, total: g.reminders.length + g.rows.length });
  }
  return out;
}

/** What a person can decide about a row: Done, Tomorrow (the next working day) or Drop. A row with no choice is left alone. */
export type WrapChoice = 'done' | 'tomorrow' | 'drop';
export const WRAP_CHOICES: WrapChoice[] = ['done', 'tomorrow', 'drop'];
/** The word a row is shown under: a task, or what the capture was made as (V641). */
export type WrapWord = 'task' | NonNullable<MyNote['capture_kind']>;
/** The order the groups are drawn in: tasks first, then the captures by kind. */
export const WRAP_WORDS: WrapWord[] = ['task', 'note', 'idea', 'checklist', 'reminder', 'meeting'];
export type WrapItem = {
  kind: 'task' | 'note';
  word: WrapWord;
  id: string;
  title: string;
  client: string | null;
  route: string;
  number?: string;
};

/** How a row is named when it is spoken about: a task by its number, a note by its words. */
export const wrapLabel = (i: { title: string; number?: string | null }) =>
  i.number ? `${i.number} ${i.title}` : i.title;

/** The capture's own kind word: what it was captured as, or what its stored kind says on a read that predates it. */
export const captureWord = (n: MyNote): NonNullable<MyNote['capture_kind']> =>
  n.capture_kind ?? (n.kind === 'sticky' ? 'note' : n.kind);

/**
 * Wrap up v2 walks the day's tasks (mine, overdue or due today) and my open captures. The rows I only help on are
 * not mine to close, and a task due later is not today's.
 */
export function wrapItems(tasks: TodayTask[], notes: MyNote[]): WrapItem[] {
  const mine = tasks
    .filter((t) => t.role === 'owner' && (t.group === 'overdue' || t.group === 'today'))
    .map((t): WrapItem => ({
      kind: 'task',
      word: 'task',
      id: t.id,
      title: t.title,
      client: t.partner_name,
      route: `/tasks/${t.number}`,
      number: t.number,
    }));
  const captured = openCaptures(notes).map((n): WrapItem => ({
    kind: 'note',
    word: captureWord(n),
    id: n.id,
    title: noteTitle(n),
    client: null,
    route: noteRoute(n.id),
  }));
  return [...mine, ...captured];
}

/** The rows grouped by their kind word, in the fixed order; a kind with no rows has no group. */
export function wrapGroups(items: WrapItem[]): { word: WrapWord; items: WrapItem[] }[] {
  return WRAP_WORDS.map((word) => ({ word, items: items.filter((i) => i.word === word) })).filter(
    (g) => g.items.length > 0,
  );
}

/** The one request for the lot: api.wrap_up's items — only the rows the person chose; the rest stay as they are. */
export function wrapPayload(items: WrapItem[], states: Record<string, WrapChoice | undefined>) {
  return items.flatMap((i) => {
    const choice = states[i.id];
    return choice ? [{ kind: i.kind, id: i.id, choice }] : [];
  });
}

/** What one Save will do, counted from the choices made, so no one re-dates the list without seeing it. */
export function wrapSummary(items: WrapItem[], states: Record<string, WrapChoice | undefined>) {
  const out = { done: 0, tomorrow: 0, drop: 0 };
  for (const p of wrapPayload(items, states)) out[p.choice] += 1;
  return out;
}

/**
 * After a refused Save the rows are read again: the ones that are gone (no longer mine, or closed meanwhile) are named
 * and left out; every other choice is kept, so one more tap saves the rest.
 */
export function wrapRecover(before: WrapItem[], after: WrapItem[]) {
  const still = new Set(after.map((i) => i.id));
  return { gone: before.filter((i) => !still.has(i.id)), items: after };
}

/**
 * "The rest of today", grouped by kind (Landing 53, the boards of the design session). A task's kind is its own type
 * from the Settings list; a task with no type sits under Other. A follow-up — a reminder about a record — sits with the
 * Follow-up tasks; a plain reminder has its own group, first. The kinds stand in the order of the list in Settings
 * (Landing 84: `kinds` of `api.my_day`); one the list does not name follows by name; Other is last. A kind with nothing
 * has no group.
 */
/** The kind a follow-up reminder is listed under, and the one a task with no type is listed under. */
export const FOLLOW_UP_KIND = 'follow_up';
export const OTHER_KIND = 'other';
export type KindGroup<R> = {
  /** `reminders`, a task type's key, or `other`. */
  key: string;
  /** The type's own name from Settings, for a kind the catalog has no heading for. */
  name_en: string | null;
  name_ar: string | null;
  reminders: R[];
  rows: TodayTask[];
};

export function restByKind<R extends { about: unknown }>(
  tasks: TodayTask[],
  reminders: R[],
  order: readonly string[] = [],
): KindGroup<R>[] {
  const groups = new Map<string, KindGroup<R>>();
  const of = (key: string, en: string | null = null, ar: string | null = null) => {
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { key, name_en: en, name_ar: ar, reminders: [], rows: [] }));
    return g;
  };
  for (const r of reminders) of(r.about ? FOLLOW_UP_KIND : 'reminders').reminders.push(r);
  for (const task of tasks) of(task.type || OTHER_KIND, task.type_en ?? null, task.type_ar ?? null).rows.push(task);
  for (const g of groups.values()) {
    // a group first made by a reminder learns its name from its first task
    const named = g.rows.find((task) => task.type_en || task.type_ar);
    if (named) Object.assign(g, { name_en: named.type_en ?? null, name_ar: named.type_ar ?? null });
    g.rows.sort(byDueThenNumber);
  }
  const rank = (g: KindGroup<R>) => {
    if (g.key === 'reminders') return -1;
    if (g.key === OTHER_KIND) return Infinity;
    const at = order.indexOf(g.key);
    return at < 0 ? order.length : at;
  };
  return [...groups.values()].sort(
    (a, b) => rank(a) - rank(b) || (a.name_en ?? a.key).localeCompare(b.name_en ?? b.key),
  );
}

/** How a block is grouped on My day: by kind (the boards' default) or by priority — the four boxes of V661. */
export const REST_VIEWS = ['kind', 'priority'] as const;
export type RestView = (typeof REST_VIEWS)[number];

/**
 * How "The rest of today" opens (Landing 68, B2): what the database says for this person — their own choice, else the
 * workspace's setting `my_day.rest_view` (`api.my_day`'s `rest_view`). An answer that says nothing reads by kind.
 */
export const restViewOf = (said: unknown): RestView => REST_VIEWS.find((v) => v === said) ?? 'kind';
