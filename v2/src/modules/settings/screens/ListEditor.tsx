'use client';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { run } from '@/core/commands/run';
import { rpc } from '@/core/db/rpc';
import { bannedIn } from '@/core/words/banned';
import { Button } from '@/ui/Button';
import { StatusChip } from '@/ui/Chip';
import { DataState } from '@/ui/DataState';
import { Dialog } from '@/ui/Dialog';
import { Field } from '@/ui/Field';
import { Input, Textarea } from '@/ui/Input';
import { Select } from '@/ui/Select';
import { useChanged } from '@/ui/use-changed';
import { useMediaQuery } from '@/ui/useMediaQuery';
import { Switch } from '@/ui/Switch';
import { ScrollCue } from '@/ui/ScrollCue';

export type ListEntry = {
  id: string;
  key: string;
  name_en: string;
  name_ar: string | null;
  sort: number | null;
  active: boolean;
  version: number;
  [column: string]: unknown;
};

type Draft = { key: string; name_en: string; name_ar: string; sort: string; extras: Record<string, string> };

/**
 * The lists whose entries belong to one side or one status (QA-176, QA-177): the column shows it, the rows group by
 * it, and Add entry asks for it (a status reason without its status is refused — `list.invalid: status`, #129).
 */
type Extra = {
  col: 'side' | 'status' | 'counts_as' | 'activity_type_id' | 'meaning' | 'answered_with' | 'seen_by';
  /** The choices themselves, or the list whose entries they are. */
  options: readonly string[] | { list: string };
  /** May be left empty: the choice "nothing" is offered first. */
  optional?: boolean;
  /** May be changed on an entry that exists; the database refuses it once a record uses the entry. */
  later?: boolean;
};
const SIDES = ['client', 'supplier_partner'] as const;
const EXTRA: Record<string, Extra[]> = {
  side_type: [{ col: 'side', options: SIDES }],
  side_tier: [{ col: 'side', options: SIDES }],
  side_status_reason: [{ col: 'status', options: ['at_risk', 'lost'] }],
  // Landing 84 (V748, V749): what a type counts as, and an outcome's type and what it starts
  activity_type: [{ col: 'counts_as', options: ['call', 'meeting'], optional: true, later: true }],
  // V761: how an ask of this kind is answered
  ask_kind: [
    { col: 'answered_with', options: ['yes_no'], optional: true, later: true },
    { col: 'seen_by', options: ['named'], optional: true, later: true },
  ],
  activity_outcome: [
    { col: 'activity_type_id', options: { list: 'activity_type' } },
    { col: 'meaning', options: ['meeting_set', 'demo_set', 'demo_held'], optional: true },
  ],
};
/** An empty choice in a select, which takes no empty value. */
const NONE = 'none';

/**
 * The lists whose records keep the entry they were given (V592, V747 to V749, V761, V781): an old commission, call,
 * meeting, impact level, ask or code's terms means what it meant. Archive hides the entry and moves nothing.
 */
const KEPT_ON_RECORDS = [
  'commission_kind',
  'activity_type',
  'activity_outcome',
  'impact_level',
  'ask_kind',
  'code_channel',
];

/**
 * A setting list (§3.0 LIST, V76, V97, V133): its entries with both names, the key and the order; Add and Edit in one
 * dialog where the Arabic name is required; Archive through the safety rules — the count of records holding the entry
 * (api.list_usage) and, when any do, the entry they move to (api.list_retire: one logged change, one Undo). Entries
 * are archived, never deleted (hidden from pickers, kept on records).
 */
