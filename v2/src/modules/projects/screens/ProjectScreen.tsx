'use client';
import {
  Building2,
  CalendarDays,
  Check,
  ChevronRight,
  Clock,
  Gauge,
  ListChecks,
  Pencil,
  Plus,
  SlidersHorizontal,
  SquareKanban,
  StickyNote,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { useMe } from '@/core/auth/me-context';
import { rpc } from '@/core/db/rpc';
import { formatDate, formatMoney, formatNumber } from '@/core/i18n/format';
import { assignablePeople } from '@/modules/org/pickers';
import { avatarOf, nameOf, type OrgPerson } from '@/modules/org/types';
import { PipelineBanner } from '@/modules/pipeline/screens/PipelineBanner';
import { useAct } from '@/modules/pipeline/screens/words';
import { useStatusMove } from '@/modules/tasks/screens/StatusControl';
import { CountBadge } from '@/modules/tasks/screens/TaskBits';
import type { TaskStatus } from '@/modules/tasks/types';
import { Avatar } from '@/ui/Avatar';
import { Button } from '@/ui/Button';
import { StatusChip } from '@/ui/Chip';
import { cn } from '@/ui/cn';
import { DataState } from '@/ui/DataState';
import { DatePicker } from '@/ui/DatePicker';
import { Field } from '@/ui/Field';
import { IconButton } from '@/ui/IconButton';
import { Input, Textarea } from '@/ui/Input';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/ui/Menu';
import { FilesSection } from '@/ui/record/FilesSection';
import { ShowAll } from '@/ui/record/ShowAll';
import { Select } from '@/ui/Select';
import type { ProjectData } from '../load';
import { happenings, isLate, named, progressOf } from '../project';
import type { Health, ProjectDetail, ProjectTask, Section } from '../types';
import { EditProjects } from './EditProjects';
import { ProjectSheet } from './ProjectSheet';
import { HEALTH_TONE, partnerOf, ProgressBar, StatusPill } from './words';

/** Which side of a wide page a section stands on; on a phone they follow each other in their own order. */
const SIDE = new Set(['partner', 'people', 'files']);

/** One project (boards 35 and 37): its figures, tasks, partner, people, files, updates and activity, as an admin arranged them. */
export function ProjectScreen({ data, today }: { data: ProjectData; today: string }) {
  const t = useTranslations('pages.projects');
  const tn = useTranslations('nav');
  const tc = useTranslations('common');
  const locale = useLocale() as 'en' | 'ar';
  const router = useRouter();
  const me = useMe();
  const { project: p } = data;
  const people = data.org?.people ?? [];
  const [sheet, setSheet] = useState<'edit' | 'arrange' | null>(null);
  const shown = p.layout.sections.filter((s) => s.shown);
  const opens = (page: string) => (me.levels[page] ?? 'none') !== 'none';
  const day = (d: string | null) => (d ? formatDate(d, locale) : '');
  const span = p.start_on && p.due_on ? `${day(p.start_on)} – ${day(p.due_on)}` : day(p.due_on ?? p.start_on);

  const draw = (s: Section): ReactNode => {
    const title = named(s, locale);
    switch (s.key) {
      case 'progress':
        return <Figures key={s.id} p={p} title={title} today={today} />;
      case 'tasks':
        return (
          <Tasks key={s.id} p={p} title={title} people={people} statuses={data.statuses} mayAdd={opens('tasks')} />
        );
      case 'partner':
        return p.partner_id ? (
          <PartnerPart key={s.id} p={p} title={title} opens={opens('clients') || opens('suppliers_partners')} />
        ) : null;
      case 'people':
        return <People key={s.id} p={p} title={title} people={people} />;
      case 'files':
        return (
          <FilesSection
            key={s.id}
            entity="project"
            recordId={p.id}
            kinds={data.kinds}
            files={data.files}
            mayWrite={p.may_edit}
            onDone={() => router.refresh()}
            title={title}
          />
        );
      case 'updates':
        return <Updates key={s.id} p={p} title={title} people={people} />;
      case 'activity':
        return <Activity key={s.id} data={data} title={title} people={people} />;
      default: {
        const text = p.sections[s.key];
        return text || p.may_edit ? (
          <Part key={s.id} name={s.key} icon={StickyNote} title={title}>
            {text ? (
              <p className="whitespace-pre-wrap px-5 py-4 text-base text-text [overflow-wrap:anywhere]">{text}</p>
            ) : (
              <div className="px-5 py-4">
                <Button size="sm" className="max-sm:h-11" onClick={() => setSheet('edit')}>
                  {t('write')}
                </Button>
              </div>
            )}
          </Part>
        ) : null;
      }
    }
  };
  const order = new Map(shown.map((s, i) => [s.key, i]));
  const top = shown.filter((s) => s.key === 'progress');
  const rest = shown.filter((s) => s.key !== 'progress');
  const place = (s: Section) => (
    <div key={s.id} style={{ order: order.get(s.key) }} className="min-w-0 empty:hidden" data-section={s.key}>
      {draw(s)}
    </div>
  );

  return (
    <div className="flex min-w-0 flex-col gap-5 max-sm:gap-4" data-project={p.number}>
      <PipelineBanner
        eyebrow={
          <>
            <Link href="/projects" className="hover:underline focus-visible:outline-2 focus-visible:outline-focus">
              {tn('projects')}
            </Link>{' '}
            · <bdi>{p.number}</bdi>
          </>
        }
        title={p.name}
        sub={span}
      >
        <div className="flex flex-wrap gap-2">
          {p.can.edit_layout ? (
            <Button
              className={p.may_edit ? 'max-sm:hidden' : 'max-sm:h-11'}
              icon={<SlidersHorizontal aria-hidden="true" />}
              onClick={() => setSheet('arrange')}
              data-arrange
            >
              {t('arrange')}
            </Button>
          ) : null}
          {p.may_edit ? (
            <Button
              className="max-sm:h-11"
              icon={<Pencil aria-hidden="true" />}
              onClick={() => setSheet('edit')}
              data-edit-project
            >
              {t('edit.open')}
            </Button>
          ) : null}
          {/* V816: on a phone Edit is the one action; Arrange stands behind the ⋯ */}
          {p.can.edit_layout && p.may_edit ? (
            <Menu>
              <MenuTrigger asChild>
                <Button aria-label={tc('more')} className="max-sm:h-11 sm:hidden" data-project-more>
                  ⋯
                </Button>
              </MenuTrigger>
              <MenuContent>
                <MenuItem
                  icon={<SlidersHorizontal aria-hidden="true" />}
                  onSelect={() => setSheet('arrange')}
                  data-menu-arrange
                >
                  {t('arrange')}
                </MenuItem>
              </MenuContent>
            </Menu>
          ) : null}
        </div>
      </PipelineBanner>
      {data.failed.length ? <DataState kind="failed" what={t('names')} onRetry={() => router.refresh()} /> : null}
      {top.map(draw)}
      {p.description ? (
        <p className="whitespace-pre-wrap text-base text-text [overflow-wrap:anywhere]" data-project-description>
          {p.description}
        </p>
      ) : null}
      {/* two columns on a desk; on a phone the columns fall away and every section stands in the arranged order */}
      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)] lg:items-start">
        <div className="contents lg:flex lg:flex-col lg:gap-4">{rest.filter((s) => !SIDE.has(s.key)).map(place)}</div>
        <div className="contents lg:flex lg:flex-col lg:gap-4">{rest.filter((s) => SIDE.has(s.key)).map(place)}</div>
      </div>

      {sheet === 'edit' ? (
        <ProjectSheet
          project={p}
          layout={p.layout}
          can={p.can}
          people={people}
          onClose={() => setSheet(null)}
          onRemoved={() => router.push('/projects')}
        />
      ) : null}
      {sheet === 'arrange' ? <EditProjects layout={p.layout} at="sections" onClose={() => setSheet(null)} /> : null}
    </div>
  );
}

