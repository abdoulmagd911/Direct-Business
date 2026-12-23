'use client';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { useMe } from '@/core/auth/me-context';
import { command } from '@/core/commands/run';
import { rpc } from '@/core/db/rpc';
import { useRules } from '@/core/settings/app-flags';
import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Dialog';
import { Field } from '@/ui/Field';
import { Input, Textarea } from '@/ui/Input';
import { Select } from '@/ui/Select';
import { toast } from '@/ui/Toast';
import type { OrgAnswer } from '@/modules/org/types';
import type { ListEntry } from '@/modules/partners/types';
import { nameOf } from '@/modules/org/types';
import {
  mayPickOwnerOnCreate,
  mayAddTask,
  noTeamToWorkIn,
  quickAddOwners,
  quickAddRefusalKey,
  quickAddValues,
  TITLE_MAX,
  type QuickAddInput,
} from '../rules';
import type { NamePick } from '../types';
import { withRefusal } from '@/core/commands/refusal';
import { readDateInTitle } from '@/modules/my-day/title-date';
import { TitleDateChip } from '@/modules/my-day/screens/TitleDateChip';
import { DueDayPicker } from './DueDayPicker';
import { useCommandWords } from './words';

const NONE = '__none';

/** A My day note being turned into a task (V433, V605 (3)): the same form, sent through api.note_turn_into. */
export type FromNote = { id: string; hasItems: boolean };

/**
 * Quick add (§3.7, V464): a title, then optionally the owner, a due day, a client or a project, a priority and
 * notes. The owner is offered to someone who may give work to others (`tasks.assign`) — and, since P1b (own tasks
 * only, FIX-05 F024), to anyone creating their own task: the task is the creator's own work, so they may pick its
 * owner; giving work to others still needs `tasks.assign` once the task exists and belongs to someone else. Left at
 * "Default", the database names it (the project's owner, else the client's account manager, else me). Someone in no
 * team gets no Default and must pick an owner (V277).
 */
export function QuickAdd({
  open,
  onOpenChange,
  org,
  partners,
  projects,
  priorities,
  initial,
  fromNote,
  onAdded,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  org: OrgAnswer | null;
  partners: NamePick[];
  projects: NamePick[];
  /** FIX-05 (F021): the task priorities, from the settings list. */
  priorities: ListEntry[];
  initial?: Partial<QuickAddInput>;
  fromNote?: FromNote;
  onAdded?: (r: { id: string; number: string }) => void;
}) {
  const t = useTranslations();
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={fromNote ? t('pages.myDay.turn.taskTitle') : t('pages.tasks.add.title')}
      closeLabel={t('common.close')}
      size="sm"
    >
      {open ? (
        <QuickAddForm
          org={org}
          partners={partners}
          projects={projects}
          priorities={priorities}
          initial={initial}
          fromNote={fromNote}
          onClose={() => onOpenChange(false)}
          onAdded={onAdded}
        />
      ) : null}
    </Dialog>
  );
}

