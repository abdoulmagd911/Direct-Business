'use client';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import type { Me } from '@/core/auth/me';
import { homeOf, pageOff } from '@/core/registry/switches';
import { command, run, type ConflictField } from '@/core/commands/run';
import { adminPost } from '@/core/commands/admin-post';
import { rpc } from '@/core/db/rpc';
import { DbError, type DbErrorKind } from '@/core/db/errors';
import { deviceLabel } from '@/core/auth/device-label';
import { formatDate } from '@/core/i18n/format';
import { modules } from '@/core/registry';
import { offersSwitch, offersSwitchOver } from '@/core/test-switch/offer';
import { navStartedTo } from '@/ui/shell/nav-pending';
import { useTestSwitch } from '@/core/test-switch/use-test-switch';
import { Avatar } from '@/ui/Avatar';
import { Button } from '@/ui/Button';
import { StatusChip } from '@/ui/Chip';
import { DataState } from '@/ui/DataState';
import { DatePicker } from '@/ui/DatePicker';
import { Dialog } from '@/ui/Dialog';
import { Field } from '@/ui/Field';
import { useWatch, WatchButton, WatchMenuItem } from '@/ui/FollowButton';
import { Input } from '@/ui/Input';
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '@/ui/Menu';
import { PersonChip } from '@/ui/PersonChip';
import { ReasonDialog } from '@/ui/ReasonDialog';
import { ActivityTimeline } from '@/ui/record/ActivityTimeline';
import type { HistoryRow } from '@/ui/record/history';
import type { KeyFigure } from '@/ui/record/KeyFigures';
import { RailField, RailSection } from '@/ui/record/Rail';
import { RecordPage } from '@/ui/record/RecordPage';
import { Select } from '@/ui/Select';
import { useChanged } from '@/ui/use-changed';
import {
  LEVELS,
  avatarOf,
  nameOf,
  type Level,
  type OrgAnswer,
  type OrgPerson,
  type PersonAccess,
  type PersonRow,
} from '../types';
import type { Device } from './MyProfile';
import { isAccount } from './OrgAccess';
import { handoverPeople, openWorkCount, type OpenWork } from '../open-work';
import { describeWith, summarizeWith } from '../types';
import { EXTRA_CHOICES, EXTRA_ROWS, extraChoiceOf, type ExtraChoice, type ExtraRow } from '../extra-access';
import { assignablePeople } from '../pickers';

export type PersonRecordData = {
  me: Me;
  tab: string;
  org: OrgAnswer;
  person: OrgPerson;
  /** The admin's fuller row (api.people), when the viewer may see it. */
  row: PersonRow | null;
  access: PersonAccess | null;
  history: HistoryRow[] | null;
  devices: Device[] | null;
  /** The person's own devices (api.devices) when the record is their own and the admin read is not theirs. */
  ownDevices?: Device[] | null;
  signIns: { id: string; at: string; email: string; result: string; user_agent: string | null }[] | null;
  /** The reads that failed for a reason other than access (`people`, `access`, `history`, `devices`, `signIns`). */
  failed: string[];
  /** Riyadh's date on the server (YYYY-MM-DD): whether a leaving day has come. */
  today?: string;
  /** People who cannot take work over (switched off, or left): never offered in the hand-over picker. */
  unavailable?: string[];
};

const TABS = ['overview', 'activity', 'related', 'appraisal'] as const;
const APPRAISAL_BUILT = modules.some((m) => (m.pages ?? []).some((p) => p.key === 'appraisal' && p.built));

/**
 * A person's record page (V95 template; V96: the appraisal tab is for the person, their manager and admins; V97: only
 * admins change people and access). Header: avatar, name, job title · team, chips for role and sign-in; key figures;
 * the main actions. Tabs Overview · Activity · Related · Appraisal. The rail holds every property, empty ones behind
 * "+ Add"; access overrides live there too, each change with its reason.
 */