/** A section of the page: its mark, its name, what stands beside it, and what it holds. */
function Part({
  name,
  icon: Icon,
  title,
  sub,
  count,
  action,
  children,
}: {
  name: string;
  icon: LucideIcon;
  title: string;
  sub?: string;
  count?: number;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={title}
      className="overflow-hidden rounded-lg border border-border bg-raised shadow-1"
      data-part={name}
    >
      <header className="flex min-h-[72px] items-center gap-3 border-b border-border px-5 py-3 max-sm:px-4">
        <span className="grid size-10 shrink-0 place-items-center rounded-pill bg-accent-soft text-accent-ink">
          <Icon className="size-5" aria-hidden="true" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <h2 className="text-base font-semibold text-strong">{title}</h2>
          {sub ? <span className="text-sm text-muted">{sub}</span> : null}
        </span>
        {count === undefined ? null : <CountBadge count={count} />}
        {action}
      </header>
      {children}
    </section>
  );
}

function Figures({ p, title, today }: { p: ProjectDetail; title: string; today: string }) {
  const t = useTranslations('pages.projects');
  const locale = useLocale() as 'en' | 'ar';
  const value = progressOf(p);
  const status = p.layout.columns.find((c) => c.key === 'status');
  const worth = p.layout.columns.find((c) => c.key === 'value');
  const tile = 'flex min-h-20 min-w-0 flex-col gap-1 rounded-lg bg-surface p-3';
  const big = 'font-display text-2xl font-semibold text-strong';
  return (
    <dl className="grid grid-cols-2 gap-2 lg:auto-cols-fr lg:grid-flow-col lg:grid-cols-none" data-part="progress">
      <div className={tile}>
        <dt className="text-sm text-muted">{title}</dt>
        <dd className={big} data-percent>
          {formatNumber(value, locale)}%
        </dd>
        <ProgressBar value={value} />
      </div>
      <div className={tile}>
        <dt className="text-sm text-muted">{t('tasksDone')}</dt>
        <dd className="flex items-baseline gap-2">
          <span className={big}>{formatNumber(p.tasks_done, locale)}</span>
          <span className="text-sm text-muted">{t('ofTotal', { total: formatNumber(p.tasks_total, locale) })}</span>
        </dd>
      </div>
      {p.due_on ? (
        <div className={tile}>
          <dt className="text-sm text-muted">{isLate(p, today) ? t('late') : t('due')}</dt>
          <dd className={cn(big, isLate(p, today) && 'text-danger')}>{formatDate(p.due_on, locale)}</dd>
        </div>
      ) : null}
      <div className={tile}>
        <dt className="text-sm text-muted">{status ? named(status, locale) : ''}</dt>
        <dd className="flex min-h-8 items-center">
          <StatusPill project={p} />
        </dd>
      </div>
      {p.value_sar !== null && worth ? (
        <div className={tile}>
          <dt className="text-sm text-muted">{named(worth, locale)}</dt>
          <dd className={big}>{formatMoney(Number(p.value_sar), locale)}</dd>
        </div>
      ) : null}
    </dl>
  );
}