export function QuickAddForm({
  org,
  partners,
  projects,
  priorities,
  initial,
  fromNote,
  onClose,
  onAdded,
}: {
  org: OrgAnswer | null;
  partners: NamePick[];
  projects: NamePick[];
  priorities: ListEntry[];
  initial?: Partial<QuickAddInput>;
  fromNote?: FromNote;
  onClose: () => void;
  onAdded?: (r: { id: string; number: string }) => void;
}) {
  const t = useTranslations();
  const me = useMe();
  const words = useCommandWords();
  const { times } = useRules();
  const [f, setF] = useState<QuickAddInput>({ title: '', ...initial });
  const [error, setError] = useState<string | undefined>();
  const [dueError, setDueError] = useState<string | undefined>();
  const [ownerError, setOwnerError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  // Landing 34 (item 6): a save the server refused, or never answered, is said HERE, in the form, and stays until the
  // next try — the toast alone (8 s, at the top of a phone) was easy to miss, and the form then read as "it spun,
  // came back, and said nothing". Everything typed stays as it is: nothing here clears the form on a failure.
  const [failed, setFailed] = useState<string | undefined>();
  // a date typed in the title sets the due day, unless one is already chosen or the person took it away (V639 (1))
  const [dismissed, setDismissed] = useState('');
  const typed = f.due ? null : readDateInTitle(f.title, new Date(), times.morning);
  const read = typed && typed.found !== dismissed ? typed : null;
  const canAssign = me.capabilities.includes('tasks.assign');
  // FIX-05 (F024): the Owner picker on a task being created — the creator's own work (P1b, own tasks only).
  const mayPickOwner = mayPickOwnerOnCreate(canAssign, me.person.team_id);
  const locale = useLocale() as 'en' | 'ar';
  const pick = (x: NamePick) => (locale === 'ar' && x.name_ar ? x.name_ar : x.name_en);
  const priorityName = (x: ListEntry) => (locale === 'ar' && x.name_ar ? x.name_ar : x.name_en);
  const owners = quickAddOwners(me.person.team_id, org?.people ?? []);
  const ownerRequired = canAssign && !owners.offerDefault;
  const people = owners.people
    .map((p) => ({ value: p.id, label: nameOf(p, locale) }))
    .sort((a, b) => a.label.localeCompare(b.label));
  const quickWords = (done: string) => {
    const w = {
      ...words(done),
      has: (k: string) => t.has(quickAddRefusalKey(k)),
      failed: (k: string, d: string) => t(quickAddRefusalKey(k), { detail: d }),
    };
    // turned into from a note, it is a dialog, not a page: "not enough access" says so in its own words
    return fromNote ? withRefusal(w, t('pages.myDay.turn.refused.task')) : w;
  };

  const sayWhoOwnsIt = async (id: string) => {
    let owner: string | null | undefined;
    try {
      owner = ((await rpc('task', { p_id: id })) as { owner_id?: string | null } | null)?.owner_id;
    } catch {
      return; // the task was added and said so; this second line is a courtesy, never a failure
    }
    if (!owner || owner === me.person.id) return;
    const person = org?.people.find((p) => p.id === owner);
    toast.done(
      t('pages.tasks.add.wentTo', { name: person ? nameOf(person, locale) : t('pages.tasks.add.someoneElse') }),
      { description: t('pages.tasks.add.wentToWhere') },
    );
  };

  const save = async () => {
    const r = quickAddValues(read ? { ...f, due: read.day } : f, me.person.id, { ownerRequired });
    if ('error' in r) {
      const said = t(`pages.tasks.add.${r.error}`, { max: TITLE_MAX });
      // each error is said under its own field: a Due error never under Title (V286)
      if (r.error === 'owner_required') setOwnerError(said);
      else if (r.error === 'due_invalid') setDueError(said);
      else setError(said);
      return;
    }
    setBusy(true);
    setFailed(undefined);
    // the refusal's words — the ones the toast says (the refusal's own, or "The server did not answer") — are
    // kept in the form as well
    const said = quickWords(t('pages.tasks.add.added', { title: r.values.title as string }));
    await command(
      {
        ...said,
        failed: (key, detail) => {
          const line = said.failed(key, detail);
          setFailed(line);
          return line;
        },
      },
      () =>
        (fromNote
          ? rpc('note_turn_into', {
              p_note: fromNote.id,
              p_kind: 'task',
              // a checklist's items always become the task's action items, never lines in its notes (V287)
              p_values: { ...r.values, ...(fromNote.hasItems ? { action_items: true } : {}) } as never,
            })
          : rpc('task_create', { p_values: r.values as never })) as Promise<{
          id: string;
          number: string;
          request_id: string;
        }>,
      {
        after: (res) => {
          onClose();
          if (res) onAdded?.({ id: res.id, number: res.number });
          // Landing 57: left at Default, the database names the owner (V464) — often the project's owner or the
          // client's account manager, not the person adding it. Say who, so the task is not "lost" from My work.
          if (res && !fromNote && !r.values.owner_id) void sayWhoOwnsIt(res.id);
        },
      },
    );
    setBusy(false);
  };

  // Landing 65 (B13): someone who reads Tasks and may not add one — a Viewer who opened /tasks/new from an old link or
  // a typed address — is told so in plain words; the form the database would refuse is never drawn
  if (!mayAddTask(me.levels.tasks))
    return (
      <div className="flex flex-col gap-4" data-quick-add data-read-only>
        <p className="text-base text-muted">{t('pages.tasks.readOnly')}</p>
        <div className="flex justify-end pt-2">
          <Button variant="ghost" onClick={onClose}>
            {t('common.close')}
          </Button>
        </div>
      </div>
    );

  if (noTeamToWorkIn(me.person.team_id, canAssign))
    return (
      <div className="flex flex-col gap-4" data-quick-add data-no-team>
        <p className="text-base text-muted">{t('pages.tasks.noTeam')}</p>
        <div className="flex justify-end pt-2">
          <Button variant="ghost" onClick={onClose}>
            {t('common.close')}
          </Button>
        </div>
      </div>
    );

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
      data-quick-add
    >
      <Field label={t('pages.tasks.fields.title')} error={error}>
        {(p) => (
          <Input
            {...p}
            autoFocus
            maxLength={TITLE_MAX + 50}
            value={f.title}
            onChange={(e) => {
              setError(undefined);
              setF({ ...f, title: e.target.value });
            }}
            name="title"
          />
        )}
      </Field>
      {mayPickOwner ? (
        <Field label={t('pages.tasks.fields.responsible')} error={ownerError}>
          {(p) =>
            owners.offerDefault ? (
              <Select
                id={p.id}
                value={f.ownerId ?? NONE}
                onValueChange={(v) => setF({ ...f, ownerId: v === NONE ? undefined : v })}
                options={[{ value: NONE, label: t('pages.tasks.add.defaultOwner') }, ...people]}
              />
            ) : (
              <Select
                id={p.id}
                value={f.ownerId ?? ''}
                placeholder={t('pages.tasks.add.owner_required')}
                onValueChange={(v) => {
                  setOwnerError(undefined);
                  setF({ ...f, ownerId: v });
                }}
                options={people}
              />
            )
          }
        </Field>
      ) : null}
      {read ? <TitleDateChip read={read} what="due" onRemove={() => setDismissed(read.found)} /> : null}
      {/* FIX-05 (F021): the task's priority, from the settings list — left unset, the task has none. */}
      {priorities.length ? (
        <Field label={t('pages.tasks.fields.priority')}>
          {(p) => (
            <Select
              id={p.id}
              value={f.priority ?? NONE}
              onValueChange={(v) => setF({ ...f, priority: v === NONE ? undefined : v })}
              options={[
                { value: NONE, label: t('common.none') },
                ...priorities.map((x) => ({ value: x.key, label: priorityName(x) })),
              ]}
            />
          )}
        </Field>
      ) : null}
      <Field label={t('pages.tasks.fields.due')} error={dueError}>
        {(p) => (
          <DueDayPicker
            id={p.id}
            describedBy={p['aria-describedby']}
            invalid={p['aria-invalid']}
            value={f.due}
            onChange={(due) => {
              setDueError(undefined);
              setF({ ...f, due });
            }}
          />
        )}
      </Field>
      {partners.length ? (
        <Field label={t('pages.tasks.fields.client')}>
          {(p) => (
            <Select
              id={p.id}
              value={f.partnerId ?? NONE}
              onValueChange={(v) => setF({ ...f, partnerId: v === NONE ? undefined : v, projectId: undefined })}
              options={[
                { value: NONE, label: t('pages.tasks.add.internal') },
                ...partners.map((x) => ({ value: x.id, label: pick(x) })),
              ]}
            />
          )}
        </Field>
      ) : null}
      {projects.length ? (
        <Field label={t('pages.tasks.fields.project')}>
          {(p) => (
            <Select
              id={p.id}
              value={f.projectId ?? NONE}
              onValueChange={(v) => setF({ ...f, projectId: v === NONE ? undefined : v, partnerId: undefined })}
              options={[
                { value: NONE, label: t('common.none') },
                ...projects.map((x) => ({ value: x.id, label: `${x.number} · ${pick(x)}` })),
              ]}
            />
          )}
        </Field>
      ) : null}
      {/* FIX-05 (F023): free notes, saved on the record. */}
      <Field label={t('pages.tasks.fields.notes')}>
        {(p) => (
          <Textarea
            {...p}
            rows={3}
            value={f.notes ?? ''}
            onChange={(e) => setF({ ...f, notes: e.target.value })}
            name="notes"
          />
        )}
      </Field>
      {failed ? (
        <p
          role="alert"
          className="rounded-md bg-danger-soft px-3 py-2.5 text-base font-medium text-danger [overflow-wrap:anywhere]"
          data-quick-add-failed
        >
          {failed} {t('pages.tasks.add.notSaved')}
        </p>
      ) : null}
      <div className="flex justify-end gap-2 pt-2">
        <Button variant="ghost" onClick={onClose}>
          {t('common.cancel')}
        </Button>
        <Button variant="primary" type="submit" loading={busy} data-quick-add-save>
          {t('pages.tasks.add.save')}
        </Button>
      </div>
    </form>
  );
}
