'use client';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { useMe } from '@/core/auth/me-context';
import { rpc } from '@/core/db/rpc';
import { PartnerPicker } from '@/modules/my-day/screens/PartnerPicker';
import type { PartnerRef } from '@/modules/my-day/types';
import { assignablePeople } from '@/modules/org/pickers';
import { nameOf, type OrgPerson } from '@/modules/org/types';
import { CardField } from '@/modules/pipeline/screens/CardFields';
import { useAct } from '@/modules/pipeline/screens/words';
import { Button } from '@/ui/Button';
import { cn } from '@/ui/cn';
import { DatePicker } from '@/ui/DatePicker';
import { Field } from '@/ui/Field';
import { Input, Textarea } from '@/ui/Input';
import { ReasonDialog } from '@/ui/ReasonDialog';
import { Select } from '@/ui/Select';
import { SideSheet } from '@/ui/SideSheet';
import { added, named, projectWrites, startValues, valueProblems } from '../project';
import { partnerOf } from './words';
import type { Can, Layout, ProjectCard, ProjectDetail } from '../types';

const NONE = '-';

/** A project's form: a new one, or the one that is open. Save sends what was changed; its people and tasks are on its page. */
export function ProjectSheet({
  project,
  layout,
  can,
  people,
  onClose,
  onSaved,
  onRemoved,
}: {
  project: ProjectDetail | null;
  layout: Layout;
  can: Can;
  people: OrgPerson[];
  onClose: () => void;
  onSaved?: (number: string) => void;
  onRemoved?: () => void;
}) {
  const t = useTranslations('pages.projects.form');
  const tc = useTranslations('common');
  const locale = useLocale() as 'en' | 'ar';
  const me = useMe();
  const act = useAct();
  const [was] = useState(() => startValues(project, layout, me.person.id));
  const [now, setNow] = useState(was);
  const [partner, setPartner] = useState<PartnerRef | null>(
    project?.partner_id
      ? {
          id: project.partner_id,
          number: '',
          trade_name_en: project.partner_en ?? '',
          trade_name_ar: project.partner_ar,
        }
      : null,
  );
  const [cards, setCards] = useState<ProjectCard[]>(project?.card ? [project.card] : []);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(false);
  const partnerId = partner?.id;
  // the Pipeline cards of the partner picked, for the project to say which one it comes from
  useEffect(() => {
    if (!partnerId) return;
    let live = true;
    rpc('project_cards', { p_partner: partnerId }).then(
      (r) => live && setCards(r as unknown as ProjectCard[]),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [partnerId]);

  const set = (k: string, v: string) => setNow((x) => ({ ...x, [k]: v }));
  const problems = valueProblems(now, layout);
  const say = (k: string) => (tried && problems[k] ? t(`problems.${problems[k]}`) : undefined);
  const label = (key: string) => {
    const c = layout.columns.find((x) => x.key === key);
    return c ? named(c, locale) : key;
  };
  // a project's partner is its tasks' partner too, so it stays while there are any (OLD-018)
  const fixed = !!project?.tasks.length;
  const own = added(layout);
  const writes = projectWrites(was, now, layout, !project);
  const dirty = project ? Object.keys(writes).length > 0 : JSON.stringify(was) !== JSON.stringify(now);
  const owners = assignablePeople(people)
    .map((x) => ({ value: x.id, label: nameOf(x, locale) }))
    .sort((a, b) => a.label.localeCompare(b.label, locale));
  const holder = people.find((x) => x.id === now.owner_id);
  // someone who left still reads by name on the project that has them
  if (holder && !owners.some((o) => o.value === holder.id))
    owners.unshift({ value: holder.id, label: nameOf(holder, locale) });

  const save = async () => {
    setTried(true);
    if (Object.keys(problems).length) return;
    if (project && !dirty) return onClose();
    setBusy(true);
    const r = (await act(project ? t('saved', { number: project.number }) : t('added'), () =>
      rpc('project_save', {
        // no id means a new project; it has to be said, an argument left out is another function to the database
        p_id: (project?.id ?? null) as string,
        p_values: writes as never,
        ...(project ? { p_version: project.version } : {}),
      }),
    )) as unknown as { number: string } | undefined;
    setBusy(false);
    if (r === undefined) return;
    onClose();
    onSaved?.(r.number);
  };

  return (
    <SideSheet
      open
      onClose={onClose}
      name="project"
      eyebrow={project?.number}
      title={project ? t('editTitle') : t('newTitle')}
      dirty={dirty}
      footer={
        <>
          <Button onClick={onClose}>{tc('cancel')}</Button>
          <Button variant="primary" loading={busy} onClick={() => void save()} data-project-save>
            {tc('save')}
          </Button>
        </>
      }
    >
      <Field label={label('name')} error={say('name')}>
        {(p) => <Input {...p} value={now.name} onChange={(e) => set('name', e.target.value)} />}
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={label('partner')} className="min-w-0">
          {(p) =>
            fixed ? (
              <Input {...p} value={partner ? partnerOf(project!, locale) : t('none')} disabled />
            ) : (
              <PartnerPicker
                id={p.id}
                value={partner}
                onChange={(x) => {
                  setPartner(x);
                  setCards([]);
                  setNow((v) => ({ ...v, partner_id: x?.id ?? '', card: '' }));
                }}
              />
            )
          }
        </Field>
        <Field label={label('owner')} className="min-w-0">
          {(p) => (
            <Select
              {...p}
              value={now.owner_id}
              onValueChange={(v) => set('owner_id', v)}
              disabled={!can.assign}
              options={owners}
            />
          )}
        </Field>
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium leading-[18px] text-strong">{label('status')}</span>
        <div
          role="group"
          aria-label={label('status')}
          className="flex flex-wrap gap-1 rounded-[24px] border border-border bg-raised p-1"
        >
          {layout.statuses
            .filter((s) => s.shown || s.key === was.status)
            .map((s) => (
              <button
                key={s.id}
                type="button"
                aria-pressed={s.key === now.status}
                onClick={() => set('status', s.key)}
                className={cn(
                  'min-h-9 flex-auto rounded-pill px-3 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-focus max-sm:min-h-11',
                  s.key === now.status ? 'bg-primary text-on-primary' : 'text-strong hover:bg-surface',
                )}
                data-status={s.key}
              >
                {named(s, locale)}
              </button>
            ))}
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {(['start_on', 'due_on'] as const).map((k) => (
          <Field key={k} label={t(k)} error={say(k)}>
            {(p) => (
              <DatePicker
                id={p.id}
                value={now[k] || undefined}
                onChange={(v) => set(k, v ?? '')}
                chips="none"
                testId={`project-${k.replace('_on', '')}`}
              />
            )}
          </Field>
        ))}
        <Field label={label('value')} error={say('value_sar')}>
          {(p) => (
            <Input
              {...p}
              inputMode="decimal"
              value={now.value_sar}
              onChange={(e) => set('value_sar', e.target.value)}
            />
          )}
        </Field>
        {partner && cards.length ? (
          <Field label={t('card')} className="min-w-0">
            {(p) => (
              <Select
                {...p}
                value={now.card || NONE}
                onValueChange={(v) => set('card', v === NONE ? '' : v)}
                options={[
                  { value: NONE, label: t('none') },
                  ...cards.map((c) => ({ value: `${c.entity}:${c.id}`, label: `${c.number} · ${c.title}` })),
                ]}
              />
            )}
          </Field>
        ) : null}
        {own.columns.map((c) => (
          <CardField
            key={c.key}
            field={c}
            people={people}
            value={now[`c:${c.key}`] ?? ''}
            onChange={(v) => set(`c:${c.key}`, v)}
            partner={null}
            onPartner={() => undefined}
            readOnly={false}
            error={say(`c:${c.key}`)}
          />
        ))}
      </div>
      <Field label={t('description')}>
        {(p) => (
          <Textarea {...p} rows={3} value={now.description} onChange={(e) => set('description', e.target.value)} />
        )}
      </Field>
      {own.sections
        .filter((s) => s.shown)
        .map((s) => (
          <Field key={s.key} label={named(s, locale)}>
            {(p) => (
              <Textarea
                {...p}
                rows={3}
                value={now[`s:${s.key}`] ?? ''}
                onChange={(e) => set(`s:${s.key}`, e.target.value)}
              />
            )}
          </Field>
        ))}
      {project && onRemoved ? (
        <Button
          variant="danger"
          className="self-start max-sm:h-11"
          onClick={() => setRemoving(true)}
          data-remove-project
        >
          {t('remove')}
        </Button>
      ) : null}
      <ReasonDialog
        open={removing}
        onOpenChange={setRemoving}
        title={t('removeTitle', { name: project?.name ?? '' })}
        destructive
        words={{ reason: t('reason'), save: t('remove'), cancel: tc('cancel'), reasonRequired: t('problems.needed') }}
        onSave={async (reason) => {
          const r = await act(t('removed', { number: project!.number }), () =>
            rpc('projects_remove', { p_ids: [project!.id], p_reason: reason }),
          );
          if (r === undefined) return;
          setRemoving(false);
          onRemoved?.();
        }}
      />
    </SideSheet>
  );
}