function Tasks({
  p,
  title,
  people,
  statuses,
  mayAdd,
}: {
  p: ProjectDetail;
  title: string;
  people: OrgPerson[];
  statuses: TaskStatus[];
  mayAdd: boolean;
}) {
  const t = useTranslations('pages.projects');
  const me = useMe();
  const locale = useLocale() as 'en' | 'ar';
  const [adding, setAdding] = useState(false);
  const may = mayAdd && ['own', 'full'].includes(me.levels.tasks ?? 'none');
  return (
    <Part
      name="tasks"
      icon={ListChecks}
      title={title}
      sub={t('doneCount', { done: formatNumber(p.tasks_done, locale), total: formatNumber(p.tasks_total, locale) })}
      action={
        may ? <IconButton label={t('task.add')} icon={<Plus />} onClick={() => setAdding(true)} data-add-task /> : null
      }
    >
      {adding ? <NewTask p={p} people={people} onClose={() => setAdding(false)} /> : null}
      {p.tasks.length ? (
        <ul className="py-1.5">
          {p.tasks.map((x) => (
            <TaskLine key={x.id} task={x} person={people.find((o) => o.id === x.owner_id)} statuses={statuses} />
          ))}
        </ul>
      ) : adding ? null : (
        <p className="px-5 py-4 text-base text-muted">{t('task.none')}</p>
      )}
    </Part>
  );
}

