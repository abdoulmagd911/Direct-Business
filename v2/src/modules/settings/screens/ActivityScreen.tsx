'use client';
import { Search } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import type { Me } from '@/core/auth/me';
import { run } from '@/core/commands/run';
import { rpc } from '@/core/db/rpc';
import { useSheetWords } from '@/core/export/use-sheet-words';
import { deviceLabel } from '@/core/auth/device-label';
import { formatDate } from '@/core/i18n/format';
import { modules } from '@/core/registry';
import { avatarOf, describeWith, nameOf, summarizeWith, type OrgAnswer } from '@/modules/org/types';
import { Button } from '@/ui/Button';
import { DatePicker } from '@/ui/DatePicker';
import { ScrollCue } from '@/ui/ScrollCue';
import { StatusChip } from '@/ui/Chip';
import { DataState } from '@/ui/DataState';
import { ExportButton } from '@/ui/ExportButton';
import { SavedViewsBar } from '@/ui/SavedViewsBar';
import { Field } from '@/ui/Field';
import { Input } from '@/ui/Input';
import { PageHeader } from '@/ui/PageHeader';
import { ReasonDialog } from '@/ui/ReasonDialog';
import { ActivityTimeline } from '@/ui/record/ActivityTimeline';
import {
  fieldLabel,
  fieldList,
  makeValueWords,
  plainWords,
  settingLabel,
  settingValueWords,
} from '@/ui/record/diff-words';
import { leadChange, loggedRows, marksAsLeft, type HistoryRow } from '@/ui/record/history';
import { Select } from '@/ui/Select';
import { PageFrame } from '@/ui/shell/AppShell';
import { useGroupCrumb } from '@/ui/shell/PageGroup';
import { Tabs } from '@/ui/Tabs';
import { activitySheet, readLog, type LogAsked } from '../activity-export';
import { ACTIVITY_PAGE, activityPage, saysAll, searchAsked, searchWords } from '../activity-filters';
import type { SettingsAnswer } from '../schema';
import { RecentlyDeleted, type DeletedRow } from './RecentlyDeleted';

export type SignInRow = {
  id: string;
  at: string;
  person_id: string | null;
  email: string;
  result: string;
  user_agent: string | null;
};

const TABS = ['changes', 'settings', 'signIns', 'deleted'] as const;

export type { DeletedRow } from './RecentlyDeleted';

/** One What-filter option per displayed word (F-B1-07): "Achievement" is three record types, "Comment" two and
 * "Targets" three, and the picker offered the word three times over. One option keeps every key it stands for —
 * its value names them all, so the read still shows each one's rows. */
