'use client';
import { ChevronDown, FlaskConical, Plus, Search } from 'lucide-react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import type { Me } from '@/core/auth/me';
import { run } from '@/core/commands/run';
import { DbError, type DbErrorKind } from '@/core/db/errors';
import { rpc } from '@/core/db/rpc';
import { offersSwitch, offersSwitchOver } from '@/core/test-switch/offer';
import { navStartedTo } from '@/ui/shell/nav-pending';
import { useTestSwitch } from '@/core/test-switch/use-test-switch';
import { formatDate } from '@/core/i18n/format';
import { modules } from '@/core/registry';
import { searchPeople, searchWords } from '../people-search';
import type { SettingDefRow } from '@/modules/settings/schema';
import { SettingCard } from '@/modules/settings/screens/SettingCard';
import { Avatar } from '@/ui/Avatar';
import { Button } from '@/ui/Button';
import { Checkbox } from '@/ui/Checkbox';
import { cn } from '@/ui/cn';
import { StatusChip } from '@/ui/Chip';
import { DataState } from '@/ui/DataState';
import { Dialog } from '@/ui/Dialog';
import { Field } from '@/ui/Field';
import { Input } from '@/ui/Input';
import { ReasonDialog } from '@/ui/ReasonDialog';
import { ScrollCue } from '@/ui/ScrollCue';
import { Select } from '@/ui/Select';
import { useChanged } from '@/ui/use-changed';
import { useMediaQuery } from '@/ui/useMediaQuery';
import { Switch } from '@/ui/Switch';
import { Tabs } from '@/ui/Tabs';
import {
  LEVELS,
  avatarOf,
  nameOf,
  type Level,
  type MatrixAnswer,
  type OrgAnswer,
  type OrgRole,
  type OrgTeam,
  type PeopleAnswer,
  type PersonRow,
} from '../types';

export type { MatrixAnswer, OrgAnswer, PeopleAnswer } from '../types';

const TABS = ['people', 'teams', 'access'] as const;
/** The old tab addresses land on Access, where Roles and the sign-in settings now live (V217, cut 10). */
const FOLDED: Record<string, (typeof TABS)[number]> = { roles: 'access', settings: 'access' };

/** The page labels of the registry, for the access matrix. */
function pageLabels(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of modules) for (const p of m.pages ?? []) out[p.key] = p.label;
  return out;
}
function capLabels(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of modules) for (const c of m.capabilities ?? []) out[c.key] = c.label;
  return out;
}

/**
 * People & access (V97, V125, V132, V217; admins only): one tab row — People · Teams · Access; Access carries the
 * matrix, then Roles and Sign-in as its sections.
 * People are added here and opened on their record page; teams are retired with a move-to, never deleted (D11);
 * roles are renamed; the access matrix sets each role's starting level per page and its capabilities, every change
 * with its reason and one Undo.
 */
export function OrgAccess({
  me,
  tab,
  org,
  people,
  matrix,
  settings,
  canEdit,
  today,
}: {
  me: Me;
  tab: string;
  org: OrgAnswer;
  people: PeopleAnswer;
  matrix: MatrixAnswer;
  settings: SettingDefRow[];
  canEdit: boolean;
  /** Riyadh's date on the server, for the day a setting change applies from (PRF-139). */
  today: string;
}) {
  const t = useTranslations();
  const current = (TABS as readonly string[]).includes(tab) ? tab : (FOLDED[tab] ?? 'people');
  return (
    <>
      <div data-wide>
        <Tabs
          label={t('nav.settings.org')}
          value={current}
          tabs={TABS.map((k) => ({
            value: k,
            label: t(`settings.tabs.${k}`),
            href: `/settings/org?tab=${k}`,
            count:
              k === 'people'
                ? people.filter((p) => p.active).length
                : k === 'teams'
                  ? org.teams.filter((x) => x.active).length
                  : undefined,
          }))}
        />
      </div>
      {current === 'people' ? <PeopleTab me={me} org={org} people={people} today={today} /> : null}
      {current === 'teams' ? <TeamsTab org={org} people={people} today={today} /> : null}
      {current === 'access' ? (
        <>
          <AccessTab matrix={matrix} />
          <section className="flex flex-col gap-4" data-access-section="roles" data-wide>
            <h2 className="font-display text-lg font-semibold text-strong">{t('settings.tabs.roles')}</h2>
            <RolesTab org={org} people={people} />
          </section>
          <section className="flex flex-col gap-4" data-access-section="sign-in">
            <h2 className="font-display text-lg font-semibold text-strong">{t('settings.tabs.signIn')}</h2>
            {settings.map((def) => (
              <SettingCard key={def.key} def={def} departments={org.departments} canEdit={canEdit} today={today} />
            ))}
          </section>
        </>
      ) : null}
    </>
  );
}

function useWords(done: string) {
  const t = useTranslations();
  return {
    done,
    undo: t('common.undo'),
    undone: t('activity.undone'),
    has: (k: string) => t.has(k),
    failed: (k: string, d: string) => t(k, { detail: d }),
  };
}

/** A leaving day that has come (V463): before it, the person still works and signs in — never shown as "Left". */
function hasLeft(p: { left_on: string | null }, today: string): boolean {
  return p.left_on !== null && p.left_on <= today;
}

/**
 * The people a manager, team lead or department head may be chosen from: team members who can work here — never the
 * admin or test account (not team members, V444/V445) and never someone switched off or gone (the database refuses
 * them as a manager). The one holding the place now stays in the list, so the picker still shows them.
 */
function leadersOf(org: OrgAnswer, people: PeopleAnswer, today: string, keep?: string | null) {
  const can = new Set(
    people.filter((p) => !isAccount(p) && p.active && p.can_sign_in && !hasLeft(p, today)).map((p) => p.id),
  );
  return org.people.filter((p) => can.has(p.id) || p.id === keep);
}

function useNames(org: OrgAnswer) {
  const locale = useLocale() as 'en' | 'ar';
  return useMemo(() => {
    const person = new Map(org.people.map((p) => [p.id, p]));
    const team = new Map(org.teams.map((x) => [x.id, x]));
    const dept = new Map(org.departments.map((x) => [x.id, x]));
    const pick = (x: { name_en: string; name_ar: string | null } | undefined) =>
      x ? (locale === 'ar' && x.name_ar ? x.name_ar : x.name_en) : '';
    return {
      person: (id: string | null) => (id && person.get(id) ? nameOf(person.get(id)!, locale) : ''),
      avatar: (id: string) => (person.get(id) ? avatarOf(person.get(id)!, locale) : null),
      team: (id: string | null) => pick(id ? team.get(id) : undefined),
      dept: (id: string | null) => pick(id ? dept.get(id) : undefined),
      pick,
      role: (id: string | null | undefined) => pick(id ? org.roles.find((r) => r.id === id) : undefined),
      locale,
    };
  }, [org, locale]);
}