/** One task: a tick that marks it done (or not started again), its name, its day and whose it is. */
function TaskLine({ task, person, statuses }: { task: ProjectTask; person?: OrgPerson; statuses: TaskStatus[] }) {
  const t = useTranslations('pages.projects');
  const locale = useLocale() as 'en' | 'ar';
  const move = useStatusMove(task, statuses);
  const done = task.meaning === 'done';
  const back = statuses.find((s) => s.meaning === 'not_started' && s.active);
  const press = done ? (back ? () => void move.choose({ kind: 'status', status: back }) : null) : move.markDone;
  return (
    <li className="flex min-h-11 items-center gap-1 ps-2.5 pe-5 max-sm:ps-1.5 max-sm:pe-4" data-task={task.number}>
      <button
        type="button"
        role="checkbox"
        aria-checked={done}
        aria-label={t('task.done', { title: task.title })}
        disabled={!task.may_act || !press || move.busy}
        onClick={() => void press?.()}
        className="grid size-11 shrink-0 place-items-center rounded-pill focus-visible:outline-2 focus-visible:outline-focus disabled:cursor-default"
      >
        <span
          className={cn(
            'grid size-[22px] place-items-center rounded-pill border-[1.5px]',
            done ? 'border-primary bg-primary text-on-primary' : 'border-border-strong bg-raised',
          )}
        >
          {done ? <Check className="size-3.5" strokeWidth={3} aria-hidden="true" /> : null}
        </span>
      </button>
      <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1 py-1.5">
        <Link
          href={`/tasks/${task.number}`}
          className={cn(
            'min-w-0 flex-1 basis-40 text-base [overflow-wrap:anywhere] hover:underline focus-visible:outline-2 focus-visible:outline-focus',
            done ? 'text-muted line-through' : 'text-strong',
          )}
        >
          {task.title}
        </Link>
        {task.due_on ? (
          <span className="inline-flex h-6 shrink-0 items-center gap-1.5 rounded-pill border border-border px-2 text-xs font-medium text-text">
            <CalendarDays className="size-3.5 text-muted" aria-hidden="true" />
            {formatDate(task.due_on, locale)}
          </span>
        ) : null}
        {person ? (
          <span title={nameOf(person, locale)}>
            <Avatar person={avatarOf(person, locale)} size="xs" ring="none" />
          </span>
        ) : null}
      </span>
      {move.dialogs}
    </li>
  );
}

function NewTask({ p, people, onClose }: { p: ProjectDetail; people: OrgPerson[]; onClose: () => void }) {
  const t = useTranslations('pages.projects');
  const tc = useTranslations('common');
  const locale = useLocale() as 'en' | 'ar';
  const me = useMe();
  const act = useAct();
  const [title, setTitle] = useState('');
  const [due, setDue] = useState<string | undefined>();
  const on = new Set(p.people.map((x) => x.id));
  // whose it is: the people on the project first, then the rest of the team
  const owners = assignablePeople(people)
    .filter((x) => on.has(x.id) || x.id === me.person.id || p.can.assign)
    .sort(
      (a, b) =>
        Number(on.has(b.id)) - Number(on.has(a.id)) || nameOf(a, locale).localeCompare(nameOf(b, locale), locale),
    );
  const [owner, setOwner] = useState(owners.some((x) => x.id === me.person.id) ? me.person.id : p.owner_id);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!title.trim()) return;
    setBusy(true);
    const r = await act(t('task.added'), () =>
      rpc('task_create', {
        p_values: {
          title: title.trim(),
          project_id: p.id,
          work_type: p.work_type,
          owner_id: owner,
          ...(due ? { due_on: due } : {}),
        },
      }),
    );
    setBusy(false);
    if (r !== undefined) onClose();
  };
  return (
    <div className="flex flex-col gap-3 border-b border-border p-5 max-sm:p-4" data-new-task>
      <Field label={t('task.title')}>
        {(x) => <Input {...x} autoFocus value={title} onChange={(e) => setTitle(e.target.value)} />}
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('due')}>
          {(x) => <DatePicker id={x.id} value={due} onChange={setDue} chips="due" testId="project-task-due" />}
        </Field>
        <Field label={t('responsible')} className="min-w-0">
          {(x) => (
            <Select
              {...x}
              value={owner}
              onValueChange={setOwner}
              options={owners.map((o) => ({ value: o.id, label: nameOf(o, locale) }))}
            />
          )}
        </Field>
      </div>
      <div className="flex justify-end gap-2">
        <Button className="max-sm:h-11" onClick={onClose}>
          {tc('cancel')}
        </Button>
        <Button
          className="max-sm:h-11"
          variant="primary"
          loading={busy}
          disabled={!title.trim()}
          onClick={() => void save()}
          data-save-task
        >
          {t('task.add')}
        </Button>
      </div>
    </div>
  );
}