export function PersonRecord({ data }: { data: PersonRecordData }) {
  const t = useTranslations();
  const locale = useLocale() as 'en' | 'ar';
  const router = useRouter();
  const { me, org, person, row, access, history, devices, ownDevices, signIns, failed } = data;
  const today = data.today ?? new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Riyadh' });
  // left = the leaving day has come (V463); a day still to come is not "Left" yet — they work until then
  const hasLeft = !!row?.left_on && row.left_on <= today;
  // the admin and test accounts are never team members (V444, V445): no team, manager, department or appraisal (QA-203)
  const account = isAccount(data.person);
  // the Appraisal tab waits for the Appraisal page (V633: a screen not built is offered nowhere) — until then it could
  // only ever say "Nothing here yet"
  const tabs = TABS.filter((k) => !(k === 'appraisal' && (account || !APPRAISAL_BUILT)));
  const tab = (tabs as readonly string[]).includes(data.tab) ? data.tab : 'overview';
  const admin = me.person.role?.is_admin === true;
  const self = me.person.id === person.id;
  const people = Object.fromEntries(org.people.map((p) => [p.id, avatarOf(p, locale)]));
  const byId = (id: string | null) => (id ? org.people.find((p) => p.id === id) : undefined);
  const team = org.teams.find((x) => x.id === person.team_id);
  const dept = org.departments.find((x) => x.id === person.department_id);
  const manager = byId(person.manager_id);
  const pick = (x: { name_en: string; name_ar: string | null } | undefined) =>
    x ? (locale === 'ar' && x.name_ar ? x.name_ar : x.name_en) : '';
  // the name and the job title in the language of the screen, the English one where there is no Arabic yet
  const shownName = (locale === 'ar' && person.full_name_ar) || person.full_name_en;
  const shownTitle = (locale === 'ar' && person.job_title_ar) || person.job_title_en;
  const roleName = pick(org.roles.find((r) => r.id === (row?.role?.id ?? (self ? me.person.role?.id : undefined))));
  const reports = org.people.filter((p) => p.manager_id === person.id);
  const teammates = org.people.filter((p) => p.team_id && p.team_id === person.team_id && p.id !== person.id);
  const words = (done: string) => ({
    done,
    undo: t('common.undo'),
    undone: t('activity.undone'),
    has: (k: string) => t.has(k),
    failed: (k: string, d: string) => t(k, { detail: d }),
  });
  const refresh = () => router.refresh();
  /** A read that failed (not a refusal) is said in words with Try again — never drawn as empty or as no access. */
  const failedRead = (name: string, what: string) =>
    failed.includes(name) ? (
      <DataState
        kind="failed"
        what={what}
        message={t('state.failed', { what })}
        onRetry={refresh}
        retryLabel={t('common.tryAgain')}
      />
    ) : null;

  const [editing, setEditing] = useState(false);
  // the access list starts closed for everyone (F217): open, it runs far past the short Overview main column and
  // leaves the left two-thirds empty dark space; the summary line stays, and one tap shows the whole list (V217)
  const [allAccess, setAllAccess] = useState(false);
  const [switching, setSwitching] = useState(false);
  /** Mark as left (V452): the leaving day, and the same hand-over as a switch-off — one request, one Undo. */
  const [leaving, setLeaving] = useState(false);
  const [leftOn, setLeftOn] = useState('');
  /** The switch-off handover (D39): who takes the person's open work, and what they hold — the count loads when
      the dialog opens, and the picker is required while anything is open. */
  const [handover, setHandover] = useState('');
  const [openWork, setOpenWork] = useState<OpenWork | null>(null);
  const switchingOff = switching && (row?.can_sign_in ?? false);
  const openCount = openWorkCount(openWork);
  const loadOpenWork = () => {
    setOpenWork(null);
    rpc('person_open_work', { p_id: person.id })
      .then((w) => setOpenWork(w as unknown as OpenWork))
      .catch(() => undefined);
  };
  /** Open the switch dialog (D39): the count of what the person holds loads with it, and the handover picker is
      required while anything is open. The server still refuses a switch-off that holds work unnamed. */
  const openSwitch = () => {
    setSwitching(true);
    setOpenWork(null);
    if (row?.can_sign_in) loadOpenWork();
  };
  const openLeave = () => {
    setLeftOn(today);
    setHandover('');
    setLeaving(true);
    loadOpenWork();
  };
  /**
   * After a switch or a leaving day: the person's sign-ins in Supabase Auth are banned or unbanned to match the
   * database (/auth/admin/sync). That answer is checked, once more on a failure — a sync that did not land is never
   * silent: a person switched on but still banned could not sign in while their record said Allowed. It is said on the
   * record, with Try again.
   */
  const [syncFailed, setSyncFailed] = useState(false);
  const syncSignIn = async (): Promise<boolean> => {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch('/auth/admin/sync', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ person_id: person.id }),
        });
        const body = (await res.json().catch(() => null)) as { ok?: boolean } | null;
        if (res.ok && body?.ok) {
          setSyncFailed(false);
          return true;
        }
      } catch {
        // the network: tried once more below
      }
    }
    setSyncFailed(true);
    return false;
  };
  const [signingOut, setSigningOut] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [temporary, setTemporary] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [addingEmail, setAddingEmail] = useState(false);
  const [removingEmail, setRemovingEmail] = useState<{ id: string; email: string } | null>(null);
  const removeEmail = async (reason: string) => {
    if (!removingEmail) return;
    await run(
      words(t('settings.people.emailRemoved', { email: removingEmail.email })),
      // through the admin route, which also bans the removed email's sign-in (V144, QA-209)
      async () => {
        const res = await fetch('/auth/admin/emails/remove', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ id: removingEmail.id, reason }),
        });
        const body = (await res.json()) as {
          ok: boolean;
          request_id?: string | null;
          error?: { kind: DbErrorKind; key: string; detail?: string };
        };
        if (!body.ok)
          throw new DbError(
            body.error?.kind ?? 'Unavailable',
            body.error?.key ?? 'common.unavailable',
            body.error?.detail,
          );
        return { request_id: body.request_id };
      },
      () => {
        setRemovingEmail(null);
        refresh();
      },
    );
  };
  const [email, setEmail] = useState('');
  const [levelChange, setLevelChange] = useState<{ page: string; level: Level } | null>(null);
  const [roleChange, setRoleChange] = useState<string | null>(null);
  /** An extra waiting for its reason (Landing 40): which of the three rows, and the choice picked. */
  const [extraChange, setExtraChange] = useState<{ row: ExtraRow; choice: ExtraChoice } | null>(null);
  /**
   * The edit form shows the stored values and sends only what changed (the old app's lesson): it is filled from the
   * record every time Edit opens — so a refresh, an Undo or a change by someone else is what the form starts from,
   * never a copy taken at mount — and the version it was filled from is the one the write is checked against.
   */
  const stored = {
    full_name_en: person.full_name_en,
    full_name_ar: person.full_name_ar ?? '',
    nickname_en: person.nickname_en ?? '',
    nickname_ar: person.nickname_ar ?? '',
    job_title_en: person.job_title_en ?? '',
    job_title_ar: person.job_title_ar ?? '',
    department_id: person.department_id,
    team_id: person.team_id ?? '',
    manager_id: person.manager_id ?? '',
    hr_number: row?.hr_number ?? '',
    joined_on: row?.joined_on ?? '',
    left_on: row?.left_on ?? '',
  };
  const [f, setF] = useState(stored);
  const changed = useChanged(editing ? 'open' : null, f);
  // a leaving day of today or earlier, typed for someone who has not left: that is Mark as left's (hand-over, sign-out)
  const leaveTooEarly =
    !hasLeft && f.left_on !== stored.left_on && /^\d{4}-\d{2}-\d{2}$/.test(f.left_on) && f.left_on <= today;
  const [formVersion, setFormVersion] = useState<number | null>(null);
  const openEdit = () => {
    setF(stored);
    setFormVersion(row?.version ?? null);
    setEditing(true);
  };
  const [busy, setBusy] = useState(false);

  const changedFields = () => {
    const out: Record<string, string | null> = {};
    const TEXT: (keyof typeof stored)[] = [
      'full_name_en',
      'full_name_ar',
      'nickname_en',
      'nickname_ar',
      'job_title_en',
      'job_title_ar',
      'hr_number',
    ];
    const norm = (k: keyof typeof stored) => (TEXT.includes(k) ? f[k].trim() : f[k]);
    for (const k of Object.keys(stored) as (keyof typeof stored)[]) {
      const next = norm(k);
      if (next === stored[k]) continue;
      out[k] = k === 'full_name_en' || k === 'department_id' ? next : next || null;
    }
    return out;
  };

  const saveEdit = async () => {
    if (!row) return;
    const changes = changedFields();
    if (!Object.keys(changes).length) {
      setEditing(false);
      return;
    }
    setBusy(true);
    const write = (values: Record<string, unknown>, version: number) =>
      rpc('person_update', {
        p_id: person.id,
        p_changes: values as never,
        p_version: version,
      } as never) as Promise<{ request_id?: string | null } | null>;
    // FLOW-08: the fields this form writes, what it read when Edit opened, and how each reads in words — for the
    // conflict dialog (QA-69: the form starts from the record as it was when Edit opened, and that version is checked).
    const day = (v: unknown) => (typeof v === 'string' && v ? formatDate(`${v}T12:00:00+03:00`, locale) : '—');
    const nameOfPerson = (id: unknown) => (typeof id === 'string' ? (byId(id)?.full_name_en ?? '—') : '—');
    const every: ConflictField[] = [
      { key: 'full_name_en', label: t('profile.fullNameEn'), mine: changes.full_name_en, read: row.full_name_en },
      {
        key: 'full_name_ar',
        label: t('settings.people.fullNameAr'),
        mine: changes.full_name_ar,
        read: row.full_name_ar,
      },
      { key: 'nickname_en', label: t('settings.people.nicknameEn'), mine: changes.nickname_en, read: row.nickname_en },
      { key: 'nickname_ar', label: t('settings.people.nicknameAr'), mine: changes.nickname_ar, read: row.nickname_ar },
      {
        key: 'job_title_en',
        label: t('settings.people.jobTitleEn'),
        mine: changes.job_title_en,
        read: row.job_title_en,
      },
      {
        key: 'job_title_ar',
        label: t('settings.people.jobTitleAr'),
        mine: changes.job_title_ar,
        read: row.job_title_ar,
      },
      {
        key: 'department_id',
        label: t('settings.people.department'),
        mine: changes.department_id,
        read: row.department_id,
        show: (v) => pick(org.departments.find((x) => x.id === v)) || '—',
      },
      {
        key: 'team_id',
        label: t('settings.people.team'),
        mine: changes.team_id,
        read: row.team_id,
        show: (v) => pick(org.teams.find((x) => x.id === v)) || t('settings.people.noTeam'),
      },
      {
        key: 'manager_id',
        label: t('settings.people.manager'),
        mine: changes.manager_id,
        read: row.manager_id,
        show: (v) => (v ? nameOfPerson(v) : t('settings.people.noManager')),
      },
      { key: 'hr_number', label: t('settings.people.hrNumber'), mine: changes.hr_number, read: row.hr_number },
      {
        key: 'joined_on',
        label: t('settings.people.joinedOn'),
        mine: changes.joined_on,
        read: row.joined_on,
        show: day,
      },
      { key: 'left_on', label: t('settings.people.leftOn'), mine: changes.left_on, read: row.left_on, show: day },
    ];
    const fields = every.filter((x) => x.key in changes);
    await command(
      words(t('settings.people.updated', { name: f.full_name_en.trim() })),
      () => write(changes, formVersion ?? row.version),
      {
        after: () => {
          setEditing(false);
          refresh();
        },
        nameOf: (id) => {
          const p = byId(id);
          return p ? nameOf(p, locale) : undefined;
        },
        conflict: {
          fields,
          theirs: async () => {
            const rows = (await rpc('people', {} as never)) as unknown as PersonRow[];
            const now = rows.find((p) => p.id === person.id);
            if (!now) throw new Error('common.not_found');
            return { version: now.version, values: now as unknown as Record<string, unknown> };
          },
          retry: write,
        },
      },
    );
    setBusy(false);
  };
  const doSwitch = async (reason: string) => {
    const on = !(row?.can_sign_in ?? true);
    const saved = await run(
      words(t(on ? 'settings.people.switchedOn' : 'settings.people.switchedOff', { name: shownName })),
      async () => {
        const r = (await rpc('person_switch', {
          p_id: person.id,
          p_on: on,
          p_reason: reason,
          // Switching on takes no handover (the server refuses one); switching off hands the open work to the
          // person named in the dialog, or to nobody when there is none.
          p_reassign_to: on ? null : taker || null,
        } as never)) as {
          request_id?: string | null;
        } | null;
        // the database has decided (and logged it); Auth follows — a failure is said on the record, never swallowed
        await syncSignIn();
        return r;
      },
      () => {
        setSwitching(false);
        setHandover('');
        setOpenWork(null);
        refresh();
      },
    );
    // refused: the window stays, as Mark as left does (V873)
    return saved !== undefined;
  };
  /**
   * Mark as left (V452, V463): api.person_leave records the leaving day, switches the person off, ends their devices and
   * hands their open work to the person named — one request, with the count, and one Undo. (A leaving day typed into
   * Edit did none of that: the work stayed with someone who could no longer sign in, and the devices stayed live.)
   */
  const doLeave = async (reason: string) => {
    const saved = await run(
      words(t('settings.people.markedLeft', { name: shownName })),
      async () => {
        const r = (await rpc('person_leave', {
          p_id: person.id,
          p_reason: reason,
          p_left_on: leftOn || undefined,
          p_reassign_to: taker || undefined,
        })) as { request_id?: string | null } | null;
        await syncSignIn();
        return r;
      },
      () => {
        setLeaving(false);
        setHandover('');
        setOpenWork(null);
        refresh();
      },
    );
    // refused: the window stays, with the day, the person and the reason that were typed (V873)
    return saved !== undefined;
  };
  // Generate temporary password (V441): admins only, with a reason; random, shown once here with Copy, never typed,
  // never mailed. The person chooses their own at their next sign-in. A person who already holds one is a Reset (V451,
  // V877): the server refuses the generate, and a second box names the person and asks to confirm.
  const makePassword = async (reason: string, reset: boolean) => {
    let made: { temporary_password?: string };
    try {
      made = await adminPost(reset ? '/auth/admin/password/reset' : '/auth/admin/password', {
        person_id: person.id,
        reason,
        ...(reset ? { confirm: true } : {}),
      });
    } catch (e) {
      // the box says any other refusal, and stays open with its reason
      if (reset || !(e instanceof DbError) || e.key !== 'person_password.has_one') throw e;
      setResetting(true);
      return;
    }
    await run(words(t(reset ? 'settings.people.password.resetDone' : 'settings.people.password.generated')), async () =>
      Promise.resolve(null),
    );
    setCopied(false);
    if (made.temporary_password) setTemporary(made.temporary_password);
  };
  const copyTemporary = async () => {
    if (!temporary) return;
    await navigator.clipboard.writeText(temporary);
    setCopied(true);
  };
  const signOutEverywhere = async (reason: string) => {
    await run(
      words(t('settings.people.signedOutEverywhere', { name: shownName })),
      async () => {
        await adminPost('/auth/admin/sign-out', { person_id: person.id, reason });
        return null;
      },
      () => {
        setSigningOut(false);
        refresh();
      },
    );
  };
  const addEmail = async () => {
    setBusy(true);
    await run(
      words(t('settings.people.emailAdded', { email: email.trim() })),
      async () => {
        await adminPost('/auth/admin/emails', {
          person_id: person.id,
          email: email.trim().toLowerCase(),
          primary: !(row?.emails.length ?? 0),
        });
        return null;
      },
      () => {
        setAddingEmail(false);
        setEmail('');
        refresh();
      },
    );
    setBusy(false);
  };
  const setLevel = async (reason: string) => {
    if (!levelChange) return;
    await run(
      words(t('settings.access.changed')),
      () =>
        rpc('access_set_person_level', {
          p_person: person.id,
          p_page: levelChange.page,
          p_level: levelChange.level,
          p_reason: reason,
        }) as Promise<{ request_id?: string | null } | null>,
      () => {
        setLevelChange(null);
        refresh();
      },
    );
  };
  // "As their role" removes the person's own setting; the two other choices write it (granted or not).
  const setExtra = async (reason: string) => {
    if (!extraChange) return;
    const capability = EXTRA_ROWS[extraChange.row];
    await run(
      words(t('settings.access.changed')),
      () =>
        (extraChange.choice === 'as_role'
          ? rpc('access_clear_person_capability', { p_person: person.id, p_capability: capability, p_reason: reason })
          : rpc('access_set_person_capability', {
              p_person: person.id,
              p_capability: capability,
              p_granted: extraChange.choice === 'allowed',
              p_reason: reason,
            })) as Promise<{ request_id?: string | null } | null>,
      () => {
        setExtraChange(null);
        refresh();
      },
    );
  };
  const setRole = async (reason: string) => {
    if (!roleChange) return;
    await run(
      words(t('settings.access.changed')),
      () =>
        rpc('access_set_person_role', {
          p_person: person.id,
          p_role: roleChange,
          p_reason: reason,
        } as never) as Promise<{ request_id?: string | null } | null>,
      () => {
        setRoleChange(null);
        refresh();
      },
    );
  };

  const figures: KeyFigure[] = [
    { key: 'emails', label: t('settings.people.emails'), value: row ? String(row.emails.length) : null },
    { key: 'devices', label: t('settings.people.devices'), value: devices ? String(devices.length) : null },
    {
      key: 'last',
      label: t('settings.people.lastSignIn'),
      value: row
        ? row.last_sign_in_at
          ? formatDate(new Date(row.last_sign_in_at), locale, { dateStyle: 'medium' })
          : t('settings.people.never')
        : null,
    },
    {
      key: 'joined',
      label: t('settings.people.joinedOn'),
      value: row?.joined_on ? formatDate(new Date(row.joined_on), locale, { dateStyle: 'medium' }) : row ? '—' : null,
    },
    { key: 'reports', label: t('settings.people.reports'), value: String(reports.length) },
  ];
  // One's own record without the admin read: the last sign-in from the log the person may read; the devices from the
  // person's own list. What a member may not read of a colleague is left out — never "not measured" (item 6).
  const ownLast = self && !row && signIns ? signIns.find((x) => x.result === 'ok') : undefined;
  const shownFigures: KeyFigure[] = figures
    .map((f) =>
      f.key === 'last' && ownLast
        ? { ...f, value: formatDate(new Date(ownLast.at), locale, { dateStyle: 'medium' }) }
        : f.key === 'devices' && self && ownDevices
          ? { ...f, value: String(ownDevices.length) }
          : f,
    )
    .filter((f) => admin || f.value !== null);
  const pageLabel = (key: string) => {
    for (const m of modules) for (const p of m.pages ?? []) if (p.key === key) return t.has(p.label) ? t(p.label) : key;
    return key;
  };
  /** The levels a page offers (the registry's, default all four): a level it does not offer is refused, never shown. */
  const levelsOf = (key: string): Level[] => {
    for (const m of modules)
      for (const p of m.pages ?? []) if (p.key === key && p.levels) return LEVELS.filter((l) => p.levels!.includes(l));
    return LEVELS;
  };
  const personIsAdmin = access?.role?.is_admin === true;
  const pagesForLevels = access
    ? Object.keys(access.levels)
        .filter((k) => k !== 'settings.profile')
        .sort()
    : [];

  const rail = (
    <>
      <RailSection title={t('record.details')}>
        <RailField label={t('settings.people.role')}>
          {admin && !self && access ? (
            <Select
              value={person && row?.role?.id ? row.role.id : ''}
              onValueChange={(v) => setRoleChange(v)}
              options={org.roles.filter((r) => r.active !== false).map((r) => ({ value: r.id, label: pick(r) }))}
              className="h-8 text-sm"
            />
          ) : (
            roleName || '—'
          )}
        </RailField>
        <RailField label={t('settings.people.department')}>{account ? '—' : pick(dept)}</RailField>
        {account ? null : (
          <>
            <RailField
              label={t('settings.people.team')}
              empty={!team}
              add={
                admin ? (
                  <Button size="xs" variant="ghost" onClick={openEdit}>
                    {t('common.addNew')}
                  </Button>
                ) : (
                  <span>—</span>
                )
              }
            >
              {pick(team)}
            </RailField>
            <RailField
              label={t('settings.people.manager')}
              empty={!manager}
              add={
                admin ? (
                  <Button size="xs" variant="ghost" onClick={openEdit}>
                    {t('common.addNew')}
                  </Button>
                ) : (
                  <span>—</span>
                )
              }
            >
              {manager ? (
                <PersonChip person={avatarOf(manager, locale)} href={`/people/${manager.id}`} size="xs" />
              ) : null}
            </RailField>
          </>
        )}
        {row ? (
          <>
            <RailField
              label={t('settings.people.hrNumber')}
              empty={!row.hr_number}
              add={
                admin ? (
                  <Button size="xs" variant="ghost" onClick={openEdit}>
                    {t('common.addNew')}
                  </Button>
                ) : (
                  <span>—</span>
                )
              }
            >
              {row.hr_number ? (
                <bdi className="font-data" data-person-hr-number>
                  {row.hr_number}
                </bdi>
              ) : null}
            </RailField>
            <RailField
              label={t('settings.people.joinedOn')}
              empty={!row.joined_on}
              add={
                admin ? (
                  <Button size="xs" variant="ghost" onClick={openEdit}>
                    {t('common.addNew')}
                  </Button>
                ) : (
                  <span>—</span>
                )
              }
            >
              {row.joined_on ? formatDate(new Date(row.joined_on), locale, { dateStyle: 'medium' }) : null}
            </RailField>
            {row.left_on ? (
              <RailField label={hasLeft ? t('settings.people.leftOn') : t('settings.people.leavingOn')}>
                {formatDate(new Date(row.left_on), locale, { dateStyle: 'medium' })}
              </RailField>
            ) : null}
            <RailField
              label={t('settings.people.emails')}
              empty={!row.emails.length}
              add={
                admin ? (
                  <Button size="xs" variant="ghost" onClick={() => setAddingEmail(true)} data-email-add>
                    {t('settings.people.addEmail')}
                  </Button>
                ) : (
                  <span>—</span>
                )
              }
            >
              {/* only the address is in the data face: the Primary chip and the buttons keep the app's letters (the
                  list's font-data reached them — "Primary" and "Add email" read like code) */}
              <ul className="flex flex-col gap-1 text-xs">
                {row.emails.map((e) => (
                  <li key={e.email} className="flex min-w-0 flex-wrap items-center gap-2" data-person-email={e.email}>
                    <span className="min-w-0 break-all font-data">{e.email}</span>
                    {e.is_primary ? <StatusChip tone="neutral">{t('settings.people.primary')}</StatusChip> : null}
                    {admin && !(self && row.emails.length <= 1) ? (
                      <Button size="xs" variant="ghost" onClick={() => setRemovingEmail(e)} data-email-remove>
                        {t('common.remove')}
                      </Button>
                    ) : null}
                  </li>
                ))}
                {admin && row.emails.length ? (
                  <li>
                    <Button size="xs" variant="ghost" onClick={() => setAddingEmail(true)} data-email-add>
                      {t('settings.people.addEmail')}
                    </Button>
                  </li>
                ) : null}
              </ul>
            </RailField>
          </>
        ) : null}
      </RailSection>
      {access || roleName ? (
        <RailSection
          title={t('settings.people.access')}
          data-access-summary
          footer={
            // the full list needs People & access (core.access_of_person); without it the line names the role alone
            access ? (
              <Button
                variant="link"
                size="sm"
                onClick={() => setAllAccess((v) => !v)}
                aria-expanded={allAccess}
                data-access-all
              >
                {allAccess ? t('settings.people.accessHide') : t('settings.people.accessShowAll')}
              </Button>
            ) : null
          }
          plain
        >
          <p className="text-base" data-access-line>
            {(() => {
              if (!access) return roleName;
              const changes = access.level_overrides.length + (access.capability_overrides?.length ?? 0);
              const role = roleName || t('settings.people.noRole');
              return changes
                ? t('settings.people.accessChanged', { role, count: changes })
                : t('settings.people.accessStandard', { role });
            })()}
          </p>
        </RailSection>
      ) : null}
      {access ? (
        <RailSection
          title={t('settings.people.extra.title')}
          // a sentence is not a term–definition pair: the section is a list of fields only when it draws the rows
          plain={personIsAdmin || access.role?.key === 'viewer'}
          data-extra-access
        >
          {/* a Viewer stays view-only and an admin has everything (the database says so whatever a row holds):
              facts, said once, never a picker */}
          {personIsAdmin ? (
            <p className="text-sm text-muted" data-extra-note>
              {t('settings.people.extra.admin')}
            </p>
          ) : access.role?.key === 'viewer' ? (
            <p className="text-sm text-muted" data-extra-note>
              {t('settings.people.extra.viewer')}
            </p>
          ) : (
            (Object.keys(EXTRA_ROWS) as ExtraRow[]).map((row) => {
              const own = access.capability_overrides.find((o) => o.capability === EXTRA_ROWS[row]);
              const choice = extraChoiceOf(own);
              const setter = own?.set_by ? org.people.find((x) => x.id === own.set_by) : undefined;
              return (
                <RailField key={row} label={t(`settings.people.extra.${row}`)}>
                  <span className="flex flex-col gap-1" data-extra-row={row} data-extra-choice={choice}>
                    {admin && !self ? (
                      <Select
                        value={choice}
                        onValueChange={(v) => v !== choice && setExtraChange({ row, choice: v as ExtraChoice })}
                        options={EXTRA_CHOICES.map((c) => ({ value: c, label: t(`settings.people.extra.${c}`) }))}
                        className="h-8 min-w-32 text-sm"
                      />
                    ) : (
                      <span>{t(`settings.people.extra.${choice}`)}</span>
                    )}
                    {own ? (
                      <span className="text-sm text-muted" data-extra-set>
                        {setter
                          ? t('settings.people.extra.setBy', {
                              name: nameOf(setter, locale),
                              date: formatDate(new Date(own.set_at), locale, { dateStyle: 'medium' }),
                            })
                          : t('settings.people.extra.set', {
                              date: formatDate(new Date(own.set_at), locale, { dateStyle: 'medium' }),
                            })}
                      </span>
                    ) : null}
                  </span>
                </RailField>
              );
            })
          )}
        </RailSection>
      ) : null}
      {access && allAccess
        ? (
            [
              ['pages', pagesForLevels.filter((k) => !k.startsWith('settings.'))],
              ['settings', pagesForLevels.filter((k) => k.startsWith('settings.'))],
            ] as const
          ).map(([group, keys]) =>
            keys.length ? (
              <RailSection
                key={group}
                title={`${t('settings.people.access')} · ${t(group === 'pages' ? 'settings.people.pagesGroup' : 'settings.people.settingsGroup')}`}
                data-access-group={group}
              >
                {/* the database gives an admin every page at its top level, and anyone else none on a Settings page,
                    whatever an override says (authz.level_of) — so those levels are facts, said once, never a picker */}
                {personIsAdmin && group === 'pages' ? (
                  <p className="text-sm text-muted" data-access-note>
                    {t('settings.people.adminHasAll')}
                  </p>
                ) : !personIsAdmin && group === 'settings' ? (
                  <p className="text-sm text-muted" data-access-note>
                    {t('settings.noAccess')}
                  </p>
                ) : null}
                {keys.map((page) => {
                  const override = access.level_overrides.find((o) => o.page === page);
                  const editable = admin && !self && !personIsAdmin && group === 'pages';
                  return (
                    <RailField key={page} label={pageLabel(page)}>
                      <span className="flex items-center gap-2">
                        {/* while its module is off every page answers None: that is no choice to repair here (V848) */}
                        {pageOff(me, page) ? (
                          <span className="text-muted" data-page-off={page}>
                            {t('settings.people.moduleOff')}
                          </span>
                        ) : editable ? (
                          <Select
                            value={access.levels[page] ?? 'none'}
                            onValueChange={(v) => setLevelChange({ page, level: v as Level })}
                            options={levelsOf(page).map((l) => ({ value: l, label: t(`levels.${l}`) }))}
                            className="h-8 min-w-24 text-sm"
                          />
                        ) : (
                          <span>{t(`levels.${access.levels[page] ?? 'none'}`)}</span>
                        )}
                        {override ? <StatusChip tone="info">{t('settings.access.override')}</StatusChip> : null}
                      </span>
                    </RailField>
                  );
                })}
              </RailSection>
            ) : null,
          )
        : null}
    </>
  );

  // The hand-over (D39, V463), for Switch off and Mark as left alike: what the person holds, and who takes it — only
  // team members who can take work (never someone switched off or gone, whom the database refuses).
  const heads = openWork?.heads ?? [];
  const leaveDayOk =
    /^\d{4}-\d{2}-\d{2}$/.test(leftOn) && leftOn <= today && (!row?.joined_on || leftOn >= row.joined_on);
  const unavailable = new Set(data.unavailable ?? []);
  const receivers = handoverPeople(
    assignablePeople(org.people.filter((x) => x.id !== person.id && !unavailable.has(x.id))),
    openWork,
  );
  // somebody chosen before the count had loaded is asked again when they can't open all of it (V886)
  const taker = receivers.some((x) => x.id === handover) ? handover : '';
  const handoverBlocked = openWork !== null && ((openCount > 0 && !taker) || heads.length > 0);
  const handoverFields = (
    <>
      {openWork !== null && heads.length > 0 ? (
        <p className="text-sm text-muted">
          {t('settings.people.headNeedsSuccessor', {
            name: shownName,
            department: heads.map((h) => pick(h)).join(', '),
          })}
        </p>
      ) : null}
      {openWork !== null ? (
        openCount > 0 ? (
          <p className="text-sm text-muted">{t('settings.people.openWorkMove', { count: openCount })}</p>
        ) : (
          <p className="text-sm text-muted">{t('settings.people.openWorkNone')}</p>
        )
      ) : null}
      {openCount > 0 && receivers.length === 0 ? (
        <p className="text-sm text-muted">{t('settings.people.openWorkNobody')}</p>
      ) : null}
      <Field label={t('settings.people.handover')}>
        {(p) => (
          <Select
            {...p}
            value={taker}
            onValueChange={setHandover}
            placeholder={t('settings.people.handoverPlaceholder')}
            options={receivers.map((x) => ({ value: x.id, label: nameOf(x, locale) }))}
          />
        )}
      </Field>
    </>
  );

  const sw = useTestSwitch();
  const watch = useWatch('person', self ? null : person.id);
  // V656, Landing 30: Sign in as test user, for the owner on a TEST person. Landing 34 (item 29): while this device is
  // already switched, every OTHER test person's page offers the direct switch instead — for whoever the device is
  // signed in as (a test Admin or a test Member), so nobody goes back to the real account just to change test user.
  const switchTo = offersSwitch(me, row ?? person)
    ? {
        label: t('testSwitch.start'),
        go: () => void sw.start(person.id),
        attrs: { 'data-test-switch-start': person.id },
      }
    : offersSwitchOver(me, row ?? person)
      ? {
          label: t('testSwitch.overTo'),
          go: () => void sw.over(person.id),
          attrs: { 'data-test-switch-over': person.id },
        }
      : null;
  const actions =
    admin && !self ? (
      <>
        <Button variant="primary" onClick={openEdit} data-person-edit>
          {t('common.edit')}
        </Button>
        {/* V816: on a phone the row holds Edit and the ⋯; Watch, Switch off and the test switch stand behind the dots */}
        <WatchButton watch={watch} className="max-sm:hidden" />
        <Button className="max-sm:hidden" onClick={openSwitch} data-person-switch>
          {row?.can_sign_in ? t('settings.people.switchOff') : t('settings.people.switchOn')}
        </Button>
        {/* V656, Landing 30: Sign in as test user — the door the People table's wide rows no longer carry (its
            column pushed the table past its box, QA-592). Same gate, same call, same words as the phone cards. */}
        {switchTo ? (
          <Button className="max-sm:hidden" {...switchTo.attrs} onClick={switchTo.go} disabled={sw.busy}>
            {switchTo.label}
          </Button>
        ) : null}
        <Menu>
          <MenuTrigger asChild>
            <Button aria-label={t('common.more')} data-person-more>
              ⋯
            </Button>
          </MenuTrigger>
          <MenuContent>
            <WatchMenuItem watch={watch} />
            <MenuItem className="sm:hidden" onSelect={openSwitch} data-menu-person-switch>
              {row?.can_sign_in ? t('settings.people.switchOff') : t('settings.people.switchOn')}
            </MenuItem>
            {switchTo ? (
              <MenuItem className="sm:hidden" onSelect={switchTo.go} disabled={sw.busy} data-menu-test-switch>
                {switchTo.label}
              </MenuItem>
            ) : null}
            <div className="sm:hidden">
              <MenuSeparator />
            </div>
            <MenuItem onSelect={() => setGenerating(true)} data-password-generate>
              {t('settings.people.password.menu')}
            </MenuItem>
            <MenuItem onSelect={() => setSigningOut(true)}>{t('settings.people.signOutEverywhere')}</MenuItem>
            {row && !hasLeft ? (
              <MenuItem onSelect={openLeave} data-person-leave>
                {t('settings.people.markLeft')}
              </MenuItem>
            ) : null}
          </MenuContent>
        </Menu>
      </>
    ) : self ? (
      <Button variant="primary" onClick={() => void (navStartedTo('/profile') && router.push('/profile'))}>
        {t('profile.title')}
      </Button>
    ) : (
      <>
        <WatchButton watch={watch} />
        {switchTo ? (
          <Button {...switchTo.attrs} onClick={switchTo.go} disabled={sw.busy}>
            {switchTo.label}
          </Button>
        ) : null}
      </>
    );

  return (
    <RecordPage
      // the People list opens for an admin only: anyone else would land on No access
      crumbs={admin ? [{ label: t('settings.tabs.people'), href: '/settings/org?tab=people' }] : undefined}
      back={{ href: admin ? '/settings/org?tab=people' : homeOf(me), label: t('record.back') }}
      avatar={<Avatar person={avatarOf(person, locale)} size="xl" />}
      title={shownName}
      subtitle={[shownTitle, account ? null : pick(team) || pick(dept)].filter(Boolean).join(' · ')}
      chips={
        <>
          {person.account === 'admin_account' ? (
            <StatusChip tone="neutral">{t('settings.people.adminAccount')}</StatusChip>
          ) : person.account === 'test_account' ? (
            <StatusChip tone="neutral">{t('settings.people.testAccount')}</StatusChip>
          ) : roleName ? (
            <StatusChip tone="neutral">{roleName}</StatusChip>
          ) : row ? (
            <StatusChip tone="warning">{t('settings.people.noRole')}</StatusChip>
          ) : null}
          {row ? (
            hasLeft ? (
              <StatusChip tone="neutral">{t('settings.people.left')}</StatusChip>
            ) : row.can_sign_in ? (
              <StatusChip tone="success">{t('settings.people.signInOn')}</StatusChip>
            ) : (
              <StatusChip tone="neutral">{t('settings.people.signInOff')}</StatusChip>
            )
          ) : null}
        </>
      }
      figures={shownFigures}
      actions={actions}
      tabs={tabs.map((k) => ({
        key: k,
        label: k === 'appraisal' ? t('nav.appraisal') : t(`record.${k}`),
        count: k === 'activity' && history ? history.length : undefined,
      }))}
      tab={tab}
      tabHref={(k) => `/people/${person.id}?tab=${k}`}
      rail={rail}
      words={{ tabs: t('record.tabs'), notMeasured: t('common.notMeasured') }}
    >
      {syncFailed ? (
        <DataState
          kind="failed"
          what={t('settings.people.access')}
          message={t('settings.people.signInSyncFailed', { name: shownName })}
          onRetry={() => void syncSignIn()}
          retryLabel={t('common.tryAgain')}
        />
      ) : null}
      {tab === 'overview' ? (
        <>
          {failedRead('people', t('settings.tabs.people'))}
          {failedRead('access', t('settings.people.access'))}
          {devices ? (
            <Card title={t('settings.people.devices')}>
              {devices.length ? (
                <ul className="divide-y divide-border text-sm">
                  {devices.map((d) => (
                    <li key={d.id} className="flex items-center justify-between gap-3 py-2">
                      <span>{d.device_label ?? t('profile.devices.unknown')}</span>
                      <span className="font-data text-xs whitespace-nowrap text-muted">
                        {formatDate(new Date(d.last_seen_at), locale, { dateStyle: 'medium', timeStyle: 'short' })}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <DataState kind="empty" message={t('state.empty')} />
              )}
            </Card>
          ) : null}
          {signIns ? (
            <Card title={t('settings.people.signInLog')}>
              {!signIns.length ? <DataState kind="empty" message={t('state.empty')} /> : null}
              <ul className="divide-y divide-border text-sm">
                {signIns.slice(0, 8).map((s) => (
                  // on a phone the email takes its own line rather than shrinking to a letter (QA-183b)
                  <li
                    key={s.id}
                    className="flex flex-col gap-1 py-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3"
                    data-sign-in-row
                  >
                    <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                      <StatusChip tone={s.result === 'ok' || s.result === 'code_sent' ? 'success' : 'warning'}>
                        {t.has(`activity.signIn.results.${s.result}`)
                          ? t(`activity.signIn.results.${s.result}`)
                          : s.result}
                      </StatusChip>
                      <span className="min-w-0 max-w-full truncate font-data text-xs" data-sign-in-email>
                        {s.email}
                      </span>
                      {deviceLabel(s.user_agent) ? (
                        <span className="text-xs whitespace-nowrap text-muted">· {deviceLabel(s.user_agent)}</span>
                      ) : null}
                    </span>
                    <span className="font-data text-xs whitespace-nowrap text-muted">
                      {formatDate(new Date(s.at), locale, { dateStyle: 'medium', timeStyle: 'short' })}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
          {failedRead('devices', t('settings.people.devices'))}
          {failedRead('signIns', t('settings.people.signInLog'))}
          {!devices && !signIns && !failed.length ? <DataState kind="empty" message={t('state.empty')} /> : null}
        </>
      ) : null}
      {tab === 'activity' ? (
        history ? (
          <ActivityTimeline
            rows={history}
            people={people}
            onChanged={refresh}
            describe={describeWith(org, locale)}
            summarize={summarizeWith(org, locale, (name) => t('activity.reportsTo', { name }))}
          />
        ) : (
          (failedRead('history', t('record.activity')) ?? (
            <DataState kind="no-access" what={t('record.activity')} message={t('record.lockedPerson')} />
          ))
        )
      ) : null}
      {tab === 'related' ? (
        <>
          <Card title={t('settings.people.reports')}>
            {reports.length ? (
              <ul className="flex flex-wrap gap-2">
                {reports.map((p) => (
                  <li key={p.id}>
                    <PersonChip person={avatarOf(p, locale)} href={`/people/${p.id}`} />
                  </li>
                ))}
              </ul>
            ) : (
              <DataState kind="empty" message={t('state.empty')} />
            )}
          </Card>
          {account ? null : (
            <Card title={pick(team) || t('settings.people.team')}>
              {teammates.length ? (
                <ul className="flex flex-wrap gap-2">
                  {teammates.map((p) => (
                    <li key={p.id}>
                      <PersonChip person={avatarOf(p, locale)} href={`/people/${p.id}`} />
                    </li>
                  ))}
                </ul>
              ) : (
                <DataState kind="empty" message={t('state.empty')} />
              )}
            </Card>
          )}
        </>
      ) : null}
      {tab === 'appraisal' ? <DataState kind="empty" message={t('state.empty')} /> : null}

      {row ? (
        <Dialog
          open={editing}
          onOpenChange={setEditing}
          title={`${t('common.edit')} · ${shownName}`}
          closeLabel={t('common.close')}
          dirty={changed}
          footer={
            <>
              <Button onClick={() => setEditing(false)}>{t('common.cancel')}</Button>
              <Button
                variant="primary"
                disabled={!f.full_name_en.trim() || leaveTooEarly}
                loading={busy}
                onClick={() => void saveEdit()}
                data-person-save
              >
                {t('common.save')}
              </Button>
            </>
          }
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('profile.fullNameEn')}>
              {(p) => (
                <Input
                  {...p}
                  autoComplete="off"
                  value={f.full_name_en}
                  onChange={(e) => setF({ ...f, full_name_en: e.target.value })}
                />
              )}
            </Field>
            <Field label={t('settings.people.fullNameAr')}>
              {(p) => (
                <Input
                  {...p}
                  autoComplete="off"
                  dir="rtl"
                  lang="ar"
                  value={f.full_name_ar}
                  onChange={(e) => setF({ ...f, full_name_ar: e.target.value })}
                />
              )}
            </Field>
            <Field label={t('settings.people.nicknameEn')}>
              {(p) => (
                <Input
                  {...p}
                  autoComplete="off"
                  value={f.nickname_en}
                  onChange={(e) => setF({ ...f, nickname_en: e.target.value })}
                />
              )}
            </Field>
            <Field label={t('settings.people.nicknameAr')}>
              {(p) => (
                <Input
                  {...p}
                  autoComplete="off"
                  dir="rtl"
                  lang="ar"
                  value={f.nickname_ar}
                  onChange={(e) => setF({ ...f, nickname_ar: e.target.value })}
                />
              )}
            </Field>
            <Field label={t('settings.people.jobTitleEn')}>
              {(p) => (
                <Input
                  {...p}
                  autoComplete="off"
                  value={f.job_title_en}
                  onChange={(e) => setF({ ...f, job_title_en: e.target.value })}
                />
              )}
            </Field>
            <Field label={t('settings.people.jobTitleAr')}>
              {(p) => (
                <Input
                  {...p}
                  autoComplete="off"
                  dir="rtl"
                  lang="ar"
                  value={f.job_title_ar}
                  onChange={(e) => setF({ ...f, job_title_ar: e.target.value })}
                />
              )}
            </Field>
            <Field label={t('settings.people.department')}>
              {(p) => (
                <Select
                  {...p}
                  value={f.department_id}
                  onValueChange={(v) => setF({ ...f, department_id: v, team_id: '' })}
                  options={org.departments.filter((d) => d.active).map((d) => ({ value: d.id, label: pick(d) }))}
                />
              )}
            </Field>
            {account ? null : (
              <>
                <Field label={t('settings.people.team')}>
                  {(p) => (
                    <Select
                      {...p}
                      value={f.team_id}
                      onValueChange={(v) => setF({ ...f, team_id: v })}
                      placeholder={t('settings.people.noTeam')}
                      options={org.teams
                        .filter((x) => x.active && x.department_id === f.department_id)
                        .map((x) => ({ value: x.id, label: pick(x) }))}
                    />
                  )}
                </Field>
                <Field label={t('settings.people.manager')} className="sm:col-span-2">
                  {(p) => (
                    <Select
                      {...p}
                      value={f.manager_id}
                      onValueChange={(v) => setF({ ...f, manager_id: v })}
                      placeholder={t('settings.people.noManager')}
                      // team members who can work here (the database refuses anyone switched off or gone as a
                      // manager); the manager as stored stays in the list so the picker still shows them
                      options={org.people
                        .filter(
                          (x) =>
                            x.id !== person.id &&
                            !isAccount(x) &&
                            (!unavailable.has(x.id) || x.id === stored.manager_id),
                        )
                        .map((x) => ({ value: x.id, label: nameOf(x, locale) }))}
                    />
                  )}
                </Field>
              </>
            )}
            <Field label={t('settings.people.hrNumber')}>
              {(p) => (
                <Input
                  {...p}
                  mono
                  autoComplete="off"
                  dir="ltr"
                  maxLength={30}
                  value={f.hr_number}
                  onChange={(e) => setF({ ...f, hr_number: e.target.value })}
                />
              )}
            </Field>
            <Field label={t('settings.people.joinedOn')}>
              {(p) => (
                <DatePicker
                  id={p.id}
                  describedBy={p['aria-describedby']}
                  invalid={p['aria-invalid']}
                  value={f.joined_on || undefined}
                  onChange={(v) => setF({ ...f, joined_on: v ?? '' })}
                  className="font-data"
                />
              )}
            </Field>
            {/* A leaving day still to come is set here (V463: they work and sign in until then); today or earlier is
                Mark as left, which hands the work over and signs them out in the same step — typed here it did neither.
                Someone who has already left keeps the box to correct the day, or to clear it when they come back. */}
            <Field
              label={hasLeft ? t('settings.people.leftOn') : t('settings.people.leavingOn')}
              error={leaveTooEarly ? t('settings.people.leftOnUseMarkLeft') : undefined}
            >
              {(p) => (
                <DatePicker
                  id={p.id}
                  describedBy={p['aria-describedby']}
                  invalid={p['aria-invalid']}
                  value={f.left_on || undefined}
                  onChange={(v) => setF({ ...f, left_on: v ?? '' })}
                  chips="none"
                  className="font-data"
                />
              )}
            </Field>
          </div>
        </Dialog>
      ) : null}
      <ReasonDialog
        open={switching}
        onOpenChange={(o) => {
          if (!o) {
            setHandover('');
            setOpenWork(null);
          }
          setSwitching(o);
        }}
        title={
          row?.can_sign_in
            ? t('settings.people.switchOffTitle', { name: shownName })
            : `${t('settings.people.switchOn')} · ${shownName}`
        }
        body={row?.can_sign_in ? t('settings.people.switchOffBody', { name: shownName }) : undefined}
        onSave={doSwitch}
        destructive={row?.can_sign_in ?? false}
        saveDisabled={switchingOff && handoverBlocked}
        words={{
          reason: t('common.reason'),
          save: row?.can_sign_in ? t('settings.people.switchOff') : t('settings.people.switchOn'),
          cancel: t('common.cancel'),
          reasonRequired: t('settings.form.reasonRequired'),
        }}
      >
        {switchingOff ? handoverFields : null}
      </ReasonDialog>
      <ReasonDialog
        open={leaving}
        onOpenChange={(o) => {
          if (!o) {
            setHandover('');
            setOpenWork(null);
          }
          setLeaving(o);
        }}
        title={t('settings.people.markLeftTitle', { name: shownName })}
        body={t('settings.people.markLeftBody', { name: shownName })}
        onSave={doLeave}
        destructive
        saveDisabled={handoverBlocked || !leaveDayOk}
        words={{
          reason: t('common.reason'),
          save: t('settings.people.markLeft'),
          cancel: t('common.cancel'),
          reasonRequired: t('settings.form.reasonRequired'),
        }}
      >
        <Field
          label={t('settings.people.lastDay')}
          error={leftOn && !leaveDayOk ? t('settings.people.lastDayRule') : undefined}
        >
          {(p) => (
            <DatePicker
              id={p.id}
              describedBy={p['aria-describedby']}
              invalid={p['aria-invalid']}
              value={leftOn || undefined}
              onChange={(v) => setLeftOn(v ?? '')}
              min={row?.joined_on ?? undefined}
              max={today}
              className="font-data"
            />
          )}
        </Field>
        {handoverFields}
      </ReasonDialog>
      <ReasonDialog
        open={removingEmail !== null}
        onOpenChange={(o) => !o && setRemovingEmail(null)}
        title={t('settings.people.removeEmailTitle', { email: removingEmail?.email ?? '' })}
        body={t('settings.people.removeEmailBody', { email: removingEmail?.email ?? '' })}
        onSave={removeEmail}
        destructive
        words={{
          reason: t('common.reason'),
          save: t('settings.people.removeEmail'),
          cancel: t('common.cancel'),
          reasonRequired: t('settings.form.reasonRequired'),
        }}
      />
      <ReasonDialog
        open={generating}
        onOpenChange={setGenerating}
        title={`${t('settings.people.password.generate')} · ${shownName}`}
        body={t('settings.people.password.body')}
        onSave={(reason) => makePassword(reason, false)}
        words={{
          reason: t('common.reason'),
          save: t('settings.people.password.generate'),
          cancel: t('common.cancel'),
          reasonRequired: t('settings.form.reasonRequired'),
        }}
      />
      <ReasonDialog
        open={resetting}
        onOpenChange={setResetting}
        title={`${t('settings.people.password.reset')} · ${shownName}`}
        body={t('settings.people.password.resetBody', { name: shownName })}
        onSave={(reason) => makePassword(reason, true)}
        destructive
        words={{
          reason: t('common.reason'),
          save: t('settings.people.password.reset'),
          cancel: t('common.cancel'),
          reasonRequired: t('settings.form.reasonRequired'),
        }}
      />
      <Dialog
        open={temporary !== null}
        onOpenChange={(o) => !o && setTemporary(null)}
        title={t('settings.people.password.temporaryTitle', { name: shownName })}
        size="sm"
        closeLabel={t('common.close')}
        footer={
          <>
            <Button onClick={() => void copyTemporary()} data-password-copy>
              {copied ? t('settings.people.password.copied') : t('settings.people.password.copy')}
            </Button>
            <Button variant="primary" onClick={() => setTemporary(null)}>
              {t('common.close')}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <p className="text-sm text-muted">{t('settings.people.password.temporaryBody')}</p>
          <p
            className="select-all rounded-md border border-border bg-surface px-3 py-2 font-data text-lg"
            data-temporary-password
          >
            {temporary}
          </p>
        </div>
      </Dialog>
      <ReasonDialog
        open={signingOut}
        onOpenChange={setSigningOut}
        title={`${t('settings.people.signOutEverywhere')} · ${shownName}`}
        onSave={signOutEverywhere}
        words={{
          reason: t('common.reason'),
          save: t('settings.people.signOutEverywhere'),
          cancel: t('common.cancel'),
          reasonRequired: t('settings.form.reasonRequired'),
        }}
      />
      <ReasonDialog
        open={levelChange !== null}
        onOpenChange={(o) => !o && setLevelChange(null)}
        title={
          levelChange ? t('settings.access.personLevel', { name: shownName, page: pageLabel(levelChange.page) }) : ''
        }
        body={
          levelChange
            ? `${t(`levels.${access?.levels[levelChange.page] ?? 'none'}`)} → ${t(`levels.${levelChange.level}`)}`
            : undefined
        }
        onSave={setLevel}
        words={{
          reason: t('common.reason'),
          save: t('common.save'),
          cancel: t('common.cancel'),
          reasonRequired: t('settings.form.reasonRequired'),
        }}
      />
      <ReasonDialog
        open={extraChange !== null}
        onOpenChange={(o) => !o && setExtraChange(null)}
        title={
          extraChange
            ? t('settings.people.extra.change', {
                what: t(`settings.people.extra.${extraChange.row}`),
                name: shownName,
              })
            : ''
        }
        body={
          extraChange
            ? `${t(`settings.people.extra.${extraChoiceOf(access?.capability_overrides.find((o) => o.capability === EXTRA_ROWS[extraChange.row]))}`)} → ${t(`settings.people.extra.${extraChange.choice}`)}`
            : undefined
        }
        onSave={setExtra}
        words={{
          reason: t('common.reason'),
          save: t('common.save'),
          cancel: t('common.cancel'),
          reasonRequired: t('settings.form.reasonRequired'),
        }}
      />
      <ReasonDialog
        open={roleChange !== null}
        onOpenChange={(o) => !o && setRoleChange(null)}
        title={`${t('settings.people.setRole')} · ${shownName}`}
        body={roleChange ? `${roleName || '—'} → ${pick(org.roles.find((r) => r.id === roleChange))}` : undefined}
        onSave={setRole}
        words={{
          reason: t('common.reason'),
          save: t('common.save'),
          cancel: t('common.cancel'),
          reasonRequired: t('settings.form.reasonRequired'),
        }}
      />
      <Dialog
        open={addingEmail}
        onOpenChange={setAddingEmail}
        closeLabel={t('common.close')}
        title={`${t('settings.people.addEmail')} · ${shownName}`}
        dirty={email !== ''}
        size="sm"
        footer={
          <>
            <Button onClick={() => setAddingEmail(false)}>{t('common.cancel')}</Button>
            <Button
              variant="primary"
              disabled={!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)}
              loading={busy}
              onClick={() => void addEmail()}
              data-email-save
            >
              {t('common.save')}
            </Button>
          </>
        }
      >
        <Field label={t('settings.people.email')}>
          {(p) => (
            <Input
              {...p}
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="font-data"
              autoComplete="off"
              autoFocus
            />
          )}
        </Field>
      </Dialog>
    </RecordPage>
  );
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 rounded-lg border border-border bg-raised p-5">
      <h2 className="text-base font-semibold">{title}</h2>
      {children}
    </section>
  );
}