export function whatFilterOptions(entries: { key: string; label: string }[]): { value: string; label: string }[] {
  const byLabel = new Map<string, string[]>();
  for (const e of entries) {
    const keys = byLabel.get(e.label) ?? [];
    if (!keys.includes(e.key)) keys.push(e.key);
    byLabel.set(e.label, keys);
  }
  return [...byLabel.entries()]
    .map(([label, keys]) => ({ value: keys.join(','), label }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

/**
 * The entries the What filter keeps, each showing only its changes of the chosen kind (Landing 44). The log lists a
 * whole request when any one of its changes is of that kind, so a request that wrote many kinds at once — the
 * seed import of 20 Nov wrote 1,384 changes over 28 record types, 8 of them comments — came in under "Comment"
 * and was drawn whole, named after its first change ("Organisation added"). It now shows its comment changes only.
 * `what` is the filter's value: one or more entity keys joined with ","; empty keeps every entry as it is.
 */
export function onlyWhat(rows: HistoryRow[], what: string): HistoryRow[] {
  const keys = what
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (!keys.length) return rows;
  return rows
    .map((r) => ({ ...r, changes: r.changes.filter((c) => c.entity !== undefined && keys.includes(c.entity)) }))
    .filter((r) => r.changes.length > 0);
}

/** The rows of one request merged with older pages, by request, newest first (F-B4-04): a page never repeats a
 * request already read, however the cursor fell. */
export function mergeActivityRows(rows: HistoryRow[], page: HistoryRow[]): HistoryRow[] {
  const seen = new Set(rows.map((r) => r.request_id));
  return [...rows, ...page.filter((r) => !seen.has(r.request_id))];
}

/**
 * Activity (V97: its own page): the whole change log with filters (who, what, since) and Undo; the settings log with
 * Revert (V97: the previous value comes back as a new dated row, outside the Undo window); the sign-in log. Filters
 * live in the URL, so a view can be shared.
 */
export function ActivityScreen({
  me,
  tab,
  org,
  rows,
  signIns,
  deleted,
  filters,
  priorities,
  earlier = false,
  sinceIso,
  readFailed = false,
  readError = null,
  view = '',
}: {
  me: Me;
  tab: string;
  org: OrgAnswer;
  rows: HistoryRow[];
  signIns: SignInRow[];
  deleted: DeletedRow[];
  /** `q` is the search (Landing 69, F-18): absent in a caller from before it means no search. */
  filters: { actor: string; entity: string; since: string; person: string; q?: string };
  /** The priority list, for the History diff (F119, D36(a)): a priority id reads as its name, never as an id. */
  priorities: { id: string; key?: string; name_en: string; name_ar: string | null }[];
  /** Older changes wait beyond the page read (V790): "Show earlier" is offered. */
  earlier?: boolean;
  /** The Since filter as the instant the page's read used, so "Show earlier" asks for the same slice. */
  sinceIso?: string | null;
  /** The tab's own read failed (Landing 28): the tab row stays, and the tab says so instead of the page falling. */
  readFailed?: boolean;
  /** What ended that read — the error's kind and code; null when it did not fail. */
  readError?: string | null;
  /** The saved view the address opens (V801). */
  view?: string;
}) {
  const t = useTranslations();
  // V803: this page stands under another one, which leads here
  const up = useGroupCrumb('activity');
  const locale = useLocale() as 'en' | 'ar';
  const router = useRouter();
  const pathname = usePathname();
  // Landing 28: the settings log is not offered while signed in as a test user — the database refuses it to every
  // switched session (test_switch.no_access_change), so the tab is not drawn and its address is the default tab.
  const tabs = me.test_switch ? TABS.filter((k) => k !== 'settings') : TABS;
  const current = (tabs as readonly string[]).includes(tab) ? tab : 'changes';
  const people = Object.fromEntries(org.people.map((p) => [p.id, avatarOf(p, locale)]));
  const orgDescribe = describeWith(org, locale);
  const describe = (field: string, value: unknown) => {
    // a lookup id in words, never the id itself: the priority's name for its id (F119, D36(a))
    // and for its key, inside a setting that names priorities (Landing 84)
    if ((field === 'priority_id' || field === 'priorities') && typeof value === 'string' && value) {
      const p = priorities.find((x) => (field === 'priorities' ? x.key : x.id) === value);
      return p ? (locale === 'ar' && p.name_ar ? p.name_ar : p.name_en) : null;
    }
    return orgDescribe(field, value);
  };
  const summarize = summarizeWith(org, locale, (name) => t('activity.reportsTo', { name }));
  const valueWords = makeValueWords({ t, locale, describe, people });
  const entities: { key: string; label: string }[] = [];
  // Landing 69 (F-23): a kind of record with no word of its own reads in plain words ("Match pin"), never by the
  // name the code calls it ("match_pin") — the What picker and the titles below it use this.
  for (const m of modules)
    for (const e of m.entities ?? [])
      entities.push({ key: e.key, label: t.has(e.label) ? t(e.label) : plainWords(e.key) });
  // The Settings log names the setting, not its columns (F-B5-13(c), O1): a setting change carries the setting
  // row itself, so its key reads by its wording and its value before → after in words. The value that stood
  // before is the replaced row's, soft-removed in the same request (V131) — the insert itself carries none.
  const settingEntry = (r: HistoryRow) => {
    const insert = r.changes.find((x) => x.entity === 'setting' && x.action === 'insert');
    const removed = r.changes.find((x) => x.entity === 'setting' && x.action === 'remove');
    const c = insert ?? removed ?? r.changes.find((x) => x.entity === 'setting');
    if (!c) return null;
    const rec = (v: unknown): Record<string, unknown> | null =>
      v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
    const after = rec(c.after);
    const before = rec(c.before) ?? rec(removed?.before);
    const key = typeof after?.key === 'string' ? after.key : typeof before?.key === 'string' ? before.key : null;
    if (!key) return null;
    const name = settingLabel(t, key) ?? plainWords(key);
    const hasValue = before?.value !== undefined || after?.value !== undefined;
    return {
      key,
      name,
      valueText: hasValue
        ? `${settingValueWords(t, key, before?.value, valueWords)} → ${settingValueWords(t, key, after?.value, valueWords)}`
        : null,
    };
  };
  // Older pages of the Changes feed, read in the browser (F-B4-04): the page's read caps at 500, and "Show
  // earlier" walks back from the oldest row read, by (at, id) so no request on the boundary is skipped. A
  // filter change drops the extra pages — they belong to the old slice. A refresh keeps them: the merge drops
  // any request the fresh first page already holds.
  const search = searchWords(filters.q);
  const filterKey = [current, filters.actor, filters.entity, filters.since, search].join('|');
  const [extraRows, setExtraRows] = useState<HistoryRow[]>([]);
  const [extraKey, setExtraKey] = useState(filterKey);
  // what the last older page said of the ones before it; until one is read, the page's own answer stands
  const [extraEarlier, setExtraEarlier] = useState<boolean | null>(null);
  if (extraKey !== filterKey) {
    setExtraKey(filterKey);
    setExtraRows([]);
    setExtraEarlier(null);
  }
  // the pages count as read: what the What filter hides inside an entry never makes "Show earlier" ask again
  const merged = mergeActivityRows(rows, extraRows);
  const allRows = onlyWhat(merged, current === 'changes' ? filters.entity : '');
  const hasEarlier = extraEarlier ?? earlier;
  // what the log is asked, the older pages and the file alike: the same filters and the same search (Landing 69, F-18)
  const asked: LogAsked = {
    p_actor: filters.actor || undefined,
    p_entities: filters.entity
      ? filters.entity
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : undefined,
    p_since: sinceIso ?? undefined,
    p_q: searchAsked(search),
  };
  const loadEarlier = async () => {
    const last = merged[merged.length - 1];
    if (!last || !hasEarlier) return;
    const page = activityPage(
      loggedRows(
        await rpc('activity', {
          ...asked,
          p_before: last.at,
          p_before_id: last.request_id,
          p_limit: ACTIVITY_PAGE + 1,
        }),
      ),
    );
    setExtraRows((prev) => mergeActivityRows(prev, page.rows));
    setExtraEarlier(page.earlier);
  };
  const sheetWords = useSheetWords();
  const exportLog = async (everything: boolean) => {
    const log = everything ? await readLog({}) : onlyWhat(await readLog(asked), filters.entity);
    const names = new Map(entities.map((e) => [e.key, e.label]));
    return activitySheet(sheetWords, log, {
      person: (id) => people[id]?.displayName,
      entity: (key) => names.get(key) ?? plainWords(key),
      value: (r, field, v) => {
        const named = typeof v === 'string' ? (r.names?.[v] ?? r.names?.[`${field}:${v}`]) : undefined;
        if (named?.en) return sheetWords.pick(named.en, named.ar);
        // the marks that keep a figure's order on an Arabic screen are no part of a cell
        return valueWords(field, v).replace(/[\u2066-\u2069]/g, '');
      },
    });
  };
  const openView = (v: { key: string; query?: Record<string, unknown> }) => {
    const kept = Object.entries(v.query ?? {}).filter((e): e is [string, string] => typeof e[1] === 'string' && !!e[1]);
    const q = new URLSearchParams([['tab', 'changes'], ...kept, ...(v.query ? [['view', v.key]] : [])]);
    router.push(`${pathname}?${q}`);
  };
  const setFilter = (patch: Partial<typeof filters>) => {
    const q = new URLSearchParams({ tab: current });
    const next = { ...filters, ...patch };
    for (const [k, v] of Object.entries(next)) if (v) q.set(k, v);
    router.push(`${pathname}?${q}`);
  };
  // Landing 69 (F-18): the search box holds what is being typed; Enter (or the phone's Search key) asks for it — each
  // keystroke would be a new address and a new read of the log. It follows the address, so Back and a cleared
  // filter show in the box too.
  const [typed, setTyped] = useState(search);
  const [seenSearch, setSeenSearch] = useState(search);
  if (search !== seenSearch) {
    setSeenSearch(search);
    setTyped(search);
  }
  const filtering = Boolean(filters.actor || filters.entity || filters.since || search);
  const [reverting, setReverting] = useState<HistoryRow | null>(null);
  const revert = async (reason: string) => {
    if (!reverting) return;
    const change = reverting.changes.find((c) => c.entity === 'setting' && c.action === 'insert');
    if (!change?.id) return;
    await run(
      {
        done: t('activity.reverted'),
        undo: t('common.undo'),
        undone: t('activity.undone'),
        has: (k) => t.has(k),
        failed: (k, d) => t(k, { detail: d }),
      },
      async () => {
        // The row this request wrote (api.settings_log carries each change's before and after — V97), then the value
        // that stood before it for the same key and department: a same-day change replaced the row that stood before
        // it (soft-removed in the same request — V131), and that row's value is what Revert brings back; else the
        // earlier dated row; else the default.
        const written = (change.after ?? {}) as { key?: string; department_id?: string | null; valid_from?: string };
        if (!written.key) throw new Error('common.not_found');
        const removed = reverting.changes.find((c) => c.entity === 'setting' && c.action === 'remove');
        const replaced = (removed?.before as { value?: unknown } | undefined)?.value;
        let previous: unknown = replaced;
        if (previous === undefined) {
          const group = modules.flatMap((m) => m.settings ?? []).find((s) => s.key === written.key)?.group;
          if (!group) throw new Error('setting.unknown');
          const answer = (await rpc('settings', { p_group: group } as never)) as unknown as SettingsAnswer;
          const def = answer.settings.find((s) => s.key === written.key)!;
          const earlier = def.rows
            .filter(
              (r) =>
                (r.department_id ?? null) === (written.department_id ?? null) &&
                r.valid_from < (written.valid_from ?? ''),
            )
            .sort((a, b) => (a.valid_from < b.valid_from ? 1 : -1))[0];
          previous = earlier ? earlier.value : def.default;
        }
        return (await rpc('setting_set', {
          p_key: written.key,
          p_department: (written.department_id ?? null) as unknown as string,
          p_value: previous as never,
          p_reason: reason,
        })) as { request_id?: string | null } | null;
      },
      () => {
        setReverting(null);
        router.refresh();
      },
    );
  };
  // a change that is not a setting's value is named by what changed: "Person changed: Left on", "Allowed email added"
  const entityLabels = Object.fromEntries(entities.map((e) => [e.key, e.label]));
  const changeTitle = (r: HistoryRow) => {
    if (marksAsLeft(r)) {
      const name = people[leadChange(r)?.id ?? '']?.displayName;
      return t('activity.labels.person.left', { known: name ? 'yes' : 'no', name: name ?? '' });
    }
    // a password that was set says so, not the fields of the sign-in it changed (V877)
    if (r.label_key?.startsWith('person_auth.password_') && t.has(`activity.labels.${r.label_key}`))
      return t(`activity.labels.${r.label_key}`);
    const c = r.changes[0];
    if (!c || !t.has(`activity.actions.${c.action}`)) return t('activity.actions.request');
    const what = entityLabels[c.entity ?? ''] ?? plainWords(c.entity ?? '');
    return t(`activity.actions.${c.action}`, { what, fields: fieldList(t, c.fields, (f) => fieldLabel(t, f), ', ') });
  };
  // The Settings log is every request that touched a Settings page (api.settings_log — V210): a person, a team, a list
  // entry, access — not only a setting's value. Only those survived here, so the log said "No changes yet" over a
  // month of people and list changes. Its Who and Since apply here too: the log's read takes neither.
  const riyadhDay = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Asia/Riyadh' });
  const settingRows = rows.filter(
    (r) =>
      (!filters.actor || r.actor_id === filters.actor) &&
      (!/^\d{4}-\d{2}-\d{2}$/.test(filters.since) || riyadhDay(r.at) >= filters.since) &&
      // Landing 69 (F-18): the search, over the words the row shows — its name and values, who, and the reason
      saysAll(
        [
          settingEntry(r)?.name ?? changeTitle(r),
          settingEntry(r)?.valueText,
          r.actor_id ? people[r.actor_id]?.displayName : null,
          r.reason,
        ],
        search,
      ),
  );
  // Revert writes the setting again (api.setting_set needs Full on the setting's page — admins only, V97): offered to
  // whoever can, never to a head or manager who reads the log and would be refused; and not on a change already undone
  // (its value no longer stands — Revert would write the value that stands now).
  const canRevert = (r: HistoryRow) => {
    if (r.undone) return false;
    const after = r.changes.find((c) => c.entity === 'setting' && c.action === 'insert')?.after as
      { key?: string } | undefined;
    const group = modules.flatMap((m) => m.settings ?? []).find((s) => s.key === after?.key)?.group;
    return !!group && me.levels[group] === 'full';
  };
  return (
    <PageFrame className="[&>*]:max-w-[1100px]">
      <PageHeader title={t('nav.activity')} crumbs={up ? [up, { label: t('nav.activity') }] : undefined} />
      <Tabs
        label={t('nav.activity')}
        value={current}
        tabs={tabs.map((k) => ({ value: k, label: t(`activity.tabs.${k}`), href: `/activity?tab=${k}` }))}
      />
      {current === 'changes' ? (
        <SavedViewsBar
          page="activity"
          fixed={[{ key: 'all', label: t('common.all') }]}
          current={view || (filtering ? '' : 'all')}
          query={{ actor: filters.actor, entity: filters.entity, since: filters.since, q: search }}
          onOpen={openView}
          canShare={me.levels.activity === 'full'}
          onDefault={(v) => {
            // a view set as the default opens on the bare page only: an address that says more is kept
            if (window.location.search === '') openView(v);
          }}
        >
          <ExportButton name="activity" filtered={filtering} read={exportLog} />
        </SavedViewsBar>
      ) : null}
      {current === 'deleted' ? null : current !== 'signIns' ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-activity-filters>
          {/* Landing 69 (F-18): the search — the whole log on Changes (the database searches it), the rows of the
              Settings log on its tab. Enter asks; an emptied box asks for everything again. */}
          <Field label={t('activity.filters.search')}>
            {(p) => (
              <form
                role="search"
                className="relative"
                onSubmit={(e) => {
                  e.preventDefault();
                  setFilter({ q: searchWords(typed) });
                }}
                data-activity-search-form
              >
                <Search
                  className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted"
                  aria-hidden="true"
                />
                <Input
                  {...p}
                  type="search"
                  enterKeyHint="search"
                  value={typed}
                  onChange={(e) => {
                    setTyped(e.target.value);
                    // the box's own ✕ (or deleting every letter) is a search for nothing: show everything again
                    if (e.target.value === '' && search) setFilter({ q: '' });
                  }}
                  placeholder={t('activity.filters.searchPlaceholder')}
                  className="ps-9"
                  data-activity-search
                />
              </form>
            )}
          </Field>
          <Field label={t('activity.filters.who')}>
            {(p) => (
              <Select
                {...p}
                value={filters.actor}
                onValueChange={(v) => setFilter({ actor: v })}
                placeholder={t('activity.filters.anyone')}
                options={org.people.map((x) => ({ value: x.id, label: nameOf(x, locale) }))}
              />
            )}
          </Field>
          {current === 'changes' ? (
            <Field label={t('activity.filters.what')}>
              {(p) => (
                <Select
                  {...p}
                  value={filters.entity}
                  onValueChange={(v) => setFilter({ entity: v })}
                  placeholder={t('activity.filters.anything')}
                  options={whatFilterOptions(entities)}
                />
              )}
            </Field>
          ) : null}
          <Field label={t('activity.filters.since')}>
            {(p) => (
              <DatePicker
                id={p.id}
                describedBy={p['aria-describedby']}
                invalid={p['aria-invalid']}
                value={filters.since || undefined}
                // a whole day (or a cleared box) filters; the box keeps half-typed text itself — each keystroke was
                // a new address and a page load
                onChange={(v) => {
                  if (!v || /^\d{4}-\d{2}-\d{2}$/.test(v)) setFilter({ since: v ?? '' });
                }}
                // no Today chip above the box: it pushed the box below the Who and What pickers beside it
                chips="none"
                className="font-data"
              />
            )}
          </Field>
        </div>
      ) : (me.levels['settings.org'] ?? 'none') !== 'none' ? (
        // whose sign-ins: anyone's for People & access · View (api.sign_in_log); everyone else sees their own, and is
        // offered no picker of names the database would refuse
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label={t('activity.filters.who')}>
            {(p) => (
              <Select
                {...p}
                value={filters.person || me.person.id}
                onValueChange={(v) => setFilter({ person: v })}
                options={org.people.map((x) => ({ value: x.id, label: nameOf(x, locale) }))}
              />
            )}
          </Field>
        </div>
      ) : null}
      {readFailed ? (
        <DataState
          kind="failed"
          message={t('state.failed', { what: t(`activity.tabs.${current}`) })}
          onRetry={() => router.refresh()}
          retryLabel={t('common.tryAgain')}
          action={
            readError ? (
              <span dir="ltr" className="basis-full font-data text-xs text-muted" data-activity-error>
                {readError}
              </span>
            ) : null
          }
        />
      ) : null}
      {!readFailed && current === 'changes' && filtering && allRows.length === 0 ? (
        // Landing 69: filters that leave nothing say so, with the way out — never "No changes yet" over a full log
        <DataState
          kind="empty"
          message={t('activity.noMatch')}
          action={
            <Button
              size="sm"
              onClick={() => setFilter({ actor: '', entity: '', since: '', q: '' })}
              data-activity-clear
            >
              {t('activity.filters.clear')}
            </Button>
          }
        />
      ) : null}
      {!readFailed && current === 'changes' && !(filtering && allRows.length === 0) ? (
        <section className="rounded-lg border border-border bg-raised px-5 py-2" data-activity-changes>
          <ActivityTimeline
            rows={allRows}
            people={people}
            initial={50}
            onChanged={() => router.refresh()}
            describe={describe}
            summarize={summarize}
            undoEvery
            totalCount={merged.length}
            hasEarlier={hasEarlier}
            onLoadEarlier={loadEarlier}
          />
        </section>
      ) : null}
      {!readFailed && current === 'settings' ? (
        <section className="rounded-lg border border-border bg-raised" data-activity-settings>
          {settingRows.length ? (
            <ul className="divide-y divide-border">
              {settingRows.map((r) => {
                const c =
                  r.changes.find((x) => x.entity === 'setting' && x.action === 'insert') ??
                  r.changes.find((x) => x.entity === 'setting');
                const entry = settingEntry(r);
                return (
                  <li
                    key={r.request_id}
                    className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm"
                  >
                    <span className="flex min-w-0 flex-col gap-0.5">
                      {/* a setting by its name and its value before → after; any other change by what changed */}
                      <span className="font-medium [overflow-wrap:anywhere]" data-setting-log-title>
                        {entry ? (
                          <>
                            {entry.name}
                            {entry.valueText ? (
                              <span className="ms-2 font-data text-xs font-normal text-muted">{entry.valueText}</span>
                            ) : null}
                          </>
                        ) : (
                          changeTitle(r)
                        )}
                      </span>
                      <span className="text-xs text-muted">
                        {r.actor_id && people[r.actor_id]
                          ? people[r.actor_id]!.displayName
                          : t(`activity.kinds.${r.kind}`)}{' '}
                        · {formatDate(new Date(r.at), locale, { dateStyle: 'medium', timeStyle: 'short' })}
                        {r.reason ? ` · ${r.reason}` : ''}
                      </span>
                    </span>
                    <span className="flex items-center gap-2">
                      {r.undone ? <StatusChip tone="neutral">{t('activity.undoneChip')}</StatusChip> : null}
                      {c?.action === 'insert' && canRevert(r) ? (
                        <Button size="xs" onClick={() => setReverting(r)} data-setting-revert>
                          {t('activity.revert')}
                        </Button>
                      ) : null}
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <DataState kind="empty" message={t(filtering ? 'activity.noMatch' : 'activity.none')} />
          )}
        </section>
      ) : null}
      {!readFailed && current === 'signIns' ? (
        <ScrollCue className="rounded-lg border border-border bg-raised" data-activity-sign-ins>
          {signIns.length ? (
            <table className="w-full text-sm">
              <thead className="text-xs text-muted">
                <tr>
                  <th className="px-4 py-2.5 text-start font-medium">{t('activity.signIn.at')}</th>
                  <th className="px-4 py-2.5 text-start font-medium">{t('activity.signIn.email')}</th>
                  <th className="px-4 py-2.5 text-start font-medium">{t('activity.signIn.result')}</th>
                  <th className="px-4 py-2.5 text-start font-medium">{t('activity.signIn.device')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {signIns.map((s) => (
                  <tr key={s.id}>
                    <td className="px-4 py-2 font-data text-xs">
                      {formatDate(new Date(s.at), locale, { dateStyle: 'medium', timeStyle: 'short' })}
                    </td>
                    <td className="px-4 py-2 font-data text-xs">{s.email}</td>
                    <td className="px-4 py-2">
                      <StatusChip tone={s.result === 'ok' || s.result === 'code_sent' ? 'success' : 'warning'}>
                        {t.has(`activity.signIn.results.${s.result}`)
                          ? t(`activity.signIn.results.${s.result}`)
                          : s.result}
                      </StatusChip>
                    </td>
                    <td className="max-w-[320px] truncate px-4 py-2 text-xs text-muted" title={s.user_agent ?? ''}>
                      {deviceLabel(s.user_agent) ?? s.user_agent}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <DataState kind="empty" message={t('activity.none')} />
          )}
        </ScrollCue>
      ) : null}
      {!readFailed && current === 'deleted' ? <RecentlyDeleted rows={deleted} people={people} /> : null}
      <ReasonDialog
        open={reverting !== null}
        onOpenChange={(o) => !o && setReverting(null)}
        title={t('activity.revertTitle', {
          setting: reverting ? (settingEntry(reverting)?.name ?? '') : '',
        })}
        body={t('activity.revertBody', { setting: t('entity.setting') })}
        onSave={revert}
        words={{
          reason: t('common.reason'),
          save: t('activity.revert'),
          cancel: t('common.cancel'),
          reasonRequired: t('settings.form.reasonRequired'),
        }}
      />
    </PageFrame>
  );
}