const row = 'flex min-h-12 items-center gap-3 px-5 py-2 text-base text-strong max-sm:px-4';
const pressable =
  'hover:bg-surface focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus';

function PartnerPart({ p, title, opens }: { p: ProjectDetail; title: string; opens: boolean }) {
  const locale = useLocale();
  const body = (
    <>
      <Building2 className="size-5 shrink-0 text-muted" aria-hidden="true" />
      <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{partnerOf(p, locale)}</span>
    </>
  );
  return (
    <Part name="partner" icon={Building2} title={title}>
      <div className="divide-y divide-border">
        {opens ? (
          <Link href={`/partners/${p.partner_id}`} className={cn(row, pressable)} data-open-partner>
            {body}
            <ChevronRight className="size-5 text-muted rtl:rotate-180" aria-hidden="true" />
          </Link>
        ) : (
          <div className={row}>{body}</div>
        )}
        {p.card ? (
          <Link href={`/pipeline?card=${p.card.id}`} className={cn(row, pressable)} data-open-card>
            <SquareKanban className="size-5 shrink-0 text-muted" aria-hidden="true" />
            <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{p.card.title}</span>
            <bdi className="font-data text-sm">{p.card.number}</bdi>
          </Link>
        ) : null}
      </div>
    </Part>
  );
}

function People({ p, title, people }: { p: ProjectDetail; title: string; people: OrgPerson[] }) {
  const t = useTranslations('pages.projects');
  const locale = useLocale() as 'en' | 'ar';
  const act = useAct();
  const on = new Set(p.people.map((x) => x.id));
  const free = assignablePeople(people)
    .filter((x) => !on.has(x.id) && x.department_id === p.department_id)
    .sort((a, b) => nameOf(a, locale).localeCompare(nameOf(b, locale), locale));
  const put = (who: OrgPerson, add: boolean) =>
    act(t(add ? 'people.added' : 'people.removed', { name: nameOf(who, locale) }), () =>
      rpc('project_member_set', { p_project: p.id, p_person: who.id, p_on: add }),
    );
  return (
    <Part
      name="people"
      icon={Users}
      title={title}
      count={p.people.length}
      action={
        p.may_edit && free.length ? (
          <Menu>
            <MenuTrigger asChild>
              <IconButton label={t('people.add')} icon={<Plus />} data-add-person />
            </MenuTrigger>
            <MenuContent align="end" className="max-h-[60dvh] overflow-y-auto">
              {free.map((x) => (
                <MenuItem key={x.id} className="max-sm:h-11" onSelect={() => void put(x, true)}>
                  {nameOf(x, locale)}
                </MenuItem>
              ))}
            </MenuContent>
          </Menu>
        ) : null
      }
    >
      <ul className="divide-y divide-border">
        {p.people.map((x) => {
          const who = people.find((o) => o.id === x.id);
          const name = who ? nameOf(who, locale) : t('people.left');
          return (
            <li key={x.id} className={row}>
              {who ? <Avatar person={avatarOf(who, locale)} size="md" ring="none" decorative /> : null}
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{name}</span>
              {x.part === 'responsible' ? (
                <StatusChip tone="neutral">{t('responsible')}</StatusChip>
              ) : (
                <span className="text-sm text-muted">{t('people.member')}</span>
              )}
              {x.part === 'member' && p.may_edit && who ? (
                <IconButton
                  size="sm"
                  label={t('people.remove', { name })}
                  icon={<X />}
                  onClick={() => void put(who, false)}
                />
              ) : null}
            </li>
          );
        })}
      </ul>
    </Part>
  );
}

