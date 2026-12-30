/**
 * My day's notes (V433, spec §3.3a) as builder A's P3-13 serves them (V183–V188; migration 20260930172400_my_day_notes):
 *
 * - `api.my_day(p_scope, p_limit, p_offset, p_since)` → `{ scope, day, notes, notes_total, more, since, reminders }` — Me: my
 *   open notes; My team: what my team shares with the team; Workspace: what everyone shares. "Open" is not done and due on
 *   or before today. `since` counts the team's and everyone's notes made after `p_since`, never a private one.
 * - `api.my_note(p_id)` — one note, when the reader may see it (a private one: its author alone, admins included — V454).
 * - `api.note_capture(p_kind, p_values, p_mentions)` · `api.note_update(p_id, p_values, p_version, p_mentions)` ·
 *   `api.my_notes_remove(p_ids, p_reason)`; `p_values` takes title, body, items, visibility, happened_on,
 *   meeting_partner_id, meeting_on.
 * - `api.note_turn_into(p_note, p_kind, p_values)` — `activity` ({ partner_id, type call|meeting, outcome, happened_on,
 *   body }) and `reminder` ({ remind_at, text }); an action item answers `note.turn_into_not_yet` until its dialog lands.
 *   A `task` takes the task door's values (title, owner_id, due_on, partner_id, project_id) and
 *   `action_items: true` to bring the checklist (V605 (3)); it answers `{ id, number, entity: 'task', action_item_ids }`.
 * - `api.note_finish_meeting(p_note, p_values)` · `api.note_wrap_up(p_day, p_choices)` — choices `[{ note, choice }]`, the
 *   choice `carry` or `done`.
 * - `api.reminders_remove(p_ids, p_reason)`; `api.page_seen('my_day')` answers the previous visit and records this one.
 * - `api.notes` rows (an organisation's timeline) carry `from_note` — the note it came from, or null for a reader who may
 *   not see it.
 */

export type NoteKind = 'sticky' | 'meeting' | 'checklist';
export type Visibility = 'private' | 'team' | 'workspace' | 'person';
export type Scope = 'me' | 'team' | 'workspace';

export const NOTE_KINDS: NoteKind[] = ['sticky', 'meeting', 'checklist'];
export const VISIBILITIES: Visibility[] = ['private', 'team', 'workspace'];
/** On a note's own page a note may also be shared with named colleagues (G, 26 Oct; several, V524). */
/** A note's choices, in the order the page offers them: Only me, Named colleagues, My team, Everyone. */
export const NOTE_VISIBILITIES: Visibility[] = ['private', 'person', 'team', 'workspace'];
export const SCOPES: Scope[] = ['me', 'team', 'workspace'];

export type NoteItem = { text: string; done: boolean; owner_id?: string | null; due_on?: string | null };

/** What a note was turned into (my.note_link), live and visible to the reader: a logged call or meeting, or a reminder. */
export type NoteLink = {
  entity: 'activity' | 'reminder' | 'achievement' | 'task' | 'action_item';
  id: string;
  made_at: string;
  made_by: string;
  /** An activity's organisation, named in both languages. */
  partner_id: string | null;
  partner_name_en: string | null;
  partner_name_ar: string | null;
  /** The activity's type (call, meeting …) and its words. */
  type: string | null;
  type_en: string | null;
  type_ar: string | null;
  happened_on: string | null;
  remind_at: string | null;
  sent_at: string | null;
  /** A task's number and title (the chip of a note turned into a task). */
  number?: string | null;
  title?: string | null;
  /** An action item's own words (the chip of a checklist item brought along as an action item; it opens its task). */
  text?: string | null;
};

export type PartnerRef = { id: string; number: string; trade_name_en: string; trade_name_ar: string | null };

export type MyNote = {
  id: string;
  version: number;
  kind: NoteKind;
  title: string | null;
  body: string | null;
  items: NoteItem[];
  visibility: Visibility;
  /** The colleagues a note is shared with when its visibility is 'person' (G; several, V524). */
  shared_with?: string[];
  happened_on: string;
  logged_at: string;
  author_id: string;
  mine: boolean;
  meeting_partner: PartnerRef | null;
  meeting_on: string | null;
  finished_at: string | null;
  carried_to: string | null;
  done_at: string | null;
  mentions: string[];
  links: NoteLink[];
  /** What it was captured as (V641): shown as the row's kind word; absent on a read that predates it. */
  capture_kind?: 'note' | 'idea' | 'checklist' | 'reminder' | 'meeting';
  /** How many of the action items made from this checklist are done, out of how many (read live from the task); absent when none were made. */
  task_items?: { done: number; total: number } | null;
  /** FIX-27: the note has a reminder of the reader's that has not been sent yet (00018). */
  has_pending_reminder?: boolean;
};