// ---- People --------------------------------------------------------------------------------------------------------

function PeopleTab({ me, org, people, today }: { me: Me; org: OrgAnswer; people: PeopleAnswer; today: string }) {
  const t = useTranslations();
  const names = useNames(org);
  const router = useRouter();
  const [q, setQ] = useState('');
  const [dept, setDept] = useState('all');
  const [adding, setAdding] = useState(false);
  const [showTest, setShowTest] = useState(false);
  const sw = useTestSwitch();
  // The search (people-search.ts, one rule for the table and the phone cards): every word typed must be somewhere in
  // the person's names, nicknames, job titles or e-mails — or in the name of their department or team, both
  // languages — in any order, whatever the capitals. The department picker narrows the same rows.
  const places = (p: PersonRow) => {
    const d = org.departments.find((x) => x.id === p.department_id);
    const tm = p.team_id ? org.teams.find((x) => x.id === p.team_id) : undefined;
    return [d?.name_en, d?.name_ar, tm?.name_en, tm?.name_ar];
  };
  const rows = searchPeople(
    people.filter((p) => dept === 'all' || p.department_id === dept),
    q,
    places,
  ).sort((a, b) => (a.full_name_en ?? '').localeCompare(b.full_name_en ?? ''));
  // V656: Sign in as test user is offered to admins on the TEST rows only; the server decides who may really use it.
  // Landing 30: on the phone list only (under Test users) — in the wide table the button was a column of its own that
  // pushed the table past its box (QA-592); there the door is on the person's record (PersonRecord, the actions row).
  const offered = (p: PersonRow) => offersSwitch(me, p);
  // Landing 34 (item 29): while this device is switched, every OTHER test row goes straight to that test user
  const offeredOver = (p: PersonRow) => offersSwitchOver(me, p);
  // the name and the job title in the language of the screen, the English one where there is no Arabic yet
  const arabic = names.locale === 'ar';
  const fullName = (p: PersonRow) => (arabic && p.full_name_ar) || p.full_name_en;
  const jobTitle = (p: PersonRow) => (arabic && p.job_title_ar) || p.job_title_en;
  // mounted only while open: each Add starts from an empty form (a cancelled one left its typing behind)
  const addDialog = adding ? (
    <AddPersonDialog
      open
      onOpenChange={setAdding}
      org={org}
      managers={leadersOf(org, people, today)}
      onDone={(id) => void (navStartedTo(`/people/${id}`) && router.push(`/people/${id}`))}
    />
  ) : null;
  // nobody yet: one line and the one action, not a table of headings
  if (people.length === 0)
    return (
      <section className="flex flex-col gap-4" data-people data-wide>
        <DataState
          kind="empty"
          message={t('settings.people.empty')}
          action={
            <Button variant="primary" icon={<Plus />} onClick={() => setAdding(true)} data-person-add>
              {t('settings.people.add')}
            </Button>
          }
        />
        {addDialog}
      </section>
    );
  // on a phone the TEST users are a list of their own, closed until asked for (13 Nov board) — but a search opens
  // it: a TEST user the search found is shown, not folded away under a count (Landing 34b)
  const testOpen = showTest || searchWords(q).length > 0;
  const everyday = rows.filter((p) => !p.is_test);
  const testUsers = rows.filter((p) => p.is_test);
  const card = (p: PersonRow) => {
    const avatar = names.avatar(p.id);
    const place = isAccount(p) ? '' : names.team(p.team_id) || names.dept(p.department_id);
    return (
      <li key={p.id} className="flex flex-col gap-2 px-4 py-2.5" data-person-card={p.id}>
        <div className="flex min-h-11 items-center justify-between gap-3">
          <Link href={`/people/${p.id}`} className="flex min-h-11 min-w-0 items-center gap-3" data-entity="person">
            {/* O2: decorative here too — the link already names the person (see the table row below). */}
            {avatar ? <Avatar person={avatar} size="md" decorative /> : null}
            <span className="flex min-w-0 flex-col gap-0.5 leading-tight">
              <span className="truncate font-medium text-strong">{fullName(p)}</span>
              <span className="truncate text-sm text-muted">
                <PersonRole row={p} roleName={names.role(p.role?.id)} />
                {place ? ` · ${place}` : ''}
              </span>
            </span>
          </Link>
          {/* no pill for the everyday case (allowed, with a role): only what needs saying is said */}
          {isEveryday(p, today) ? null : <PersonStatus row={p} today={today} />}
        </div>
        {offered(p) ? (
          <div>
            <Button
              onClick={() => void sw.start(p.id)}
              disabled={sw.busy}
              className="max-sm:min-h-11"
              data-test-switch-start={p.id}
            >
              {t('testSwitch.start')}
            </Button>
          </div>
        ) : offeredOver(p) ? (
          <div>
            <Button
              onClick={() => void sw.over(p.id)}
              disabled={sw.busy}
              className="max-sm:min-h-11"
              data-test-switch-over={p.id}
            >
              {t('testSwitch.overTo')}
            </Button>
          </div>
        ) : null}
      </li>
    );
  };
  return (
    <section className="flex flex-col gap-4" data-people data-wide>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <label className="relative flex items-center">
            <Search className="pointer-events-none absolute start-3 size-4 text-muted" aria-hidden="true" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label={t('common.search')}
              placeholder={t('settings.people.searchPlaceholder')}
              autoComplete="off"
              className="ps-9 sm:w-72"
              data-people-filter
            />
          </label>
          <Select
            aria-label={t('settings.people.department')}
            value={dept}
            onValueChange={setDept}
            options={[
              { value: 'all', label: t('common.all') },
              ...org.departments.filter((d) => d.active).map((d) => ({ value: d.id, label: names.pick(d) })),
            ]}
            className="sm:w-56"
            data-people-department
          />
        </div>
        {/* on a phone the one action comes first, the whole width of the screen (13 Nov board) */}
        <Button
          variant="primary"
          icon={<Plus />}
          onClick={() => setAdding(true)}
          className="max-sm:order-first max-sm:min-h-11 max-sm:w-full"
          data-person-add
        >
          {t('settings.people.add')}
        </Button>
      </div>
      <div className="hidden overflow-x-auto rounded-lg border border-border bg-raised shadow-1 sm:block">
        <table className="w-full table-auto text-sm">
          <thead className="text-xs text-muted">
            <tr>
              <th className="px-4 py-2.5 text-start font-medium [overflow-wrap:break-word]">
                {t('settings.people.name')}
              </th>
              <th className="px-4 py-2.5 text-start font-medium [overflow-wrap:break-word]">
                {t('settings.people.role')}
              </th>
              <th className="px-4 py-2.5 text-start font-medium [overflow-wrap:break-word]">
                {t('settings.people.department')}
              </th>
              <th className="px-4 py-2.5 text-start font-medium [overflow-wrap:break-word]">
                {t('settings.people.team')}
              </th>
              <th className="hidden px-4 py-2.5 text-start font-medium [overflow-wrap:break-word] min-[1600px]:table-cell">
                {t('settings.people.emails')}
              </th>
              <th className="px-4 py-2.5 text-start font-medium [overflow-wrap:break-word]">
                {t('settings.people.lastSignIn')}
              </th>
              <th className="px-4 py-2.5 text-start font-medium [overflow-wrap:break-word]">
                {t('settings.people.status')}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((p) => {
              const avatar = names.avatar(p.id);
              return (
                <tr key={p.id} className="hover:bg-surface" data-person-row={p.id}>
                  <td className="px-4 py-2.5 [overflow-wrap:break-word]">
                    <Link
                      href={`/people/${p.id}`}
                      className="flex items-center gap-2.5 hover:underline"
                      data-entity="person"
                    >
                      {/* O2: the avatar sits inside the link that already names the person, so it is decorative —
                          its alt would repeat the name and the link's accessible name would carry it twice (F105). */}
                      {avatar ? <Avatar person={avatar} size="sm" decorative /> : null}
                      <span className="flex flex-col leading-tight">
                        <span className="font-medium">{fullName(p)}</span>
                        {jobTitle(p) ? <span className="text-xs text-muted">{jobTitle(p)}</span> : null}
                      </span>
                    </Link>
                  </td>
                  <td className="px-4 py-2.5 [overflow-wrap:break-word]" data-person-role>
                    <PersonRole row={p} roleName={names.role(p.role?.id)} />
                  </td>
                  <td className="px-4 py-2.5 [overflow-wrap:break-word]">
                    {isAccount(p) ? '—' : names.dept(p.department_id) || '—'}
                  </td>
                  <td className="px-4 py-2.5 [overflow-wrap:break-word]">
                    {isAccount(p) ? '—' : names.team(p.team_id) || '—'}
                  </td>
                  {/* Emails from 1600 px, truncated with the full list in the title, so Status keeps its room at 1440
                      (QA-183a); the record and the phone cards carry every email */}
                  <td
                    className="hidden max-w-56 truncate px-4 py-2.5 font-data text-xs min-[1600px]:table-cell"
                    title={p.emails.map((e) => e.email).join(', ')}
                  >
                    {p.emails.map((e) => e.email).join(', ')}
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5 font-data text-xs text-muted" data-person-last-sign-in>
                    {p.last_sign_in_at
                      ? formatDate(new Date(p.last_sign_in_at), names.locale, { dateStyle: 'medium' })
                      : t('settings.people.never')}
                  </td>
                  <td className="px-4 py-2.5" data-person-status>
                    <PersonStatus row={p} today={today} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {everyday.length ? (
        <ul
          className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-raised shadow-1 sm:hidden"
          data-people-cards
        >
          {everyday.map(card)}
        </ul>
      ) : null}
      {testUsers.length ? (
        <div
          className="overflow-hidden rounded-lg border border-border bg-raised shadow-1 sm:hidden"
          data-people-test-users
        >
          <button
            type="button"
            aria-expanded={testOpen}
            onClick={() => setShowTest((o) => !o)}
            className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-start text-base font-medium text-strong focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus"
            data-people-test-users-toggle
          >
            <span
              aria-hidden="true"
              className="inline-grid size-8 shrink-0 place-items-center rounded-pill bg-accent-soft text-accent-ink"
            >
              <FlaskConical className="size-5" />
            </span>
            <span className="min-w-0 flex-1">{t('settings.people.testUsers')}</span>
            <span className="font-data text-sm font-normal text-muted">{testUsers.length}</span>
            <ChevronDown
              className={cn('size-4 shrink-0 text-muted transition-transform', testOpen && 'rotate-180')}
              aria-hidden="true"
            />
          </button>
          {testOpen ? <ul className="divide-y divide-border border-t border-border">{testUsers.map(card)}</ul> : null}
        </div>
      ) : null}
      {rows.length === 0 ? (
        <div data-people-no-match>
          <DataState kind="empty" message={t('settings.people.noMatch')} />
        </div>
      ) : null}
      {addDialog}
    </section>
  );
}

/** The admin account and the test account are not team members (V444, V445): named as accounts, no team. */
export function isAccount(p: { account?: string | null }): boolean {
  return p.account === 'admin_account' || p.account === 'test_account';
}

function PersonRole({ row, roleName }: { row: PersonRow; roleName: string }) {
  const t = useTranslations();
  if (row.account === 'admin_account') return <>{t('settings.people.adminAccount')}</>;
  if (row.account === 'test_account') return <>{t('settings.people.testAccount')}</>;
  if (!row.role) return <StatusChip tone="warning">{t('settings.people.noRole')}</StatusChip>;
  return <>{roleName}</>;
}

/** A status chip in the People table wraps between its words, never inside one (QA-592). */
const WRAPS = 'h-auto min-h-6 max-w-full whitespace-normal py-1 [overflow-wrap:break-word]';

/** Left (grey) · Switched off (grey) · No role (amber) · Allowed (green), in that order. A leaving day still to come is
 * not Left yet: the person works and signs in until then. */
function PersonStatus({ row, today }: { row: PersonRow; today: string }) {
  const t = useTranslations();
  if (hasLeft(row, today))
    return (
      <StatusChip className={WRAPS} tone="neutral">
        {t('settings.people.left')}
      </StatusChip>
    );
  if (!row.can_sign_in)
    return (
      <StatusChip className={WRAPS} tone="neutral">
        {t('settings.people.signInOff')}
      </StatusChip>
    );
  if (!row.role)
    return (
      <StatusChip className={WRAPS} tone="warning">
        {t('settings.people.noRole')}
      </StatusChip>
    );
  return (
    <StatusChip className={WRAPS} tone="success">
      {t('settings.people.signInOn')}
    </StatusChip>
  );
}

/** The everyday case — works here, may sign in, has a role: the phone list says nothing more about it (13 Nov board). */
export function isEveryday(row: Pick<PersonRow, 'left_on' | 'can_sign_in' | 'role'>, today: string): boolean {
  return !hasLeft(row, today) && row.can_sign_in && !!row.role;
}

function AddPersonDialog({
  open,
  onOpenChange,
  org,
  managers,
  onDone,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  org: OrgAnswer;
  /** Who may be chosen as the new person's manager (leadersOf). */
  managers: OrgAnswer['people'];
  onDone: (id: string) => void;
}) {
  const t = useTranslations();
  const names = useNames(org);
  const words = useWords('');
  const [f, setF] = useState({
    full_name_en: '',
    job_title_en: '',
    hr_number: '',
    // the first department the picker offers (a retired one is not offered, so it is never the silent default)
    department_id: org.departments.find((d) => d.active)?.id ?? '',
    team_id: '',
    manager_id: '',
    role_id: org.roles.find((r) => r.key === 'member')?.id ?? '',
    email: '',
    can_sign_in: true,
  });
  const [busy, setBusy] = useState(false);
  const teams = org.teams.filter((x) => x.active && x.department_id === f.department_id);
  // an email that is typed but not an email address is said in words, in place (F220, D36(e)): Save stays disabled
  // and the field alone never explains itself
  const emailBad = f.email !== '' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email);
  const ok =
    f.full_name_en.trim().length > 0 && !!f.department_id && (!f.email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email));
  const save = async () => {
    setBusy(true);
    const created = await run(
      { ...words, done: t('settings.people.added', { name: f.full_name_en.trim() }) },
      async () => {
        // the person, the allowed e-mail, the role and the sign-in switch are one request (ACC-093, V178): a refusal —
        // the e-mail already held, say — saves nothing, and is said in words with the holder's name
        const res = await fetch('/auth/admin/people', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            person: {
              full_name_en: f.full_name_en.trim(),
              job_title_en: f.job_title_en.trim() || null,
              hr_number: f.hr_number.trim() || null,
              department_id: f.department_id,
              team_id: f.team_id || null,
              manager_id: f.manager_id || null,
              role_id: f.role_id || null,
              can_sign_in: f.can_sign_in,
              email: f.email.trim().toLowerCase() || null,
            },
          }),
        });
        const body = (await res.json().catch(() => null)) as
          | { ok: true; id: string; request_id?: string | null }
          | { ok: false; error: { kind: DbErrorKind; key: string; detail?: string } }
          | null;
        if (!body) throw new DbError('Unavailable', 'common.unavailable', String(res.status));
        if (!body.ok) throw new DbError(body.error.kind, body.error.key, body.error.detail);
        return body;
      },
    );
    setBusy(false);
    if (created) {
      onOpenChange(false);
      onDone(created.id);
    }
  };
  const field = (k: keyof typeof f) => (v: string) => setF((s) => ({ ...s, [k]: v }));
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={t('settings.people.add')}
      closeLabel={t('common.close')}
      dirty={f.full_name_en !== '' || f.email !== ''}
      footer={
        <>
          <Button onClick={() => onOpenChange(false)}>{t('common.cancel')}</Button>
          <Button variant="primary" disabled={!ok} loading={busy} onClick={() => void save()} data-person-save>
            {t('common.save')}
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('profile.fullNameEn')} className="sm:col-span-2">
          {(p) => (
            <Input
              {...p}
              autoComplete="off"
              value={f.full_name_en}
              onChange={(e) => field('full_name_en')(e.target.value)}
              autoFocus
            />
          )}
        </Field>
        <Field label={t('settings.people.jobTitleEn')}>
          {(p) => (
            <Input
              {...p}
              autoComplete="off"
              value={f.job_title_en}
              onChange={(e) => field('job_title_en')(e.target.value)}
            />
          )}
        </Field>
        <Field label={t('settings.people.hrNumber')}>
          {(p) => (
            <Input
              {...p}
              mono
              autoComplete="off"
              dir="ltr"
              maxLength={30}
              value={f.hr_number}
              onChange={(e) => field('hr_number')(e.target.value)}
            />
          )}
        </Field>
        <Field label={t('settings.people.department')}>
          {(p) => (
            <Select
              {...p}
              value={f.department_id}
              onValueChange={(v) => setF((s) => ({ ...s, department_id: v, team_id: '' }))}
              options={org.departments.filter((d) => d.active).map((d) => ({ value: d.id, label: names.pick(d) }))}
            />
          )}
        </Field>
        <Field label={t('settings.people.team')}>
          {(p) => (
            <Select
              {...p}
              value={f.team_id}
              onValueChange={field('team_id')}
              placeholder={t('settings.people.noTeam')}
              options={teams.map((x) => ({ value: x.id, label: names.pick(x) }))}
            />
          )}
        </Field>
        <Field label={t('settings.people.manager')}>
          {(p) => (
            <Select
              {...p}
              value={f.manager_id}
              onValueChange={field('manager_id')}
              placeholder={t('settings.people.noManager')}
              options={managers.map((x) => ({ value: x.id, label: nameOf(x, names.locale) }))}
            />
          )}
        </Field>
        <Field label={t('settings.people.role')}>
          {(p) => (
            <Select
              {...p}
              value={f.role_id}
              onValueChange={field('role_id')}
              options={org.roles.filter((r) => r.active !== false).map((r) => ({ value: r.id, label: names.pick(r) }))}
            />
          )}
        </Field>
        <Field
          label={t('settings.people.email')}
          className="sm:col-span-2"
          error={emailBad ? t('settings.people.emailInvalid') : undefined}
        >
          {(p) => (
            <Input
              {...p}
              type="email"
              value={f.email}
              onChange={(e) => field('email')(e.target.value)}
              className="font-data"
              autoComplete="off"
            />
          )}
        </Field>
        <label className="flex items-center gap-2.5 text-sm sm:col-span-2">
          <Switch
            checked={f.can_sign_in}
            onCheckedChange={(v) => setF((s) => ({ ...s, can_sign_in: v }))}
            label={t('settings.people.allowSignIn')}
          />
          {t('settings.people.allowSignIn')}
        </label>
      </div>
    </Dialog>
  );
}