const HEALTHS: Health[] = ['on_track', 'at_risk', 'off_track'];
/** How the project is going: the latest word on it, and one more line for whoever may say it. */
function Updates({ p, title, people }: { p: ProjectDetail; title: string; people: OrgPerson[] }) {
  const t = useTranslations('pages.projects');
  const tc = useTranslations('common');
  const locale = useLocale() as 'en' | 'ar';
  const act = useAct();
  const [health, setHealth] = useState<Health | null>(null);
  const [line, setLine] = useState('');
  const [busy, setBusy] = useState(false);
  const say = async () => {
    if (!health || !line.trim()) return;
    setBusy(true);
    const r = await act(t('update.added'), () =>
      rpc('project_health_set', { p_project: p.id, p_health: health, p_line: line.trim() }),
    );
    setBusy(false);
    if (r === undefined) return;
    setHealth(null);
    setLine('');
  };
  const by = (id: string) => {
    const x = people.find((o) => o.id === id);
    return x ? nameOf(x, locale) : '';
  };
  return (
    <Part
      name="updates"
      icon={Gauge}
      title={title}
      action={
        p.may_edit && !health ? (
          <IconButton label={t('update.add')} icon={<Plus />} onClick={() => setHealth('on_track')} data-add-update />
        ) : null
      }
    >
      {health ? (
        <div className="flex flex-col gap-3 border-b border-border p-5 max-sm:p-4" data-new-update>
          <div role="group" aria-label={t('update.how')} className="flex flex-wrap gap-2">
            {HEALTHS.map((h) => (
              <button
                key={h}
                type="button"
                aria-pressed={h === health}
                onClick={() => setHealth(h)}
                className={cn(
                  'min-h-9 rounded-pill border px-4 text-sm font-medium focus-visible:outline-2 focus-visible:outline-focus max-sm:min-h-11',
                  h === health ? 'border-sel bg-sel text-on-sel' : 'border-border-strong bg-raised text-text',
                )}
                data-health={h}
              >
                {t(`health.${h}`)}
              </button>
            ))}
          </div>
          <Field label={t('update.line')}>
            {(x) => <Textarea {...x} rows={2} autoFocus value={line} onChange={(e) => setLine(e.target.value)} />}
          </Field>
          <div className="flex justify-end gap-2">
            <Button className="max-sm:h-11" onClick={() => setHealth(null)}>
              {tc('cancel')}
            </Button>
            <Button
              className="max-sm:h-11"
              variant="primary"
              loading={busy}
              disabled={!line.trim()}
              onClick={() => void say()}
              data-save-update
            >
              {tc('save')}
            </Button>
          </div>
        </div>
      ) : null}
      {p.health_history.length ? (
        <ShowAll
          labels={{ showAll: (count) => t('showAll', { count }), showLess: t('showLess') }}
          initial={2}
          render={(rows) => <ul className="divide-y divide-border">{rows}</ul>}
          items={p.health_history.map((h, i) => (
            <li key={i} className="flex flex-col gap-1 px-5 py-3 max-sm:px-4">
              <span className="flex items-center gap-3">
                <StatusChip tone={HEALTH_TONE[h.health]}>{t(`health.${h.health}`)}</StatusChip>
                <span className="ms-auto text-sm text-muted">{formatDate(h.happened_on, locale)}</span>
              </span>
              <span className="text-base text-strong [overflow-wrap:anywhere]">{h.line}</span>
              <span className="text-sm text-muted">{by(h.by)}</span>
            </li>
          ))}
          className="[&>button]:m-2"
        />
      ) : health ? null : (
        <p className="px-5 py-4 text-base text-muted">{t('update.none')}</p>
      )}
    </Part>
  );
}

function Activity({ data, title, people }: { data: ProjectData; title: string; people: OrgPerson[] }) {
  const t = useTranslations('pages.projects');
  const locale = useLocale() as 'en' | 'ar';
  const all = happenings(data.project, data.files ?? []);
  return (
    <Part name="activity" icon={Clock} title={title} count={all.length}>
      <ShowAll
        labels={{ showAll: (count) => t('showAll', { count }), showLess: t('showLess') }}
        initial={6}
        render={(rows) => <ul className="divide-y divide-border">{rows}</ul>}
        items={all.map((x, i) => {
          const who = people.find((o) => o.id === x.by);
          return (
            <li key={i} className="flex items-center gap-3 px-5 py-2.5 max-sm:px-4" data-happened={x.kind}>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-base text-strong [overflow-wrap:anywhere]">
                  {t(`happened.${x.kind}`, { what: (locale === 'ar' ? x.what_ar : x.what_en) ?? '' })}
                </span>
                {who ? <span className="text-sm text-muted">{nameOf(who, locale)}</span> : null}
              </span>
              <span className="shrink-0 text-sm text-muted">{formatDate(x.at, locale)}</span>
            </li>
          );
        })}
        className="[&>button]:m-2"
      />
    </Part>
  );
}