/** What's new since the last visit, by kind: my team's notes, notes shared with me by name, notes for everyone. */
export type SinceCount = { kind: 'team_notes' | 'shared_notes' | 'workspace_notes'; count: number };

export type PendingReminder = {
  id: string;
  note_id: string | null;
  remind_at: string;
  text: string | null;
  about?: AboutRecord | null;
};

/** One of my open tasks as `my.my_tasks` serves it (D3): grouped by Riyadh day; `helping` are the ones I only help on. */
/** The three groups of Today's three. */
export type ThreeGroupKey = 'important' | 'short' | 'maintenance';

export type TodayTask = {
  id: string;
  number: string;
  title: string;
  /** None for a starred task without a due day (V661: a starred task is on Today whatever its due day). */
  due_on: string | null;
  partner_id: string | null;
  partner_name: string | null;
  group: 'overdue' | 'today' | 'next' | 'helping';
  role: 'owner' | 'helper';
  /** How many of the task's checklist items are still open — the Done tick asks about them first (review #14). */
  open_action_items?: number;
  /** The importance star (V661). */
  starred?: boolean;
  /** How many times a wrap-up carried it over. */
  carried_over?: number;
  /** Today's three only (Landing 53): finished today — it keeps its place, ticked. */
  done?: boolean;
  /** The task's kind (Landing 53): its type from the Settings list — the key and its name in both languages; null when it has none. */
  type?: string | null;
  type_en?: string | null;
  type_ar?: string | null;
};

/**
 * What a follow-up (a Reminder note) is about, as THIS reader may see it (`work.about_of`): null when they may not, and
 * then nothing names the record (V454).
 */
export type AboutRecord = { entity: 'partner' | 'task' | 'invoice'; id: string; label: string | null };

/** What a wrap-up carried to today and is still open (`api.my_day` `carried_over`). */
export type CarriedItem = { kind: 'task' | 'note'; id: string; from: string | null; times: number };

/** One open question, as api.open_asks serves it (Phase 2): the question, who asked and who is asked, and the record it sits on. */
export type OpenAsk = {
  id: string;
  entity: string;
  entity_id: string;
  record: string | null;
  body: string;
  author_id: string;
  author_name: string | null;
  author_name_ar: string | null;
  asked_to: string;
  asked_to_name: string | null;
  asked_to_name_ar: string | null;
  created_at: string;
  /** V761: what is asked for, the day the answer is wanted by, and whether that day has passed. */
  ask_kind_name?: string | null;
  ask_kind_name_ar?: string | null;
  answer_by?: string | null;
  late?: boolean;
  /** V762: the days an answer may take have passed. */
  no_answer?: boolean;
};

/** The open questions asked to me and the ones I asked, as api.open_asks serves them. */
export type OpenAsks = { to_me: OpenAsk[]; by_me: OpenAsk[] };

export type MyDayAnswer = {
  scope: Scope;
  day: string;
  notes: MyNote[];
  notes_total: number;
  /** More notes than this answer holds. */
  more: boolean;
  /** FIX-27: my notes whose day — carried_to, else happened_on — is still ahead of today (00018). */
  deferred?: MyNote[];
  /** Notes shared with the team or everyone since `p_since`. */
  since: SinceCount[];
  reminders: PendingReminder[];
  /** Me only: my open tasks due by the end of this week (absent from an older answer). */
  tasks?: TodayTask[];
  /** How this person reads "The rest of today": their own choice, else the workspace's setting (Landing 68). */
  rest_view?: 'kind' | 'priority';
  /** The kinds of task in the order of the list in Settings (Landing 84). */
  kinds?: string[];
  /**
   * Me only (Landing 34b): Today's three as the database picks it from ALL my own open tasks — Important = starred,
   * Short = not starred and due today or within two days, Maintenance = the rest (overdue, later, no due day); at most
   * three each in one fixed order, with how many each group holds in all. Absent from an older answer.
   */
  three?: {
    important: TodayTask[];
    short: TodayTask[];
    maintenance: TodayTask[];
    totals: Record<ThreeGroupKey, number>;
  } | null;
  /** Me only: what yesterday's wrap-up carried to today. */
  carried_over?: CarriedItem[];
};

/** The note a record came from (api.notes `from_note`), for a reader who may see that note. */
export type FromNote = {
  id: string;
  kind: NoteKind;
  /** Whether the note was an idea (Landing 61): the chip then says "From idea". */
  idea?: boolean;
  title: string | null;
  author_id: string;
  made_at: string;
};

/** Turn into (V433): each kind arrives with its own door. `activity` is a logged call or meeting. */
export type TurnKind = 'activity' | 'reminder' | 'task' | 'action_item' | 'achievement';
export const TURN_KINDS: TurnKind[] = ['activity', 'reminder', 'task', 'action_item', 'achievement'];