// ---- Teams and departments -----------------------------------------------------------------------------------------

function TeamsTab({ org, people, today }: { org: OrgAnswer; people: PeopleAnswer; today: string }) {
  const t = useTranslations();
  const phone = useMediaQuery('(max-width: 639px)');
  const names = useNames(org);
  const router = useRouter();
  const words = useWords(t('settings.teams.saved'));
  const [editing, setEditing] = useState<OrgTeam | 'new' | null>(null);
  const [retiring, setRetiring] = useState<OrgTeam | null>(null);
  const [moveTo, setMoveTo] = useState('');
  const [dept, setDept] = useState<OrgAnswer['departments'][number] | 'new' | null>(null);
  const members = (teamId: string) => org.people.filter((p) => p.team_id === teamId).length;
  const [f, setF] = useState({ code: '', name_en: '', name_ar: '', department_id: '', lead_person_id: '' });
  const [d, setD] = useState({ code: '', name_en: '', name_ar: '', head_person_id: '' });
  const changed = useChanged(editing, f);
  const deptChanged = useChanged(dept, d);
  const [busy, setBusy] = useState(false);
  const openTeam = (x: OrgTeam | 'new') => {
    setF(
      x === 'new'
        ? {
            code: '',
            name_en: '',
            name_ar: '',
            department_id: org.departments.find((d) => d.active)?.id ?? '',
            lead_person_id: '',
          }
        : {
            code: x.code,
            name_en: x.name_en,
            name_ar: x.name_ar ?? '',
            department_id: x.department_id,
            lead_person_id: x.lead_person_id ?? '',
          },
    );
    setEditing(x);
  };
  const saveTeam = async () => {
    if (!editing) return;
    setBusy(true);
    await run(
      words,
      () =>
        rpc('team_save', {
          p_id: (editing === 'new' ? null : editing.id) as unknown as string,
          p_department: f.department_id,
          p_code: f.code.trim(),
          p_name_en: f.name_en.trim(),
          p_name_ar: f.name_ar.trim(),
          p_lead: f.lead_person_id || undefined,
          p_version: editing === 'new' ? undefined : editing.version,
        }) as Promise<{ request_id?: string | null } | null>,
      () => {
        setEditing(null);
        router.refresh();
      },
    );
    setBusy(false);
  };
  const openDept = (x: OrgAnswer['departments'][number] | 'new') => {
    setD(
      x === 'new'
        ? { code: '', name_en: '', name_ar: '', head_person_id: '' }
        : { code: x.code, name_en: x.name_en, name_ar: x.name_ar ?? '', head_person_id: x.head_person_id ?? '' },
    );
    setDept(x);
  };
  const saveDept = async () => {
    if (!dept) return;
    setBusy(true);
    await run(
      { ...words, done: t('settings.departments.saved') },
      () =>
        rpc('department_save', {
          p_id: (dept === 'new' ? null : dept.id) as unknown as string,
          p_code: d.code.trim(),
          p_name_en: d.name_en.trim(),
          p_name_ar: d.name_ar.trim(),
          p_head: d.head_person_id || undefined,
          p_version: dept === 'new' ? undefined : dept.version,
        }) as Promise<{ request_id?: string | null } | null>,
      () => {
        setDept(null);
        router.refresh();
      },
    );
    setBusy(false);
  };
  const retire = async (reason: string) => {
    if (!retiring) return;
    const target = retiring;
    await run(
      { ...words, done: t('settings.teams.retired', { name: names.pick(target) }) },
      () =>
        rpc('team_retire', {
          p_id: target.id,
          p_move_to: (moveTo || null) as unknown as string,
          p_reason: reason,
        } as never) as Promise<{ request_id?: string | null } | null>,
      () => {
        setRetiring(null);
        router.refresh();
      },
    );
  };
  const teamForm = (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label={t('settings.teams.name')}>
        {(p) => (
          <Input
            {...p}
            autoComplete="off"
            value={f.name_en}
            onChange={(e) => setF({ ...f, name_en: e.target.value })}
            autoFocus
          />
        )}
      </Field>
      <Field
        label={t('settings.teams.nameAr')}
        error={f.name_en && !f.name_ar.trim() ? t('settings.list.arabicRequired') : undefined}
      >
        {(p) => (
          <Input
            {...p}
            dir="rtl"
            lang="ar"
            value={f.name_ar}
            onChange={(e) => setF({ ...f, name_ar: e.target.value })}
          />
        )}
      </Field>
      <Field label={t('settings.teams.code')}>
        {(p) => (
          <Input
            {...p}
            autoComplete="off"
            value={f.code}
            onChange={(e) => setF({ ...f, code: e.target.value })}
            className="font-data"
          />
        )}
      </Field>
      <Field label={t('settings.teams.department')}>
        {(p) => (
          <Select
            {...p}
            value={f.department_id}
            onValueChange={(v) => setF({ ...f, department_id: v })}
            options={org.departments.filter((x) => x.active).map((x) => ({ value: x.id, label: names.pick(x) }))}
          />
        )}
      </Field>
      <Field label={t('settings.teams.lead')} className="sm:col-span-2">
        {(p) => (
          <Select
            {...p}
            value={f.lead_person_id}
            onValueChange={(v) => setF({ ...f, lead_person_id: v })}
            placeholder={t('settings.teams.noLead')}
            options={leadersOf(org, people, today, f.lead_person_id).map((x) => ({
              value: x.id,
              label: nameOf(x, names.locale),
            }))}
          />
        )}
      </Field>
    </div>
  );
  return (
    <div className="flex flex-col gap-8" data-teams data-wide>
      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <h3 className="font-display text-lg font-semibold text-strong">{t('settings.tabs.teams')}</h3>
          <Button size="sm" variant="primary" onClick={() => openTeam('new')} data-team-add>
            {t('settings.teams.add')}
          </Button>
        </div>
        {phone ? (
          <ul className="flex flex-col gap-2" data-teams-cards>
            {[...org.teams]
              .sort((a, b) => Number(!a.active) - Number(!b.active) || a.name_en.localeCompare(b.name_en))
              .map((x) => (
                <li
                  key={x.id}
                  className="rounded-lg border border-border bg-raised p-4 shadow-1"
                  data-team-row={x.code}
                >
                  <div className="flex items-start justify-between gap-3">
                    <span className="flex min-w-0 flex-wrap items-center gap-2 font-medium [overflow-wrap:anywhere]">
                      {names.pick(x)}
                      {!x.active ? <StatusChip tone="neutral">{t('settings.teams.retiredChip')}</StatusChip> : null}
                    </span>
                    <span className="shrink-0 font-data text-xs text-muted">{x.code}</span>
                  </div>
                  <dl className="mt-1.5 flex flex-col gap-0.5 text-sm [overflow-wrap:anywhere]">
                    <div className="flex gap-2">
                      <dt className="text-muted">{t('settings.teams.department')}</dt>
                      <dd>{names.dept(x.department_id)}</dd>
                    </div>
                    <div className="flex gap-2">
                      <dt className="text-muted">{t('settings.teams.lead')}</dt>
                      <dd>{names.person(x.lead_person_id) || t('settings.teams.noLead')}</dd>
                    </div>
                    <div className="flex gap-2">
                      <dt className="text-muted">{t('settings.teams.members')}</dt>
                      <dd className="font-data">{members(x.id)}</dd>
                    </div>
                  </dl>
                  {x.active ? (
                    <div className="mt-2 flex flex-wrap gap-1">
                      <Button size="xs" variant="ghost" className="min-h-11" onClick={() => openTeam(x)}>
                        {t('common.edit')}
                      </Button>
                      <Button
                        size="xs"
                        variant="ghost"
                        className="min-h-11"
                        onClick={() => {
                          setMoveTo('');
                          setRetiring(x);
                        }}
                        data-team-retire
                      >
                        {t('settings.teams.retire')}
                      </Button>
                    </div>
                  ) : null}
                </li>
              ))}
          </ul>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border bg-raised shadow-1">
            <table className="w-full table-auto text-sm">
              <thead className="text-xs text-muted">
                <tr>
                  <th className="px-4 py-2.5 text-start font-medium [overflow-wrap:break-word]">
                    {t('settings.teams.name')}
                  </th>
                  <th className="px-4 py-2.5 text-start font-medium [overflow-wrap:break-word]">
                    {t('settings.teams.code')}
                  </th>
                  <th className="px-4 py-2.5 text-start font-medium [overflow-wrap:break-word]">
                    {t('settings.teams.department')}
                  </th>
                  <th className="px-4 py-2.5 text-start font-medium [overflow-wrap:break-word]">
                    {t('settings.teams.lead')}
                  </th>
                  <th className="px-4 py-2.5 text-end font-medium [overflow-wrap:break-word]">
                    {t('settings.teams.members')}
                  </th>
                  <th className="px-4 py-2.5" />
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {[...org.teams]
                  .sort((a, b) => Number(!a.active) - Number(!b.active) || a.name_en.localeCompare(b.name_en))
                  .map((x) => (
                    <tr key={x.id} data-team-row={x.code}>
                      <td className="px-4 py-2.5 [overflow-wrap:break-word]">
                        <span className="flex items-center gap-2 font-medium">
                          {names.pick(x)}
                          {!x.active ? <StatusChip tone="neutral">{t('settings.teams.retiredChip')}</StatusChip> : null}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 font-data text-muted [overflow-wrap:break-word]">{x.code}</td>
                      <td className="px-4 py-2.5 [overflow-wrap:break-word]">{names.dept(x.department_id)}</td>
                      <td className="px-4 py-2.5 [overflow-wrap:break-word]">
                        {names.person(x.lead_person_id) || t('settings.teams.noLead')}
                      </td>
                      <td className="px-4 py-2.5 text-end font-data">{members(x.id)}</td>
                      <td className="px-4 py-2.5 text-end">
                        {x.active ? (
                          <span className="inline-flex flex-wrap justify-end gap-1">
                            <Button size="xs" variant="ghost" onClick={() => openTeam(x)}>
                              {t('common.edit')}
                            </Button>
                            <Button
                              size="xs"
                              variant="ghost"
                              onClick={() => {
                                setMoveTo('');
                                setRetiring(x);
                              }}
                              data-team-retire
                            >
                              {t('settings.teams.retire')}
                            </Button>
                          </span>
                        ) : null}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <h3 className="font-display text-lg font-semibold text-strong">{t('settings.people.department')}</h3>
          <Button size="sm" onClick={() => openDept('new')}>
            {t('settings.departments.add')}
          </Button>
        </div>
        {phone ? (
          <ul className="flex flex-col gap-2" data-departments-cards>
            {org.departments.map((x) => (
              <li
                key={x.id}
                className="rounded-lg border border-border bg-raised p-4 shadow-1"
                data-department-row={x.code}
              >
                <div className="flex items-start justify-between gap-3">
                  <span className="min-w-0 font-medium [overflow-wrap:anywhere]">{names.pick(x)}</span>
                  <span className="shrink-0 font-data text-xs text-muted">{x.code}</span>
                </div>
                <dl className="mt-1.5 flex flex-col gap-0.5 text-sm [overflow-wrap:anywhere]">
                  <div className="flex gap-2">
                    <dt className="text-muted">{t('settings.departments.head')}</dt>
                    <dd>{names.person(x.head_person_id) || t('settings.departments.noHead')}</dd>
                  </div>
                  <div className="flex gap-2">
                    <dt className="text-muted">{t('settings.departments.people')}</dt>
                    <dd className="font-data">{org.people.filter((p) => p.department_id === x.id).length}</dd>
                  </div>
                </dl>
                <div className="mt-2 flex flex-wrap gap-1">
                  <Button size="xs" variant="ghost" className="min-h-11" onClick={() => openDept(x)}>
                    {t('common.edit')}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border bg-raised shadow-1">
            <table className="w-full table-auto text-sm">
              <thead className="text-xs text-muted">
                <tr>
                  <th className="px-4 py-2.5 text-start font-medium [overflow-wrap:break-word]">
                    {t('settings.teams.name')}
                  </th>
                  <th className="px-4 py-2.5 text-start font-medium [overflow-wrap:break-word]">
                    {t('settings.teams.code')}
                  </th>
                  <th className="px-4 py-2.5 text-start font-medium [overflow-wrap:break-word]">
                    {t('settings.departments.head')}
                  </th>
                  <th className="px-4 py-2.5 text-end font-medium [overflow-wrap:break-word]">
                    {t('settings.departments.people')}
                  </th>
                  <th className="px-4 py-2.5" />
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {org.departments.map((x) => (
                  <tr key={x.id}>
                    <td className="px-4 py-2.5 font-medium [overflow-wrap:break-word]">{names.pick(x)}</td>
                    <td className="px-4 py-2.5 font-data text-muted [overflow-wrap:break-word]">{x.code}</td>
                    <td className="px-4 py-2.5 [overflow-wrap:break-word]">
                      {names.person(x.head_person_id) || t('settings.departments.noHead')}
                    </td>
                    <td className="px-4 py-2.5 text-end font-data">
                      {org.people.filter((p) => p.department_id === x.id).length}
                    </td>
                    <td className="px-4 py-2.5 text-end">
                      <Button size="xs" variant="ghost" onClick={() => openDept(x)}>
                        {t('common.edit')}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <Dialog
        open={editing !== null}
        onOpenChange={(o) => !o && setEditing(null)}
        closeLabel={t('common.close')}
        title={
          editing === 'new' || editing === null
            ? t('settings.teams.add')
            : t('settings.teams.edit', { name: names.pick(editing) })
        }
        dirty={changed}
        footer={
          <>
            <Button onClick={() => setEditing(null)}>{t('common.cancel')}</Button>
            <Button
              variant="primary"
              disabled={!f.name_en.trim() || !f.name_ar.trim() || !f.code.trim() || !f.department_id}
              loading={busy}
              onClick={() => void saveTeam()}
              data-team-save
            >
              {t('common.save')}
            </Button>
          </>
        }
      >
        {teamForm}
      </Dialog>
      <Dialog
        open={dept !== null}
        onOpenChange={(o) => !o && setDept(null)}
        closeLabel={t('common.close')}
        title={
          dept === 'new' || dept === null
            ? t('settings.departments.add')
            : t('settings.departments.edit', { name: names.pick(dept) })
        }
        dirty={deptChanged}
        footer={
          <>
            <Button onClick={() => setDept(null)}>{t('common.cancel')}</Button>
            <Button
              variant="primary"
              disabled={!d.name_en.trim() || !d.name_ar.trim() || !d.code.trim()}
              loading={busy}
              onClick={() => void saveDept()}
            >
              {t('common.save')}
            </Button>
          </>
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('settings.teams.name')}>
            {(p) => (
              <Input
                {...p}
                autoComplete="off"
                value={d.name_en}
                onChange={(e) => setD({ ...d, name_en: e.target.value })}
                autoFocus
              />
            )}
          </Field>
          <Field
            label={t('settings.teams.nameAr')}
            error={d.name_en && !d.name_ar.trim() ? t('settings.list.arabicRequired') : undefined}
          >
            {(p) => (
              <Input
                {...p}
                dir="rtl"
                lang="ar"
                value={d.name_ar}
                onChange={(e) => setD({ ...d, name_ar: e.target.value })}
              />
            )}
          </Field>
          <Field label={t('settings.teams.code')}>
            {(p) => (
              <Input
                {...p}
                value={d.code}
                onChange={(e) => setD({ ...d, code: e.target.value })}
                className="font-data"
              />
            )}
          </Field>
          <Field label={t('settings.departments.head')}>
            {(p) => (
              <Select
                {...p}
                value={d.head_person_id}
                onValueChange={(v) => setD({ ...d, head_person_id: v })}
                placeholder={t('settings.departments.noHead')}
                options={leadersOf(org, people, today, d.head_person_id).map((x) => ({
                  value: x.id,
                  label: nameOf(x, names.locale),
                }))}
              />
            )}
          </Field>
        </div>
      </Dialog>
      <ReasonDialog
        open={retiring !== null}
        onOpenChange={(o) => !o && setRetiring(null)}
        title={retiring ? t('settings.teams.retireTitle', { name: names.pick(retiring) }) : ''}
        body={
          retiring
            ? t('settings.teams.retireBody', { count: members(retiring.id), name: names.pick(retiring) })
            : undefined
        }
        onSave={retire}
        destructive
        words={{
          reason: t('common.reason'),
          save: t('settings.teams.retire'),
          cancel: t('common.cancel'),
          reasonRequired: t('settings.form.reasonRequired'),
        }}
      >
        {retiring ? (
          <Field label={t('settings.teams.moveTo')}>
            {(p) => (
              <Select
                {...p}
                value={moveTo}
                onValueChange={setMoveTo}
                placeholder={t('settings.teams.noTeam')}
                options={org.teams
                  .filter((x) => x.active && x.id !== retiring.id && x.department_id === retiring.department_id)
                  .map((x) => ({ value: x.id, label: names.pick(x) }))}
              />
            )}
          </Field>
        ) : null}
      </ReasonDialog>
    </div>
  );
}

// ---- Roles ---------------------------------------------------------------------------------------------------------

function RolesTab({ org, people }: { org: OrgAnswer; people: PeopleAnswer }) {
  const t = useTranslations();
  const names = useNames(org);
  const arabic = names.locale === 'ar';
  const router = useRouter();
  const words = useWords(t('settings.roles.saved'));
  const [editing, setEditing] = useState<OrgRole | 'new' | null>(null);
  const [f, setF] = useState({ key: '', name_en: '', name_ar: '', sort: '' });
  const changed = useChanged(editing, f);
  const [busy, setBusy] = useState(false);
  const open = (r: OrgRole | 'new') => {
    setF(
      r === 'new'
        ? { key: '', name_en: '', name_ar: '', sort: String((org.roles.at(-1)?.sort ?? 50) + 10) }
        : { key: r.key, name_en: r.name_en, name_ar: r.name_ar ?? '', sort: String(r.sort) },
    );
    setEditing(r);
  };
  const save = async () => {
    if (!editing) return;
    setBusy(true);
    await run(
      words,
      () =>
        rpc('role_save', {
          p_id: (editing === 'new' ? null : editing.id) as unknown as string,
          p_key: f.key.trim(),
          p_name_en: f.name_en.trim(),
          p_name_ar: f.name_ar.trim() || undefined,
          p_sort: f.sort === '' ? undefined : Number(f.sort),
          p_version: editing === 'new' ? undefined : editing.version,
        }) as Promise<{ request_id?: string | null } | null>,
      () => {
        setEditing(null);
        router.refresh();
      },
    );
    setBusy(false);
  };
  return (
    <section className="flex flex-col gap-3" data-roles>
      <div className="flex items-center justify-end">
        <Button size="sm" onClick={() => open('new')}>
          {t('common.add')}
        </Button>
      </div>
      <ScrollCue className="rounded-lg border border-border bg-raised shadow-1">
        <table className="w-full text-sm whitespace-nowrap">
          <thead className="text-xs text-muted">
            <tr>
              {/* in Arabic: the one Arabic name, and no Key column — the key is technical (oversight, 26 Oct) */}
              {arabic ? null : <th className="px-4 py-2.5 text-start font-medium">{t('settings.roles.name')}</th>}
              <th className="px-4 py-2.5 text-start font-medium">
                {arabic ? t('settings.roles.role') : t('settings.roles.nameAr')}
              </th>
              {arabic ? null : <th className="px-4 py-2.5 text-start font-medium">{t('settings.roles.key')}</th>}
              <th className="px-4 py-2.5 text-end font-medium">{t('settings.roles.people')}</th>
              <th className="px-4 py-2.5" />
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {org.roles
              .filter((r) => r.active !== false)
              .sort((a, b) => a.sort - b.sort)
              .map((r) => (
                <tr key={r.id} data-role-row={r.key}>
                  {arabic ? null : (
                    <td className="px-4 py-2.5">
                      <span className="flex items-center gap-2 font-medium">
                        {r.name_en}
                        {r.is_admin ? <StatusChip tone="info">{t('settings.roles.admin')}</StatusChip> : null}
                      </span>
                    </td>
                  )}
                  <td className="px-4 py-2.5" dir="rtl">
                    {arabic ? (
                      <span className="flex items-center gap-2 font-medium">
                        {r.name_ar || r.name_en}
                        {r.is_admin ? <StatusChip tone="info">{t('settings.roles.admin')}</StatusChip> : null}
                      </span>
                    ) : (
                      r.name_ar
                    )}
                  </td>
                  {arabic ? null : <td className="px-4 py-2.5 font-data text-muted">{r.key}</td>}
                  <td className="px-4 py-2.5 text-end font-data">
                    {people.filter((p) => p.role?.id === r.id && p.active).length}
                  </td>
                  <td className="px-4 py-2.5 text-end">
                    <Button
                      size="xs"
                      variant="ghost"
                      onClick={() => open(r)}
                      aria-label={t('settings.roles.edit', { name: names.pick(r) })}
                    >
                      {t('common.edit')}
                    </Button>
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </ScrollCue>
      <Dialog
        open={editing !== null}
        onOpenChange={(o) => !o && setEditing(null)}
        closeLabel={t('common.close')}
        title={
          editing === 'new' || editing === null
            ? t('common.add')
            : t('settings.roles.edit', { name: names.pick(editing) })
        }
        dirty={changed}
        footer={
          <>
            <Button onClick={() => setEditing(null)}>{t('common.cancel')}</Button>
            <Button
              variant="primary"
              disabled={!f.name_en.trim() || !f.name_ar.trim() || !f.key.trim()}
              loading={busy}
              onClick={() => void save()}
              data-role-save
            >
              {t('common.save')}
            </Button>
          </>
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('settings.roles.name')}>
            {(p) => (
              <Input
                {...p}
                autoComplete="off"
                value={f.name_en}
                onChange={(e) => setF({ ...f, name_en: e.target.value })}
                autoFocus
              />
            )}
          </Field>
          <Field
            label={t('settings.roles.nameAr')}
            error={f.name_en && !f.name_ar.trim() ? t('settings.list.arabicRequired') : undefined}
          >
            {(p) => (
              <Input
                {...p}
                dir="rtl"
                lang="ar"
                value={f.name_ar}
                onChange={(e) => setF({ ...f, name_ar: e.target.value })}
              />
            )}
          </Field>
          <Field label={t('settings.roles.key')}>
            {(p) => (
              <Input
                {...p}
                value={f.key}
                disabled={editing !== 'new'}
                onChange={(e) => setF({ ...f, key: e.target.value })}
                className="font-data"
              />
            )}
          </Field>
          <Field label={t('settings.list.sort')}>
            {(p) => (
              <Input
                {...p}
                type="number"
                value={f.sort}
                onChange={(e) => setF({ ...f, sort: e.target.value })}
                className="font-data"
              />
            )}
          </Field>
        </div>
      </Dialog>
    </section>
  );
}

// ---- Access matrix -------------------------------------------------------------------------------------------------

function AccessTab({ matrix }: { matrix: MatrixAnswer }) {
  const t = useTranslations();
  const locale = useLocale() as 'en' | 'ar';
  const router = useRouter();
  const words = useWords(t('settings.access.changed'));
  const labels = useMemo(() => pageLabels(), []);
  const caps = useMemo(() => capLabels(), []);
  const roles = [...matrix.roles].sort((a, b) => a.sort - b.sort);
  const pages = [...matrix.pages]
    .filter((p) => p.nav_group === 'main' || p.nav_group === 'settings' || p.key === 'settings.profile')
    .sort((a, b) =>
      a.nav_group === b.nav_group ? (a.nav_order ?? 0) - (b.nav_order ?? 0) : a.nav_group === 'main' ? -1 : 1,
    );
  const levelOf = (roleId: string, page: string) =>
    matrix.role_levels.find((x) => x.role_id === roleId && x.page === page)?.level ?? 'none';
  const capOf = (roleId: string, cap: string) =>
    matrix.role_capabilities.find((x) => x.role_id === roleId && x.capability === cap)?.granted ?? false;
  const [pending, setPending] = useState<
    | { kind: 'level'; role: OrgRole; page: string; level: Level }
    | { kind: 'cap'; role: OrgRole; cap: string; granted: boolean }
    | null
  >(null);
  const roleName = (r: OrgRole) => (locale === 'ar' && r.name_ar ? r.name_ar : r.name_en);
  const apply = async (reason: string) => {
    if (!pending) return;
    const p = pending;
    await run(
      words,
      () =>
        (p.kind === 'level'
          ? rpc('access_set_role_level', { p_role: p.role.id, p_page: p.page, p_level: p.level, p_reason: reason })
          : rpc('access_set_role_capability', {
              p_role: p.role.id,
              p_capability: p.cap,
              p_granted: p.granted,
              p_reason: reason,
            })) as Promise<{
          request_id?: string | null;
        } | null>,
      () => {
        setPending(null);
        router.refresh();
      },
    );
  };
  const pageWord = (key: string) => (labels[key] && t.has(labels[key]!) ? t(labels[key]!) : key);
  const capWord = (key: string) => (caps[key] && t.has(caps[key]!) ? t(caps[key]!) : key);
  return (
    <>
      {/* what each level means, before the matrix that sets them (boards settings-access-*) */}
      <p className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted" data-access-legend>
        {(['full', 'own', 'view', 'none'] as const).map((l) => (
          <span key={l}>
            <b className="font-semibold text-strong">{t(`levels.${l}`)}</b> {t(`settings.access.legend.${l}`)}
          </span>
        ))}
      </p>
      <ScrollCue className="rounded-lg border border-border bg-raised shadow-1" data-access-matrix data-wide>
        <table className="w-full text-sm">
          <thead className="text-xs text-muted">
            <tr>
              <th className="sticky start-0 z-10 bg-raised px-4 py-2.5 text-start font-medium">
                {t('settings.access.page')}
              </th>
              {roles.map((r) => (
                <th key={r.id} className="px-3 py-2.5 text-start font-medium">
                  {roleName(r)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {pages.map((p) => (
              <RowGroup key={p.key}>
                <tr data-access-page={p.key}>
                  <th scope="row" className="sticky start-0 z-10 bg-raised px-4 py-2 text-start font-medium">
                    {pageWord(p.key)}
                  </th>
                  {roles.map((r) => {
                    const top = p.levels[p.levels.length - 1] ?? 'full';
                    const value = r.is_admin ? top : levelOf(r.id, p.key);
                    return (
                      <td key={r.id} className="px-3 py-1.5" data-access-role={r.key}>
                        <Select
                          value={value}
                          disabled={r.is_admin}
                          onValueChange={(v) => setPending({ kind: 'level', role: r, page: p.key, level: v as Level })}
                          options={LEVELS.filter((l) => p.levels.includes(l)).map((l) => ({
                            value: l,
                            label: t(`levels.${l}`),
                          }))}
                          className="h-8 min-w-24 text-sm"
                        />
                      </td>
                    );
                  })}
                </tr>
                {matrix.capabilities
                  .filter((c) => c.page === p.key)
                  .map((c) => (
                    <tr key={c.key} className="bg-surface/60" data-access-capability={c.key}>
                      <th
                        scope="row"
                        className="sticky start-0 z-10 bg-raised px-4 py-1.5 ps-8 text-start text-xs font-normal text-muted"
                      >
                        {capWord(c.key)}
                      </th>
                      {roles.map((r) => (
                        <td key={r.id} className="px-3 py-1.5">
                          <Checkbox
                            checked={r.is_admin ? true : capOf(r.id, c.key)}
                            disabled={r.is_admin}
                            onCheckedChange={(v) => setPending({ kind: 'cap', role: r, cap: c.key, granted: v })}
                            label={`${roleName(r)} · ${capWord(c.key)}`}
                          />
                        </td>
                      ))}
                    </tr>
                  ))}
              </RowGroup>
            ))}
          </tbody>
        </table>
        <ReasonDialog
          open={pending !== null}
          onOpenChange={(o) => !o && setPending(null)}
          title={
            pending
              ? t('settings.access.changeTitle', {
                  what:
                    pending.kind === 'level'
                      ? `${pageWord(pending.page)} · ${t(`levels.${pending.level}`)}`
                      : `${capWord(pending.cap)} · ${pending.granted ? t('common.yes') : t('common.no')}`,
                  who: roleName(pending.role),
                })
              : ''
          }
          body={t('settings.access.reasonBody')}
          onSave={apply}
          words={{
            reason: t('common.reason'),
            save: t('common.save'),
            cancel: t('common.cancel'),
            reasonRequired: t('settings.form.reasonRequired'),
          }}
        />
      </ScrollCue>
    </>
  );
}

function RowGroup({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