export function ListEditor({
  entity,
  label,
  rows,
  others = {},
}: {
  entity: string;
  label: string;
  rows: ListEntry[];
  /** The other lists of the group, by key: an outcome is of an activity type. */
  others?: Record<string, ListEntry[]>;
}) {
  const t = useTranslations();
  const phone = useMediaQuery('(max-width: 639px)');
  const locale = useLocale() as 'en' | 'ar';
  const router = useRouter();
  const [showArchived, setShowArchived] = useState(false);
  const [editing, setEditing] = useState<ListEntry | 'new' | null>(null);
  const [draft, setDraft] = useState<Draft>({ key: '', name_en: '', name_ar: '', sort: '', extras: {} });
  const extras = EXTRA[entity] ?? [];
  const kept = KEPT_ON_RECORDS.includes(entity);
  const entriesOf = (x: Extra) => ('list' in x.options ? (others[x.options.list] ?? []) : []);
  const optionsOf = (x: Extra): readonly string[] =>
    'list' in x.options ? [...entriesOf(x)].sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0)).map((e) => e.id) : x.options;
  const extraOf = (r: ListEntry, x: Extra) => String(r[x.col] ?? '');
  const extraWord = (x: Extra, v: string) => {
    if (!v || v === NONE) return x.optional ? t(`settings.list.values.${x.col}.none`) : '—';
    if ('list' in x.options) {
      const entry = entriesOf(x).find((e) => e.id === v);
      return entry ? name(entry) : '—';
    }
    const word = `settings.list.values.${x.col}.${v}`;
    return t.has(word) ? t(word) : v;
  };
  const [reason, setReason] = useState('');
  const [archiving, setArchiving] = useState<ListEntry | null>(null);
  const [usage, setUsage] = useState<number | null>(null);
  // Usage counts for this list, loaded only when asked (one tap): the archive dialog already counts one
  // entry at a time through api.list_usage, but a list cannot be judged until every entry shows its count.
  // null = not loaded yet; -1 = that entry could not be counted (shown as —, never as 0).
  const [usageCounts, setUsageCounts] = useState<Record<string, number> | null>(null);
  const [usageBusy, setUsageBusy] = useState(false);
  const loadUsage = async () => {
    setUsageBusy(true);
    const entries = await Promise.all(
      rows.map(async (r) => {
        try {
          const n = (await rpc('list_usage', { p_list: entity, p_id: r.id })) as { total?: number } | null;
          return [r.id, n?.total ?? 0] as const;
        } catch {
          return [r.id, -1] as const;
        }
      }),
    );
    setUsageCounts(Object.fromEntries(entries));
    setUsageBusy(false);
  };
  const usageOf = (r: ListEntry) => {
    const n = usageCounts?.[r.id];
    return n === undefined || n < 0 ? '—' : String(n);
  };
  const [replaceWith, setReplaceWith] = useState('');
  const [busy, setBusy] = useState(false);
  const words = {
    done: t('settings.list.saved'),
    undo: t('common.undo'),
    undone: t('activity.undone'),
    has: (k: string) => t.has(k),
    failed: (k: string, d: string) => t(k, { detail: d }),
  };
  const shown = rows
    .filter((r) => showArchived || r.active)
    .sort(
      (a, b) =>
        (extras[0] && !extras[0].optional
          ? optionsOf(extras[0]).indexOf(extraOf(a, extras[0])) - optionsOf(extras[0]).indexOf(extraOf(b, extras[0]))
          : 0) ||
        (a.sort ?? 0) - (b.sort ?? 0) ||
        a.name_en.localeCompare(b.name_en),
    );
  const name = (r: ListEntry) => (locale === 'ar' && r.name_ar ? r.name_ar : r.name_en);

  const changed = useChanged(editing, [draft, reason]);

  const startEdit = (r: ListEntry | 'new') => {
    setDraft(
      r === 'new'
        ? {
            key: '',
            name_en: '',
            name_ar: '',
            // last in its list, with room to put another before it
            sort: String(Math.max(0, ...rows.map((x) => x.sort ?? 0)) + 10),
            extras: {},
          }
        : {
            key: r.key,
            name_en: r.name_en,
            name_ar: r.name_ar ?? '',
            sort: String(r.sort ?? ''),
            extras: Object.fromEntries(extras.map((x) => [x.col, extraOf(r, x)])),
          },
    );
    setReason('');
    setEditing(r);
  };
  // the key is internal (W49): a new entry takes one from its English name unless Details gives another
  const keyOf = () =>
    draft.key.trim() ||
    draft.name_en
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '');
  const banned = bannedIn(draft.name_en) ?? bannedIn(draft.name_ar);
  const draftOk =
    !banned &&
    keyOf().length > 0 &&
    draft.name_en.trim().length > 0 &&
    draft.name_ar.trim().length > 0 &&
    (editing !== 'new' || extras.every((x) => x.optional || !!draft.extras[x.col]));
  const save = async () => {
    if (editing === null) return;
    setBusy(true);
    const typed: Record<string, unknown> = {
      name_en: draft.name_en.trim(),
      name_ar: draft.name_ar.trim(),
      sort: draft.sort === '' ? null : Number(draft.sort),
    };
    const chosen = (of: Extra[]) => Object.fromEntries(of.map((x) => [x.col, draft.extras[x.col] || null]));
    // An edit sends only what changed (the old app's lesson: an untouched Save changes nothing, and the version is
    // checked per field it is asked to write); a new entry sends everything with its key.
    const values: Record<string, unknown> = {};
    if (editing === 'new') {
      Object.assign(values, typed, { key: keyOf() });
      // a choice left empty is not sent: the column starts empty
      for (const [k, v] of Object.entries(chosen(extras))) if (v !== null) values[k] = v;
    } else {
      for (const [k, v] of Object.entries({ ...typed, ...chosen(extras.filter((x) => x.later)) }))
        if (JSON.stringify(v) !== JSON.stringify(editing[k] ?? null)) values[k] = v;
      if (!Object.keys(values).length) {
        setEditing(null);
        setBusy(false);
        return;
      }
    }
    await run(
      words,
      () =>
        rpc('list_save', {
          p_list: entity,
          p_id: (editing === 'new' ? null : editing.id) as unknown as string,
          p_values: values as never,
          p_version: editing === 'new' ? undefined : editing.version,
          p_reason: reason.trim() || undefined,
        }) as Promise<{ request_id?: string | null } | null>,
      () => {
        setEditing(null);
        router.refresh();
      },
    );
    setBusy(false);
  };

  // the count could not be read: said in the dialog with Try again — Archive waits for the count (an entry in use
  // needs its replacement), and a silent failure left the button off with nothing said
  const [usageFailed, setUsageFailed] = useState(false);
  const countUsage = async (r: ListEntry) => {
    setUsage(null);
    setUsageFailed(false);
    try {
      const n = (await rpc('list_usage', { p_list: entity, p_id: r.id })) as { total?: number } | null;
      setUsage(n?.total ?? 0);
    } catch {
      setUsageFailed(true);
    }
  };
  const startArchive = async (r: ListEntry) => {
    setArchiving(r);
    setReplaceWith('');
    setReason('');
    await countUsage(r);
  };
  /** Records use the entry and move to another; where records keep what they were given, nothing moves (V747). */
  const needsReplacement = (usage ?? 0) > 0 && !kept;
  const archive = async () => {
    if (!archiving) return;
    setBusy(true);
    const target = archiving;
    const replaced = needsReplacement;
    await run(
      { ...words, done: t('settings.list.archivedDone', { name: name(target) }) },
      () =>
        (replaced
          ? rpc('list_retire', {
              p_list: entity,
              p_id: target.id,
              p_replacement: replaceWith,
              p_reason: reason.trim(),
            })
          : rpc('list_save', {
              p_list: entity,
              p_id: target.id,
              p_values: { active: false } as never,
              p_version: target.version,
              p_reason: reason.trim() || undefined,
            })) as Promise<{ request_id?: string | null } | null>,
      () => {
        setArchiving(null);
        setUsageCounts(null);
        router.refresh();
      },
    );
    setBusy(false);
  };
  const restore = async (r: ListEntry) => {
    await run(
      { ...words, done: t('settings.list.restored', { name: name(r) }) },
      () =>
        rpc('list_save', {
          p_list: entity,
          p_id: r.id,
          p_values: { active: true } as never,
          p_version: r.version,
        }) as Promise<{
          request_id?: string | null;
        } | null>,
      () => {
        setUsageCounts(null);
        router.refresh();
      },
    );
  };

  return (
    <section className="flex flex-col gap-4 rounded-lg border border-border bg-raised p-5 shadow-1" data-list={entity}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h3 className="text-base font-semibold">{label}</h3>
          <span className="font-data text-xs text-muted">
            {t('settings.list.entries', { count: rows.filter((r) => r.active).length })}
          </span>
        </div>
        {/* wraps on a phone: with Show archived, the three did not fit one line and ran past the card's edge */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {rows.some((r) => !r.active) ? (
            <label className="flex items-center gap-2 text-sm">
              <Switch
                checked={showArchived}
                onCheckedChange={setShowArchived}
                label={t('settings.list.showArchived')}
              />
              {t('settings.list.showArchived')}
            </label>
          ) : null}
          <Button size="sm" onClick={() => startEdit('new')} data-list-add>
            {t('settings.list.add')}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => void loadUsage()} loading={usageBusy} data-list-show-usage>
            {t('settings.list.showUsage')}
          </Button>
        </div>
      </div>
      {/* on a phone the key and the order step aside and the names get room, so Edit and Archive stay on screen (QA-183c) */}
      {phone ? (
        <ul className="flex flex-col gap-2" data-list-cards>
          {shown.map((r) => (
            <li
              key={r.id}
              className="rounded-lg border border-border bg-raised p-3"
              data-list-entry={r.key}
              data-active={r.active}
            >
              <div className="flex flex-wrap items-center gap-2 font-medium [overflow-wrap:anywhere]">
                {r.name_en}
                {!r.active ? <StatusChip tone="neutral">{t('settings.list.archived')}</StatusChip> : null}
              </div>
              <div className="mt-0.5 text-sm [overflow-wrap:anywhere]" dir="rtl" lang="ar">
                {r.name_ar}
              </div>
              {extras
                .filter((x) => !x.optional || extraOf(r, x))
                .map((x) => (
                  <div
                    key={x.col}
                    className="mt-1 text-sm text-muted [overflow-wrap:anywhere]"
                    data-list-extra={extraOf(r, x)}
                  >
                    {extraWord(x, extraOf(r, x))}
                  </div>
                ))}
              {usageCounts !== null ? (
                <div className="mt-1 text-sm text-muted">
                  {t('settings.list.usage')}: {usageOf(r)}
                </div>
              ) : null}
              <div className="mt-2 flex flex-wrap gap-1">
                <Button
                  size="xs"
                  variant="ghost"
                  onClick={() => startEdit(r)}
                  aria-label={t('settings.list.edit', { name: name(r) })}
                >
                  {t('common.edit')}
                </Button>
                {r.active ? (
                  <Button size="xs" variant="ghost" onClick={() => void startArchive(r)} data-list-archive>
                    {t('settings.list.archive')}
                  </Button>
                ) : (
                  <Button size="xs" variant="ghost" onClick={() => void restore(r)}>
                    {t('settings.list.restore')}
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <ScrollCue className="-mx-5 px-5">
          <table className="w-full text-sm">
            <thead className="text-xs text-muted">
              <tr>
                <th className="py-2 text-start font-medium">{t('settings.list.nameEn')}</th>
                <th className="py-2 ps-4 pe-6 text-end font-medium">{t('settings.list.nameAr')}</th>
                {extras.map((x) => (
                  <th key={x.col} className="py-2 pe-4 text-start font-medium" data-list-column={x.col}>
                    {t(`settings.list.${x.col}`)}
                  </th>
                ))}
                <th className="hidden py-2 text-end font-medium sm:table-cell">{t('settings.list.sort')}</th>
                {usageCounts !== null ? (
                  <th className="py-2 ps-4 text-end font-medium">{t('settings.list.usage')}</th>
                ) : null}
                <th className="py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {shown.map((r) => (
                <tr key={r.id} data-list-entry={r.key} data-active={r.active}>
                  <td className="py-2.5">
                    <span className="flex items-center gap-2">
                      {r.name_en}
                      {!r.active ? <StatusChip tone="neutral">{t('settings.list.archived')}</StatusChip> : null}
                    </span>
                  </td>
                  <td className="py-2.5 ps-4 pe-6 text-end" dir="rtl" lang="ar">
                    {r.name_ar}
                  </td>
                  {extras.map((x) => (
                    <td key={x.col} className="py-2.5 pe-4 sm:whitespace-nowrap" data-list-extra={extraOf(r, x)}>
                      {x.optional && !extraOf(r, x) ? '—' : extraWord(x, extraOf(r, x))}
                    </td>
                  ))}
                  <td className="hidden py-2.5 text-end font-data text-muted sm:table-cell">{r.sort}</td>
                  {usageCounts !== null ? (
                    <td className="py-2.5 ps-4 text-end font-data text-muted">{usageOf(r)}</td>
                  ) : null}
                  <td className="py-2.5 text-end">
                    <span className="inline-flex flex-col items-end gap-1 sm:flex-row sm:flex-wrap sm:justify-end">
                      <Button
                        size="xs"
                        variant="ghost"
                        onClick={() => startEdit(r)}
                        aria-label={t('settings.list.edit', { name: name(r) })}
                      >
                        {t('common.edit')}
                      </Button>
                      {r.active ? (
                        <Button size="xs" variant="ghost" onClick={() => void startArchive(r)} data-list-archive>
                          {t('settings.list.archive')}
                        </Button>
                      ) : (
                        <Button size="xs" variant="ghost" onClick={() => void restore(r)}>
                          {t('settings.list.restore')}
                        </Button>
                      )}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollCue>
      )}

      <Dialog
        open={editing !== null}
        onOpenChange={(o) => !o && setEditing(null)}
        closeLabel={t('common.close')}
        title={
          editing === 'new' || editing === null
            ? t('settings.list.new')
            : t('settings.list.edit', { name: name(editing) })
        }
        dirty={changed}
        footer={
          <>
            <Button onClick={() => setEditing(null)}>{t('common.cancel')}</Button>
            <Button variant="primary" disabled={!draftOk} loading={busy} onClick={() => void save()} data-list-save>
              {t('common.save')}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          {extras.map((x) => (
            <Field key={x.col} label={t(`settings.list.${x.col}`)}>
              {(p) => (
                <Select
                  {...p}
                  value={draft.extras[x.col] || (x.optional ? NONE : '')}
                  disabled={editing !== 'new' && !x.later}
                  onValueChange={(v) =>
                    setDraft({ ...draft, extras: { ...draft.extras, [x.col]: v === NONE ? '' : v } })
                  }
                  options={[
                    ...(x.optional ? [NONE] : []),
                    ...optionsOf(x).filter(
                      (o) =>
                        editing !== 'new' ||
                        !('list' in x.options) ||
                        entriesOf(x).find((e) => e.id === o)?.active !== false,
                    ),
                  ].map((o) => ({ value: o, label: extraWord(x, o) }))}
                />
              )}
            </Field>
          ))}
          <Field
            label={t('settings.list.nameEn')}
            error={bannedIn(draft.name_en) ? t('settings.list.banned', { word: bannedIn(draft.name_en)! }) : undefined}
          >
            {(p) => (
              <Input {...p} value={draft.name_en} onChange={(e) => setDraft({ ...draft, name_en: e.target.value })} />
            )}
          </Field>
          <Field
            label={t('settings.list.nameAr')}
            error={draft.name_en && !draft.name_ar.trim() ? t('settings.list.arabicRequired') : undefined}
          >
            {(p) => (
              <Input
                {...p}
                dir="rtl"
                lang="ar"
                value={draft.name_ar}
                onChange={(e) => setDraft({ ...draft, name_ar: e.target.value })}
              />
            )}
          </Field>
          <details className="rounded-md border border-border px-3 py-2" data-list-details>
            <summary className="cursor-pointer text-sm font-medium">{t('record.details')}</summary>
            <div className="mt-3 flex flex-col gap-4">
              <Field label={t('settings.list.key')}>
                {(p) => (
                  <Input
                    {...p}
                    value={draft.key}
                    disabled={editing !== 'new'}
                    onChange={(e) => setDraft({ ...draft, key: e.target.value })}
                    className="font-data"
                  />
                )}
              </Field>
              <Field label={t('settings.list.sort')}>
                {(p) => (
                  <Input
                    {...p}
                    type="number"
                    value={draft.sort}
                    onChange={(e) => setDraft({ ...draft, sort: e.target.value })}
                    className="max-w-32 font-data"
                  />
                )}
              </Field>
            </div>
          </details>
          <Field label={`${t('common.reason')} (${t('common.optional')})`}>
            {(p) => <Textarea {...p} rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />}
          </Field>
        </div>
      </Dialog>

      <Dialog
        open={archiving !== null}
        onOpenChange={(o) => !o && setArchiving(null)}
        closeLabel={t('common.close')}
        title={archiving ? t('settings.list.retireTitle', { name: name(archiving) }) : ''}
        footer={
          <>
            <Button onClick={() => setArchiving(null)}>{t('common.cancel')}</Button>
            <Button
              variant="primary"
              loading={busy}
              disabled={usage === null || (needsReplacement && (!replaceWith || !reason.trim()))}
              onClick={() => void archive()}
              data-list-archive-confirm
            >
              {t('settings.list.archive')}
            </Button>
          </>
        }
      >
        {archiving ? (
          <div className="flex flex-col gap-4">
            {usage !== null ? (
              <p className="font-display text-xl" data-list-usage>
                {t('settings.list.usedIn', { count: usage })}
              </p>
            ) : null}
            {usageFailed ? (
              <DataState
                kind="failed"
                what={t('settings.list.usage')}
                message={t('state.failed', { what: t('settings.list.usage') })}
                onRetry={() => void countUsage(archiving)}
                retryLabel={t('common.tryAgain')}
              />
            ) : null}
            <p className="text-sm text-muted">
              {needsReplacement
                ? t('settings.list.retireBodyUsed', { count: usage!, name: name(archiving) })
                : t('settings.list.retireBody')}
            </p>
            {needsReplacement ? (
              <Field label={t('settings.list.replaceWith')}>
                {(p) => (
                  <Select
                    {...p}
                    value={replaceWith}
                    onValueChange={setReplaceWith}
                    options={rows
                      .filter((r) => r.active && r.id !== archiving.id)
                      .map((r) => ({ value: r.id, label: name(r) }))}
                  />
                )}
              </Field>
            ) : null}
            <Field label={needsReplacement ? t('common.reason') : `${t('common.reason')} (${t('common.optional')})`}>
              {(p) => <Textarea {...p} rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />}
            </Field>
          </div>
        ) : null}
      </Dialog>
    </section>
  );
}
