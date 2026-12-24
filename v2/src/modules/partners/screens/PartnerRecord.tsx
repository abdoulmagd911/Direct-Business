'use client';
import { AlarmClockPlus, MoreHorizontal, Pencil, Plus, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useState, useTransition, type ReactNode } from 'react';
import type { Me } from '@/core/auth/me';
import { command } from '@/core/commands/command';
import { rpc } from '@/core/db/rpc';
import { formatDate } from '@/core/i18n/format';
import { avatarOf, nameOf as personName, type OrgAnswer } from '@/modules/org/types';
import { openQuickCapture } from '@/modules/my-day/quick-capture';
import { FromNoteChip } from '@/modules/my-day/screens/NoteBits';
import { Button } from '@/ui/Button';
import { StatusChip } from '@/ui/Chip';
import { Confirm } from '@/ui/Confirm';
import { DataState } from '@/ui/DataState';
import { useWatch, WatchButton, WatchMenuItem } from '@/ui/FollowButton';
import { IconButton } from '@/ui/IconButton';
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '@/ui/Menu';
import { PageHeader } from '@/ui/PageHeader';
import { PartnerLogo } from '@/ui/PartnerLogo';
import { PersonChip } from '@/ui/PersonChip';
import { ReasonDialog } from '@/ui/ReasonDialog';
import { ActivityTimeline } from '@/ui/record/ActivityTimeline';
import { Comments, RecordHeaderCounts, type RecordComments } from '@/ui/record/Comments';
import { FollowUpButton, FollowUpChips } from '@/ui/record/FollowUp';
import type { HistoryRow } from '@/ui/record/history';
import type { KeyFigure } from '@/ui/record/KeyFigures';
import { RailField, RailSection } from '@/ui/record/Rail';
import { RecordPage } from '@/ui/record/RecordPage';
import { PageFrame } from '@/ui/shell/AppShell';
import { PersonHover } from './PersonHover';
import { ReadFailed } from './ReadFailed';
import { markPartnersChanged } from '../list/freshness';
import type { ReadFailure } from '../read-failure';
import { sideFieldRows } from '../side-fields';
import { removesPrimary } from '../primary-contact';
import { FilesSection } from './record/CompanyTabs';
import { CreditLimitField } from './record/CreditLimitField';
import { SummaryTabs } from './record/SummaryTabs';
import { PartnerAchievements } from './record/PartnerAchievements';
import { EditPartnerDialog } from './record/EditPartnerDialog';
import { AddNoteDialog, LogActivityDialog } from './record/LogActivityDialog';
import * as rule from '../may-change';
import { ContactDialog, ContractDialog, IdentifierDialog, ReferenceDialog } from './record/RailDialogs';
import { archiveLanded, archivedShown, savedEditLanded, withSavedEdit, type SavedEdit } from './record/saved-overlay';
import { OwnerDialog, SideDialog, SideOffDialog, StatusDialog } from './record/SideDialogs';
import { today, useWords } from './record/words';
import {
  SIDES,
  SIDE_PAGE,
  SIDE_ROUTE,
  nameOf,
  statusTone,
  tradeName,
  type CompanyFile,
  type CompanySummary,
  type Contact,
  type Contract,
  type ListEntry,
  type Note,
  type PartnerCard,
  type Reference,
  type Side,
  type SideFull,
} from '../types';
import { eventWords } from '../event-words';

export type PartnerRecordData = {
  me: Me;
  side: Side;
  tab: string;
  /** The Discussion filter the record opened with ('files' from the header's files count). */
  filter?: string;
  /** The Finance tab's imported-rows filter, from the address (?hideImported=1). */
  hideImported: boolean;
  /** The Finance tab's open saved view, from the address — '' for the plain view. */
  view: string;
  card: PartnerCard | null;
  refused: boolean;
  /** Why the record's read failed (a read stopped for time, no answer); null when it answered or was refused. */
  failure?: ReadFailure | null;
  org: OrgAnswer;
  notes: Note[];
  contracts: Contract[];
  history: HistoryRow[] | null;
  /** The Discussion's comments; null when they could not be read. */
  comments: RecordComments | null;
  /** The company's files (null when the read failed) and its Codes/Finance summary (same). */
  files: CompanyFile[] | null;
  summary: CompanySummary | null;
  /** The page read left the summary to the Codes / Finance tabs, which ask for it when opened (Landing 34). */
  summaryDeferred?: boolean;
  lists: {
    types: ListEntry[];
    tiers: ListEntry[];
    reasons: ListEntry[];
    roles: ListEntry[];
    activityTypes: ListEntry[];
    outcomes: ListEntry[];
    systems: ListEntry[];
    priorities: ListEntry[];
    /** The file kinds with their review flags (FIX-15) — read live, so the Files section asks for a review
     *  date exactly when the kind requires one. */
    fileKinds: ListEntry[];
  };
};

const TABS = ['overview', 'discussion', 'codes', 'finance', 'history', 'related'] as const;
/** The old tab address still lands on the right tab: ?tab=activity is the History. */
const TAB_ALIASES: Record<string, string> = { activity: 'history', comments: 'discussion' };
/** The header figures until the setting is read for everyone (its registry default — V95; see the PR's NEED). */
const FIGURES = ['last_activity', 'next_step', 'contracts', 'contacts', 'files'] as const;

/**
 * An organisation's record page (V95 template; V98, V146–V154): the trade name with its number, the sides as chips
 * with type and status, up to five figures, Log activity · Edit · Follow and the ⋯ door for the sides (on, off,
 * status, owner). Tabs Overview (notes and activities, the sides) · Discussion · Codes · Finance · History (the change
 * log with Undo, and the client-work notes — the old comment-kind notes are not listed here; new internal talk goes
 * in Discussion) · Related. The rail: each side's type, tier, owner, status and fields; identifiers; contacts with
 * roles; Direct references; contracts. Every figure is the database's; nothing is added up here.
 */
export function PartnerRecord({ data }: { data: PartnerRecordData }) {
  const t = useTranslations();
  const locale = useLocale() as 'en' | 'ar';
  const router = useRouter();
  const words = useWords();
  const { me, side, refused, org, notes, contracts, history, comments, files, summary, lists } = data;
  const tab = (TABS as readonly string[]).includes(TAB_ALIASES[data.tab] ?? data.tab)
    ? (TAB_ALIASES[data.tab] ?? data.tab)
    : 'overview';
  const discussionFilter =
    data.filter === 'files' || data.filter === 'questions' ? (data.filter as 'files' | 'questions') : undefined;
  // Landing 34: the re-read after a change is a transition (the top bar's own refetch shows while it is out), and it
  // tells the list that what it last drew is from before this change, so going back to it reads it again.
  const [, startRefresh] = useTransition();
  // …and the Codes / Finance tabs read their summary again (a change here may be one that moves money).
  const [changes, setChanges] = useState(0);
  const refresh = () => {
    setChanges((n) => n + 1);
    markPartnersChanged();
    startRefresh(() => router.refresh());
  };
  // What was just saved, laid over the card until the re-read confirms it (record/saved-overlay.ts): an edit's
  // accepted values, and what Archive / Unarchive said. Before, the record kept the card it was read with until the
  // re-read landed, so "unarchived" was toasted over a record still marked Archived, and a saved note stayed "+ Add".
  const [saved, setSaved] = useState<SavedEdit>(null);
  const [saidArchived, setSaidArchived] = useState<boolean | null>(null);
  if (data.card && savedEditLanded(data.card, saved)) setSaved(null);
  if (data.card && archiveLanded(data.card.archived_at, saidArchived)) setSaidArchived(null);
  const card = data.card ? withSavedEdit(data.card, saved) : null;
  // The Discussion tab's own count while it is open, so the tab's number follows an add or a delete at once.
  const [commentCount, setCommentCount] = useState<number | null>(null);
  // History shows the client-work notes only: comment-kind notes are internal talk, which lives in Discussion now.
  // The old comment-kind rows stay in the notes data, unmoved; they are simply not listed here any more.
  const historyNotes = notes.filter((n) => n.kind !== 'comment');
  const people = Object.fromEntries(org.people.map((p) => [p.id, avatarOf(p, locale)]));
  const personOf = (id: string | null | undefined) => (id ? org.people.find((p) => p.id === id) : undefined);
  const nameOfPerson = (id: string) => (personOf(id) ? personName(personOf(id)!, locale) : undefined);
  const contactName = (c: Contact) => (locale === 'ar' && c.name_ar ? c.name_ar : c.name_en);

  const [logging, setLogging] = useState(false);
  const [noting, setNoting] = useState(false);
  const [editing, setEditing] = useState(false);
  const [sideOn, setSideOn] = useState<Side | null>(null);
  const [sideEdit, setSideEdit] = useState<SideFull | null>(null);
  const [sideOff, setSideOff] = useState<Side | null>(null);
  const [statusFor, setStatusFor] = useState<Side | null>(null);
  const [ownerFor, setOwnerFor] = useState<Side | null>(null);
  const [addingId, setAddingId] = useState(false);
  const [removingId, setRemovingId] = useState<{ id: string; value: string } | null>(null);
  const [contact, setContact] = useState<Contact | null | 'new'>(null);
  const [removingContact, setRemovingContact] = useState<Contact | null>(null);
  const [reference, setReference] = useState<Reference | null | 'new'>(null);
  const [removingRef, setRemovingRef] = useState<Reference | null>(null);
  const [contract, setContract] = useState<Contract | null | 'new'>(null);
  const [removingContract, setRemovingContract] = useState<Contract | null>(null);
  const [removingPartner, setRemovingPartner] = useState(false);
  const watch = useWatch('partner', card?.id ?? null);

  if (!card) {
    const title = side === 'client' ? t('nav.clients') : t('nav.suppliers_partners');
    return (
      <PageFrame>
        <PageHeader crumbs={[{ label: title, href: SIDE_ROUTE[side] }]} title={t('entity.partner')} />
        {refused ? (
          <DataState kind="no-access" what={t('entity.partner')} message={t('partners.noAccess')} />
        ) : (
          // Landing 34: the failed record says what failed and why, and its Try again is seen to work (ReadFailed)
          <ReadFailed message={t('partners.read.record')} failure={data.failure} />
        )}
      </PageFrame>
    );
  }

  const sidesOn = card.sides.filter((s) => s.on);
  const sideOf = (k: Side) => card.sides.find((s) => s.side === k && s.on) ?? null;
  const archived = archivedShown(card.archived_at, saidArchived);
  /** The record-level Remove / Archive / Unarchive gate (partner.may_change, Landing 55): a side the record has on
   *  that the reader may write — Full on its page, or Own and its owner (or the extra "Edit someone else's work"). */
  const full = rule.mayChangeOrganisation(me, sidesOn);
  const canAssign = (k: Side) => me.capabilities.includes(`${SIDE_PAGE[k]}.assign`);
  const isOwner = (s: SideFull | null) => !!s && s.owner_id === me.person.id;
  // Every gate below is the database's own rule, so a button is offered only where its save is allowed. An archived
  // organisation takes no change at all until it is unarchived (partner.writable and partner.side_writable refuse it):
  // its write buttons are not offered, and a line under the header says why.
  /** One side's rows — contracts, references, status (partner.side_writable): Full on that side's page, or Own and
   *  its owner (or the extra "Edit someone else's work"). */
  const mayWriteSide = (k: Side) => !archived && rule.mayWriteSide(me, sideOf(k));
  const mayWrite = sidesOn.some((s) => mayWriteSide(s.side));
  /** The shared part — names, details, contacts, identifiers (partner.writable): who may change the organisation. A
   *  team member changes their own, never a colleague's (Landing 55). */
  const mayEdit = full && !archived;
  /** A side's type, tier and start, switching a side on or off (partner.side_set, partner.side_off). */
  const maySide = (k: Side) => !archived && rule.mayChangeSide(me, k, sidesOn);
  /** A note or a logged activity is the writer's own entry (partner.activity_log, core.note_add): Own or above on a
   *  side the record has on — it changes nothing of the organisation's. */
  const mayLog = !archived && rule.mayLogOn(me, sidesOn);
  /** A side's status: its owner, or someone who assigns on that side — on a side they may write (partner.side_status_set). */
  const mayStatus = (k: Side) => mayWriteSide(k) && (isOwner(sideOf(k)) || canAssign(k));
  /** A side's owner: someone who assigns on that side, on a side they may write (partner.side_owner_set). */
  const mayOwner = (k: Side) => mayWriteSide(k) && canAssign(k);
  /** The client's own credit limit (V589; api.credit_limit_set asks for both): the side is theirs to write, and they
   *  hold credit control. */
  const maySetCredit = mayWriteSide('client') && me.capabilities.includes('finance.credit_control');
  /** Anything behind the ⋯ menu (F110). A reader with none of these gets no More button at all — the menu would be
      empty, a blank white box. */
  const hasMoreActions = full || mayWrite || mayLog || SIDES.some((k) => maySide(k) || mayStatus(k) || mayOwner(k));
  const mayIdentify =
    mayEdit &&
    (me.capabilities.includes('clients.identify') || me.capabilities.includes('suppliers_partners.identify'));
  /** What an empty side field shows to a reader with no "+ Add" for it: a dash, never a bare label. */
  const none = <span className="text-muted">—</span>;
  const listName = (list: ListEntry[], key: string | null | undefined, byId = false) =>
    nameOf(
      list.find((x) => (byId ? x.id === key : x.key === key)),
      locale,
    );
  const base = SIDE_ROUTE[sideOf(side) ? side : (sidesOn[0]?.side ?? side)];
  const remove = (done: string, fn: string, ids: string[]) =>
    command(
      words(done),
      () => rpc(fn as 'contacts_remove', { p_ids: ids }) as Promise<{ request_id?: string | null } | null>,
      { after: refresh },
    );
  /** Archive / Unarchive are one request, one Undo; the record re-reads and shows (or drops) its Archived chip. */
  const archive = () =>
    command(
      words(t('partners.archivedDone', { name: tradeName(card, locale) })),
      () => rpc('partner_archive', { p_id: card.id }) as Promise<{ request_id?: string | null } | null>,
      {
        after: () => {
          setSaidArchived(true);
          refresh();
        },
        afterUndo: () => {
          setSaidArchived(false);
          refresh();
        },
      },
    );
  const unarchive = () =>
    command(
      words(t('partners.unarchivedDone', { name: tradeName(card, locale) })),
      () => rpc('partner_unarchive', { p_id: card.id }) as Promise<{ request_id?: string | null } | null>,
      {
        after: () => {
          setSaidArchived(false);
          refresh();
        },
        afterUndo: () => {
          setSaidArchived(true);
          refresh();
        },
      },
    );

  const figures: KeyFigure[] = FIGURES.map((k) => {
    switch (k) {
      case 'last_activity':
        return {
          key: k,
          label: t('partners.figures.last_activity'),
          empty: t('partners.figures.noActivity'),
          value: card.last_activity_on ? formatDate(card.last_activity_on, locale, { dateStyle: 'medium' }) : null,
        };
      case 'next_step': {
        // A next step in the past gets an overdue flag in plain words, so a
        // 1 Nov check no longer shows a past date with no warning on it.
        const overdue = !!card.next_step && card.next_step.on < today();
        const note = [card.next_step?.text, overdue ? t('status.overdue') : null].filter(Boolean).join(' · ');
        return {
          key: k,
          label: t('partners.figures.next_step'),
          empty: t('partners.figures.noNextStep'),
          value: card.next_step ? formatDate(card.next_step.on, locale, { dateStyle: 'medium' }) : null,
          note: note || undefined,
        };
      }
      case 'contracts':
        return { key: k, label: t('partners.figures.contracts'), value: String(card.counts.contracts) };
      case 'contacts':
        return { key: k, label: t('partners.figures.contacts'), value: String(card.contacts.length) };
      case 'files':
        // the header figure is the list on screen (D36(c)): the loaded files, falling back to the card's count
        // only when the list read failed — the card's count excludes logos, the list does not (F117)
        return { key: k, label: t('partners.figures.files'), value: String(files ? files.length : card.counts.files) };
    }
  });

  // V816: on a phone the row holds one action and the ⋯ — Log activity, or Remind me for a reader who may not log —
  // and the others stand behind the dots.
  const about = { entity: 'partner' as const, id: card.id, label: tradeName(card, locale) };
  const actions = (
    <>
      {mayLog ? (
        <Button variant="primary" icon={<Plus />} onClick={() => setLogging(true)} data-activity-log>
          {t('partners.activity.log')}
        </Button>
      ) : null}
      {mayEdit ? (
        <Button className="max-sm:hidden" onClick={() => setEditing(true)} data-partner-edit>
          {t('common.edit')}
        </Button>
      ) : null}
      {/* Follow up (V632 Stage 2, V282): a visible action, the one Capture sheet on this client, private to its author */}
      <FollowUpButton about={about} className={mayLog ? 'max-sm:hidden' : undefined} />
      {/* Watch and ⋯ stay together on one line when the actions wrap */}
      <span className="inline-flex shrink-0 items-center gap-2" data-partner-watch-more>
        <WatchButton watch={watch} className="max-sm:hidden" />
        {hasMoreActions || watch.on !== 'hidden' ? (
          <Menu>
            <MenuTrigger asChild>
              <Button
                aria-label={t('common.more')}
                className={hasMoreActions ? undefined : 'sm:hidden'}
                data-partner-more
              >
                ⋯
              </Button>
            </MenuTrigger>
            <MenuContent>
              {mayEdit ? (
                <MenuItem icon={<Pencil />} className="sm:hidden" onSelect={() => setEditing(true)} data-menu-edit>
                  {t('common.edit')}
                </MenuItem>
              ) : null}
              {mayLog ? (
                <MenuItem
                  icon={<AlarmClockPlus />}
                  className="sm:hidden"
                  onSelect={() => openQuickCapture({ about })}
                  data-menu-follow-up
                >
                  {t('record.followUp')}
                </MenuItem>
              ) : null}
              <WatchMenuItem watch={watch} />
              {hasMoreActions ? (
                <div className="sm:hidden">
                  <MenuSeparator />
                </div>
              ) : null}
              {SIDES.map((k) => {
                const s = sideOf(k);
                const label = t(`partners.side.${k}`);
                // A side with nothing behind it contributes no item at all (F110): not even its separator, so the
                // menu is never a list of separators for a reader who may do nothing here.
                if (!maySide(k) && !mayStatus(k) && !mayOwner(k)) return null;
                if (!s)
                  return maySide(k) ? (
                    <MenuItem key={k} onSelect={() => setSideOn(k)} data-side-on={k}>
                      {t('partners.sideDialog.switchOn', { side: label })}
                    </MenuItem>
                  ) : null;
                return (
                  <div key={k}>
                    {maySide(k) ? (
                      <MenuItem onSelect={() => setSideEdit(s)} data-side-edit={k}>
                        {t('partners.sideDialog.change', { side: label })}
                      </MenuItem>
                    ) : null}
                    {mayStatus(k) ? (
                      <MenuItem onSelect={() => setStatusFor(k)} data-status-set={k}>
                        {t('partners.statusDialog.action')} · {label}
                      </MenuItem>
                    ) : null}
                    {mayOwner(k) ? (
                      <MenuItem onSelect={() => setOwnerFor(k)} data-owner-set={k}>
                        {t('partners.ownerDialog.action')} · {label}
                      </MenuItem>
                    ) : null}
                    {maySide(k) && sidesOn.length > 1 ? (
                      <MenuItem onSelect={() => setSideOff(k)} data-side-off={k}>
                        {t('partners.sideDialog.switchOffAction', { side: label })}
                      </MenuItem>
                    ) : null}
                    <MenuSeparator />
                  </div>
                );
              })}
              {mayLog ? (
                <MenuItem onSelect={() => setNoting(true)} data-note-add>
                  {t('partners.note.add')}
                </MenuItem>
              ) : null}
              {full ? (
                <>
                  <MenuSeparator />
                  {archived ? (
                    <MenuItem onSelect={() => void unarchive()} data-partner-unarchive>
                      {t('partners.unarchivePartner')}
                    </MenuItem>
                  ) : (
                    <MenuItem onSelect={() => void archive()} data-partner-archive>
                      {t('partners.archivePartner')}
                    </MenuItem>
                  )}
                  <MenuItem onSelect={() => setRemovingPartner(true)} data-partner-remove>
                    {t('partners.remove')}
                  </MenuItem>
                </>
              ) : null}
            </MenuContent>
          </Menu>
        ) : null}
      </span>
    </>
  );

  const identifierGroups = (
    ['payments_client_id', 'discount_code', 'vat', 'cr', 'email', 'phone', 'name'] as const
  ).map((kind) => ({
    kind,
    rows: card.identifiers.filter((i) => i.kind === kind && (kind !== 'name' || i.subkind === 'alias')),
  }));
  // every kind with its "+ Add" for someone who may add one; for everyone else only the kinds that hold a value
  const shownIdentifierGroups = identifierGroups.filter((g) => mayIdentify || g.rows.length > 0);
  /** A contract's state in words with its tone — the database's own state (partner.contract_state), so "expiring"
   *  follows the setting the list's Contract expiring flag uses, never a number written here; an end-less contract
   *  says it is open-ended. The day count is worked out here only for a card read before the state was sent. */
  const contractState = (c: Contract): { label: string; tone: 'danger' | 'warning' | 'neutral' } => {
    const day = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Riyadh' });
    const status = c.status ?? (c.start_on > day ? 'not_started' : c.end_on && c.end_on < day ? 'expired' : 'active');
    if (status === 'not_started') return { label: t('partners.contract.state.not_started'), tone: 'neutral' };
    if (status === 'expired') return { label: t('partners.contract.state.expired'), tone: 'danger' };
    if (!c.end_on) return { label: t('partners.contract.state.open'), tone: 'neutral' };
    if (status === 'expiring') {
      const days = c.days_left ?? Math.round((Date.parse(c.end_on) - Date.parse(day)) / 86_400_000);
      return { label: t('partners.contract.state.expiring', { days }), tone: 'warning' };
    }
    return { label: t('partners.contract.state.active'), tone: 'neutral' };
  };

  const rail = (
    <>
      {SIDES.map((k) => {
        const s = sideOf(k);
        if (!s) return null;
        const owner = personOf(s.owner_id);
        return (
          <RailSection key={k} title={t(`partners.sides.${k}`)}>
            <RailField label={t('partners.columns.type')}>{listName(lists.types, s.type) || s.type}</RailField>
            <RailField
              label={t('partners.tier')}
              empty={!s.tier_id}
              add={
                maySide(k) ? (
                  <Button variant="link" size="xs" onClick={() => setSideEdit(s)}>
                    {t('common.addNew')}
                  </Button>
                ) : (
                  none
                )
              }
            >
              {listName(lists.tiers, s.tier_id, true)}
            </RailField>
            <RailField
              label={k === 'client' ? t('partners.accountManager') : t('partners.relationshipOwner')}
              empty={!owner}
              add={
                mayOwner(k) ? (
                  <Button variant="link" size="xs" onClick={() => setOwnerFor(k)}>
                    {t('common.addNew')}
                  </Button>
                ) : (
                  none
                )
              }
            >
              {owner ? (
                <PersonHover id={owner.id}>
                  <PersonChip person={avatarOf(owner, locale)} href={`/people/${owner.id}`} />
                </PersonHover>
              ) : null}
            </RailField>
            <RailField
              label={t('partners.columns.status')}
              empty={!s.status}
              add={
                mayStatus(k) ? (
                  <Button variant="link" size="xs" onClick={() => setStatusFor(k)}>
                    {t('common.addNew')}
                  </Button>
                ) : (
                  none
                )
              }
            >
              {s.status ? (
                <StatusChip tone={statusTone(s.status)}>{t(`partners.status.${s.status}`)}</StatusChip>
              ) : null}
            </RailField>
            <RailField label={t('partners.since')}>
              {s.since ? formatDate(s.since, locale, { dateStyle: 'medium' }) : '—'}
            </RailField>
            {/* a side's own fields by their names in the reader's language, a choice or a yes/no by its meaning —
                never the stored key (the card carries the definitions) */}
            {sideFieldRows(k, s.fields, card.side_fields, locale, { yes: t('common.yes'), no: t('common.no') }).map(
              (f) => (
                <RailField key={f.key} label={f.label}>
                  <span data-side-field={f.key}>{f.value}</span>
                </RailField>
              ),
            )}
            {k === 'client' ? (
              <CreditLimitField card={card} org={org} mayChange={maySetCredit} onDone={refresh} />
            ) : null}
          </RailSection>
        );
      })}
      <RailSection
        title={t('partners.identifier.title')}
        plain={!shownIdentifierGroups.length}
        footer={
          mayIdentify ? (
            <Button
              size="xs"
              variant="ghost"
              icon={<Plus />}
              onClick={() => setAddingId(true)}
              className="self-start"
              data-identifier-add
            >
              {t('partners.identifier.add')}
            </Button>
          ) : null
        }
      >
        {/* a reader who cannot add one sees the identifiers there are, not a column of empty labels */}
        {shownIdentifierGroups.length ? null : (
          <p className="text-sm text-muted" data-identifiers-none>
            {t('state.empty')}
          </p>
        )}
        {shownIdentifierGroups.map((g) => (
          <RailField
            key={g.kind}
            label={
              g.kind === 'payments_client_id' && side !== 'client'
                ? t('partners.identifier.kinds.supplier_id')
                : t(`partners.identifier.kinds.${g.kind}`)
            }
            empty={!g.rows.length}
            add={
              mayIdentify ? (
                <Button variant="link" size="xs" onClick={() => setAddingId(true)}>
                  {t('common.addNew')}
                </Button>
              ) : null
            }
          >
            <ul className="flex flex-col gap-1">
              {g.rows.map((i) => (
                <li key={i.id} className="flex items-center justify-between gap-2" data-identifier={i.id}>
                  <span className="font-data">
                    {/* a value keeps its own direction in Arabic: "+966 …" never reads "… 966+" */}
                    <bdi>{i.value}</bdi>
                    {i.subkind && g.kind !== 'name' ? (
                      <span className="text-xs text-muted">
                        {' · '}
                        {t(`partners.identifier.subkinds.${i.subkind}`)}
                      </span>
                    ) : null}
                  </span>
                  {mayIdentify ? (
                    <IconButton
                      label={t('partners.identifier.remove')}
                      // a remove opens its confirm at once, so it wears the remove mark, not the ⋯ of a menu
                      icon={<X />}
                      size="sm"
                      onClick={() => setRemovingId({ id: i.id, value: i.value })}
                      data-identifier-remove
                    />
                  ) : null}
                </li>
              ))}
            </ul>
          </RailField>
        ))}
      </RailSection>
      <RailSection title={t('partners.contact.title')} plain>
        {card.contacts.length ? (
          <ul className="flex flex-col gap-2">
            {card.contacts.map((c) => (
              <li key={c.id} className="flex items-start justify-between gap-2 text-sm" data-contact={c.id}>
                <span className="flex min-w-0 flex-col">
                  <span className="font-medium">
                    <bdi>{contactName(c)}</bdi>
                    {c.is_primary ? (
                      <StatusChip tone="info" className="ms-1.5">
                        {t('partners.contact.primary')}
                      </StatusChip>
                    ) : null}
                  </span>
                  <span className="text-xs text-muted">
                    {[listName(lists.roles, c.role_id, true), c.job_title].filter(Boolean).join(' · ')}
                  </span>
                  {/* one tap calls or writes (the 3-job phone test, V217): 44 px tall on a phone */}
                  {c.phone || c.email ? (
                    <span className="flex flex-wrap gap-x-3 text-sm">
                      {c.phone ? (
                        <a
                          href={`tel:${c.phone.replace(/[^\d+]/g, '')}`}
                          // a phone number reads left to right in Arabic too ("+966 55 …", not "… 55 966+")
                          dir="ltr"
                          className="inline-flex min-h-11 items-center font-data text-link sm:min-h-0"
                          data-contact-phone
                        >
                          {c.phone}
                        </a>
                      ) : null}
                      {c.email ? (
                        <a
                          href={`mailto:${c.email}`}
                          dir="ltr"
                          className="inline-flex min-h-11 items-center truncate text-link sm:min-h-0"
                          data-contact-email
                        >
                          {c.email}
                        </a>
                      ) : null}
                    </span>
                  ) : null}
                </span>
                {mayEdit ? (
                  <Menu>
                    <MenuTrigger asChild>
                      <IconButton label={t('common.more')} icon={<MoreHorizontal />} size="sm" data-contact-menu />
                    </MenuTrigger>
                    <MenuContent>
                      <MenuItem onSelect={() => setContact(c)}>{t('common.edit')}</MenuItem>
                      <MenuItem onSelect={() => setRemovingContact(c)}>{t('common.remove')}</MenuItem>
                    </MenuContent>
                  </Menu>
                ) : null}
              </li>
            ))}
          </ul>
        ) : mayEdit ? null : (
          <p className="text-sm text-muted">{t('state.empty')}</p>
        )}
        {mayEdit ? (
          <Button
            size="xs"
            variant="ghost"
            icon={<Plus />}
            onClick={() => setContact('new')}
            className="self-start"
            data-contact-add
          >
            {t('partners.contact.add')}
          </Button>
        ) : null}
      </RailSection>
      <RailSection title={t('partners.reference.title')} plain>
        {card.references.length ? (
          <ul className="flex flex-col gap-1.5">
            {card.references.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-2 text-sm" data-reference={r.id}>
                <span className="flex min-w-0 flex-col">
                  <span className="text-xs text-muted">
                    {locale === 'ar' && r.system_ar ? r.system_ar : r.system_en}
                    {r.side ? ` · ${t(`partners.side.${r.side}`)}` : ''}
                  </span>
                  {r.link ? (
                    <a
                      href={r.link}
                      target="_blank"
                      rel="noreferrer"
                      className="min-w-0 font-data text-link hover:underline"
                    >
                      <bdi className="block min-w-0 truncate">{r.value}</bdi>
                    </a>
                  ) : (
                    <bdi className="font-data">{r.value}</bdi>
                  )}
                </span>
                {(r.side ? mayWriteSide(r.side) : mayWrite) ? (
                  <Menu>
                    <MenuTrigger asChild>
                      <IconButton label={t('common.more')} icon={<MoreHorizontal />} size="sm" data-reference-menu />
                    </MenuTrigger>
                    <MenuContent>
                      <MenuItem onSelect={() => setReference(r)}>{t('common.edit')}</MenuItem>
                      <MenuItem onSelect={() => setRemovingRef(r)}>{t('common.remove')}</MenuItem>
                    </MenuContent>
                  </Menu>
                ) : null}
              </li>
            ))}
          </ul>
        ) : mayWrite ? null : (
          <p className="text-sm text-muted">{t('state.empty')}</p>
        )}
        {mayWrite ? (
          <Button
            size="xs"
            variant="ghost"
            icon={<Plus />}
            onClick={() => setReference('new')}
            className="self-start"
            data-reference-add
          >
            {t('partners.reference.add')}
          </Button>
        ) : null}
      </RailSection>
      <RailSection title={t('partners.contract.title')} plain>
        {contracts.length ? (
          <ul className="flex flex-col gap-2">
            {contracts.map((c) => (
              <li key={c.id} className="flex items-start justify-between gap-2 text-sm" data-contract={c.id}>
                <span className="flex min-w-0 flex-col">
                  <span className="font-medium">
                    <bdi>{c.title}</bdi>
                  </span>
                  <span className="text-xs text-muted">
                    {t(`partners.side.${c.side}`)} · {formatDate(c.start_on, locale, { dateStyle: 'medium' })}
                    {c.end_on ? ` – ${formatDate(c.end_on, locale, { dateStyle: 'medium' })}` : ''}
                  </span>
                  <StatusChip tone={contractState(c).tone} className="mt-1 w-fit" data-contract-state={c.status}>
                    {contractState(c).label}
                  </StatusChip>
                </span>
                {/* Edit and Remove on a side this reader may write (partner.side_writable) — a View-level owner
                    of the side gets no menu, as they get no Add */}
                {mayWriteSide(c.side) ? (
                  <Menu>
                    <MenuTrigger asChild>
                      <IconButton label={t('common.more')} icon={<MoreHorizontal />} size="sm" data-contract-menu />
                    </MenuTrigger>
                    <MenuContent>
                      <MenuItem onSelect={() => setContract(c)}>{t('common.edit')}</MenuItem>
                      <MenuItem onSelect={() => setRemovingContract(c)}>{t('common.remove')}</MenuItem>
                    </MenuContent>
                  </Menu>
                ) : null}
              </li>
            ))}
          </ul>
        ) : mayWrite ? null : (
          <p className="text-sm text-muted">{t('state.empty')}</p>
        )}
        {mayWrite ? (
          <Button
            size="xs"
            variant="ghost"
            icon={<Plus />}
            onClick={() => setContract('new')}
            className="self-start"
            data-contract-add
          >
            {t('partners.contract.add')}
          </Button>
        ) : null}
      </RailSection>
      <RailSection title={t('partners.details')}>
        <RailField label={t('partners.fields.number')}>
          <span className="font-data">{card.number}</span>
        </RailField>
        {(
          [
            ['officialNameEn', card.official_name_en],
            ['officialNameAr', card.official_name_ar],
            ['website', card.website],
            ['city', card.city],
            ['country', card.country],
            ['address', card.address],
            ['clientSince', card.client_since ? formatDate(card.client_since, locale, { dateStyle: 'medium' }) : null],
            ['notes', card.notes],
          ] as const
        )
          // An empty field shows only to someone who can fill it (its "+ Add"); for everyone else it is left out, not
          // drawn as a bare label. Client since is the organisation's date as a client (the Finance figures count
          // new clients by it), so it is never relabelled as a supplier's date, and it is not offered on an
          // organisation without its Partner side (the Supplier side's own start is its side's Since).
          .filter(([k, v]) => (v ? true : mayEdit && (k !== 'clientSince' || !!sideOf('client'))))
          .map(([k, v]) => (
            <RailField
              key={k}
              label={t(`partners.fields.${k}`)}
              empty={!v}
              add={
                <Button variant="link" size="xs" onClick={() => setEditing(true)}>
                  {t('common.addNew')}
                </Button>
              }
            >
              {k === 'website' && v ? (
                <a href={v} target="_blank" rel="noreferrer" className="break-all text-link hover:underline">
                  {v}
                </a>
              ) : (
                v
              )}
            </RailField>
          ))}
        {card.priority_id || mayEdit ? (
          <RailField
            label={t('partners.priority')}
            empty={!card.priority_id}
            add={
              <Button variant="link" size="xs" onClick={() => setEditing(true)}>
                {t('common.addNew')}
              </Button>
            }
          >
            {listName(lists.priorities, card.priority_id, true)}
          </RailField>
        ) : null}
      </RailSection>
    </>
  );

  const noteLine = (n: Note): ReactNode => {
    const who = personOf(n.author_id);
    const head =
      eventWords(n.event, t) ??
      (n.kind === 'activity'
        ? [
            locale === 'ar' && n.type_ar ? n.type_ar : n.type_en,
            locale === 'ar' && n.outcome_ar ? n.outcome_ar : n.outcome_en,
          ]
            .filter(Boolean)
            .join(' · ')
        : t(`partners.note.kinds.${n.kind}`));
    return (
      <li
        key={n.id}
        className="flex gap-3 py-3"
        data-note={n.id}
        data-note-kind={n.kind}
        data-note-event={n.event?.type}
      >
        <span className="mt-1 size-2 shrink-0 rounded-pill bg-border-strong" aria-hidden="true" />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-medium">{head}</span>
            <span className="font-data text-xs text-muted">
              {formatDate(n.happened_on, locale, { dateStyle: 'medium' })}
            </span>
            {n.logged_late ? <StatusChip tone="warning">{t('partners.activity.loggedLate')}</StatusChip> : null}
            {who ? (
              <span className="text-xs text-muted">{t('partners.activity.by', { name: personName(who, locale) })}</span>
            ) : null}
            {n.from_note ? <FromNoteChip note={n.from_note} /> : null}
          </span>
          {n.body ? (
            <span className="whitespace-pre-wrap text-sm">{n.body}</span>
          ) : n.kind === 'activity' ? (
            <span className="text-sm text-muted">{t('partners.activity.noMessage')}</span>
          ) : null}
          {n.next_step ? (
            <span className="text-sm text-muted">
              {t('partners.activity.nextStep')}: {n.next_step}
              {n.next_step_on ? ` · ${formatDate(n.next_step_on, locale, { dateStyle: 'medium' })}` : ''}
            </span>
          ) : null}
        </span>
      </li>
    );
  };

  return (
    <>
      <RecordPage
        crumbs={[{ label: side === 'client' ? t('nav.clients') : t('nav.suppliers_partners'), href: SIDE_ROUTE[side] }]}
        back={{ href: SIDE_ROUTE[side], label: t('record.back') }}
        avatar={<PartnerLogo name={card.trade_name_en} size="xl" />}
        title={<bdi>{tradeName(card, locale)}</bdi>}
        // the name in the other language beside the number — only when there is one: an organisation with no Arabic
        // name is titled in English in Arabic too, and repeated its own title under it
        subtitle={[card.number, locale === 'ar' ? card.trade_name_ar && card.trade_name_en : card.trade_name_ar]
          .filter(Boolean)
          .join(' · ')}
        chips={
          <>
            {sidesOn.map((s) => (
              <StatusChip key={s.side} tone={statusTone(s.status)}>
                {t(`partners.side.${s.side}`)} · {listName(lists.types, s.type) || s.type}
                {s.status ? ` · ${t(`partners.status.${s.status}`)}` : ''}
              </StatusChip>
            ))}
            {card.key_partner ? <StatusChip tone="info">{t('partners.keyPartner')}</StatusChip> : null}
            {card.flags.map((f) => (
              <StatusChip key={f} tone={f === 'stale' ? 'warning' : 'info'}>
                {t(`partners.flags.${f}`)}
              </StatusChip>
            ))}
            {archived ? (
              // the mark sits on a span of its own: StatusChip passes no data-* on to the page
              <span className="inline-flex" data-partner-archived-chip>
                <StatusChip tone="neutral">{t('partners.archived')}</StatusChip>
              </span>
            ) : null}
            <FollowUpChips entity="partner" id={card.id} />
            <RecordHeaderCounts
              comments={commentCount ?? comments?.comments.length ?? null}
              files={files?.length ?? null}
              href={(f) => `${base}/${card.id}?tab=discussion${f === 'files' ? '&filter=files' : ''}`}
            />
          </>
        }
        figures={figures}
        actions={actions}
        tabs={TABS.map((k) => ({
          key: k,
          label: t(`partners.tabs.${k}`),
          // The History tab shows notes plus the change log, so its count
          // must count both, not only the change log (it said 1, listed 5).
          count:
            k === 'history' && history
              ? historyNotes.length + history.length
              : k === 'discussion'
                ? (commentCount ?? comments?.comments.length ?? undefined)
                : k === 'codes'
                  ? card.identifiers.filter((i) => i.kind === 'discount_code').length
                  : undefined,
        }))}
        tab={tab}
        tabHref={(k) => `${base}/${card.id}?tab=${k}`}
        // six sections: one row that scrolls sideways inside itself on a phone, never two rows (Landing 34)
        tabsOneRow
        words={{ tabs: t('record.tabs'), notMeasured: t('common.notMeasured') }}
      >
        {/* An archived organisation takes no change until it is unarchived: its write buttons are not offered, and this
            line says why — with the Unarchive itself for someone who may do it. */}
        {archived ? (
          <div
            className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-border bg-surface px-4 py-3 text-sm"
            role="status"
            data-partner-archived-note
          >
            <span>{t('partners.archivedNote')}</span>
            {full ? (
              <Button size="sm" variant="link" onClick={() => void unarchive()} data-partner-unarchive-inline>
                {t('partners.unarchivePartner')}
              </Button>
            ) : null}
          </div>
        ) : null}
        {tab === 'overview' ? (
          <>
            <section className="flex flex-col gap-6 rounded-lg border border-border bg-raised p-5" data-partner-details>
              {rail}
            </section>
            <FilesSection
              partnerId={card.id}
              // Landing 66 (F-07): the heading names the side this record is open on — "Supplier files" under
              // Suppliers, never "Partner files" there
              side={sideOf(side) ? side : (sidesOn[0]?.side ?? side)}
              files={files}
              mayWrite={mayWrite}
              onDone={refresh}
              fileKinds={lists.fileKinds}
              // the card carries how many of the partner's files this reader cannot see (F-B6-02): the
              // section says so when its list is empty, instead of "No files yet".
              hiddenFiles={card.counts.files_hidden}
            />
          </>
        ) : null}
        {tab === 'discussion' ? (
          comments ? (
            <Comments
              entity="partner"
              id={card.id}
              data={comments}
              locale={locale}
              personName={nameOfPerson(me.person.id) ?? ''}
              people={org.people.map((p) => ({ id: p.id, name: personName(p, locale) }))}
              label={t('partners.tabs.discussion')}
              onCount={setCommentCount}
              files={files}
              onFilesRetry={refresh}
              initialFilter={discussionFilter}
            />
          ) : (
            <DataState
              kind="failed"
              message={t('state.failed', { what: t('partners.tabs.discussion') })}
              onRetry={refresh}
              retryLabel={t('common.tryAgain')}
            />
          )
        ) : null}
        {/* Codes and Finance read their own summary, when opened (record/SummaryTabs.tsx); nothing else waits on it */}
        <SummaryTabs
          tab={tab}
          card={card}
          deferred={data.summaryDeferred === true}
          initial={summary}
          stamp={changes}
          onPageRetry={refresh}
          side={side}
          hideImported={data.hideImported}
          view={data.view}
          contracts={contracts}
        />
        {tab === 'history' ? (
          <>
            <section className="rounded-lg border border-border bg-raised px-5 py-2" data-partner-notes>
              <div className="flex items-center justify-between gap-3 border-b border-border py-2.5">
                <h2 className="text-base font-semibold">{t('partners.activity.timeline')}</h2>
                {mayLog ? (
                  <span className="flex gap-2">
                    <Button size="sm" onClick={() => setNoting(true)} data-note-add-inline>
                      {t('partners.note.add')}
                    </Button>
                    <Button size="sm" variant="primary" icon={<Plus />} onClick={() => setLogging(true)}>
                      {t('partners.activity.log')}
                    </Button>
                  </span>
                ) : null}
              </div>
              {historyNotes.length ? (
                <ul className="divide-y divide-border">{historyNotes.map(noteLine)}</ul>
              ) : (
                <DataState kind="empty" message={t('partners.activity.none')} />
              )}
            </section>
            {history ? (
              <ActivityTimeline
                rows={history}
                people={people}
                onChanged={refresh}
                describe={(field, v) => {
                  // a lookup id in words, never the id itself: the priority's name for its id (F119, D36(a))
                  if (field === 'priority_id' && typeof v === 'string' && v) {
                    return listName(lists.priorities, v, true) || null;
                  }
                  return null;
                }}
                entityWords={{
                  partner: side === 'client' ? t('partners.side.client') : t('partners.side.supplier_partner'),
                }}
              />
            ) : (
              <DataState kind="no-access" what={t('partners.tabs.history')} message={t('record.lockedPartner')} />
            )}
          </>
        ) : null}
        {tab === 'related' ? (
          <section className="rounded-lg border border-border bg-raised p-5" data-partner-related-tasks>
            {/* the tasks on this organisation the reader may see (the card's D5 list, open first — at most 20) */}
            <h2 className="mb-2 text-base font-semibold">{t('partners.related.tasks')}</h2>
            {card.tasks?.length ? (
              <ul className="divide-y divide-border text-sm">
                {card.tasks.map((task) => {
                  const owner = personOf(task.owner_id);
                  const overdue = !task.closed_at && !!task.due_on && task.due_on < today();
                  return (
                    <li key={task.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5" data-related-task>
                      <span className="font-data text-xs text-muted">{task.number}</span>
                      <Link
                        href={`/tasks/${task.id}`}
                        className="inline-flex min-h-11 min-w-0 items-center font-medium text-link hover:underline sm:min-h-0"
                      >
                        <bdi className="truncate">{task.title}</bdi>
                      </Link>
                      {task.closed_at ? <StatusChip tone="success">{t('status.done')}</StatusChip> : null}
                      {overdue ? <StatusChip tone="warning">{t('status.overdue')}</StatusChip> : null}
                      {task.due_on ? (
                        <span className="font-data text-xs text-muted">
                          {t('partners.related.due', {
                            date: formatDate(task.due_on, locale, { dateStyle: 'medium' }),
                          })}
                        </span>
                      ) : null}
                      {owner ? <PersonChip person={avatarOf(owner, locale)} href={`/people/${owner.id}`} /> : null}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <DataState kind="empty" message={t('partners.related.tasksNone')} />
            )}
          </section>
        ) : null}
        {/* the achievements logged with this organisation: their own read, asked when Related is opened
            (record/PartnerAchievements.tsx) — never an amount beside them (an achievement's value is not revenue) */}
        <PartnerAchievements tab={tab} partnerId={card.id} stamp={changes} people={org.people} />
        {tab === 'related' ? (
          <section className="rounded-lg border border-border bg-raised p-5" data-partner-related>
            {sidesOn.map((s) => (
              <div key={s.side} className="mb-4" data-side-history={s.side}>
                <h3 className="mb-2 text-sm font-semibold">
                  {t(`partners.sides.${s.side}`)} · {t('partners.statusDialog.history')}
                </h3>
                {s.status_history.length ? (
                  <ul className="divide-y divide-border text-sm">
                    {s.status_history.map((h) => (
                      <li key={h.id} className="flex flex-wrap items-center gap-2 py-2">
                        <StatusChip tone={statusTone(h.status)}>{t(`partners.status.${h.status}`)}</StatusChip>
                        <span className="font-data text-xs text-muted">
                          {formatDate(h.effective_on, locale, { dateStyle: 'medium' })}
                        </span>
                        {h.reason_id ? (
                          <span className="text-muted">{listName(lists.reasons, h.reason_id, true)}</span>
                        ) : null}
                        {h.note ? <span className="text-muted">{h.note}</span> : null}
                        {personOf(h.set_by) ? (
                          <span className="text-xs text-muted">
                            {t('partners.activity.by', { name: personName(personOf(h.set_by)!, locale) })}
                          </span>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <DataState kind="empty" message={t('state.empty')} />
                )}
                <h3 className="mb-2 mt-4 text-sm font-semibold">
                  {t(`partners.sides.${s.side}`)} · {t('partners.ownerDialog.history')}
                </h3>
                {s.owners.length ? (
                  <ul className="divide-y divide-border text-sm">
                    {s.owners.map((o) => (
                      <li key={o.id} className="flex flex-wrap items-center gap-2 py-2">
                        {personOf(o.person_id) ? (
                          <PersonChip
                            person={avatarOf(personOf(o.person_id)!, locale)}
                            href={`/people/${o.person_id}`}
                          />
                        ) : null}
                        <span className="font-data text-xs text-muted">
                          {formatDate(o.from, locale, { dateStyle: 'medium' })}
                          {o.to ? ` – ${formatDate(o.to, locale, { dateStyle: 'medium' })}` : ''}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <DataState kind="empty" message={t('state.empty')} />
                )}
              </div>
            ))}
          </section>
        ) : null}
      </RecordPage>

      <LogActivityDialog
        open={logging}
        onOpenChange={setLogging}
        partnerId={card.id}
        types={lists.activityTypes}
        outcomes={lists.outcomes}
        onDone={refresh}
        partnerName={tradeName(card, locale)}
      />
      <AddNoteDialog open={noting} onOpenChange={setNoting} partnerId={card.id} onDone={refresh} />
      <EditPartnerDialog
        open={editing}
        onOpenChange={setEditing}
        card={card}
        priorities={lists.priorities}
        nameOfPerson={nameOfPerson}
        clientOn={!!sideOf('client')}
        onDone={(done) => {
          setSaved(done ?? null);
          refresh();
        }}
      />
      {sideOn ? (
        <SideDialog
          open
          onOpenChange={(o) => !o && setSideOn(null)}
          partnerId={card.id}
          side={sideOn}
          current={null}
          me={me}
          org={org}
          types={lists.types.filter((x) => x.side === sideOn)}
          tiers={lists.tiers.filter((x) => x.side === sideOn)}
          onDone={refresh}
        />
      ) : null}
      {sideEdit ? (
        <SideDialog
          open
          onOpenChange={(o) => !o && setSideEdit(null)}
          partnerId={card.id}
          side={sideEdit.side}
          current={sideEdit}
          me={me}
          org={org}
          types={lists.types.filter((x) => x.side === sideEdit.side)}
          tiers={lists.tiers.filter((x) => x.side === sideEdit.side)}
          onDone={refresh}
        />
      ) : null}
      {sideOff ? (
        <SideOffDialog
          open
          onOpenChange={(o) => !o && setSideOff(null)}
          partnerId={card.id}
          side={sideOff}
          onDone={refresh}
        />
      ) : null}
      {statusFor ? (
        <StatusDialog
          open
          onOpenChange={(o) => !o && setStatusFor(null)}
          partnerId={card.id}
          side={statusFor}
          current={sideOf(statusFor)?.status ?? null}
          reasons={lists.reasons}
          onDone={refresh}
        />
      ) : null}
      {ownerFor ? (
        <OwnerDialog
          open
          onOpenChange={(o) => !o && setOwnerFor(null)}
          partnerId={card.id}
          side={ownerFor}
          current={sideOf(ownerFor)?.owner_id ?? null}
          org={org}
          onDone={refresh}
        />
      ) : null}
      <IdentifierDialog
        open={addingId}
        onOpenChange={setAddingId}
        partnerId={card.id}
        clientOn={!!sideOf('client')}
        org={org}
        onDone={refresh}
      />
      <ReasonDialog
        open={removingId !== null}
        onOpenChange={(o) => !o && setRemovingId(null)}
        title={t('partners.identifier.removeTitle', { value: removingId?.value ?? '' })}
        destructive
        onSave={async (reason) => {
          const id = removingId!.id;
          setRemovingId(null);
          await command(
            words(t('partners.identifier.removed')),
            () =>
              rpc('identifier_remove', { p_id: id, p_reason: reason }) as Promise<{
                request_id?: string | null;
              } | null>,
            { after: refresh },
          );
        }}
        words={{
          reason: t('common.reason'),
          save: t('common.remove'),
          cancel: t('common.cancel'),
          reasonRequired: t('settings.form.reasonRequired'),
        }}
      />
      <ReasonDialog
        open={removingPartner}
        onOpenChange={(o) => !o && setRemovingPartner(false)}
        title={t('partners.removeTitle', { name: tradeName(card, locale) })}
        destructive
        onSave={async (reason) => {
          setRemovingPartner(false);
          // The record stays open with the Undo in place (D22): the re-read renders the record's "not there" state.
          await command(
            words(t('partners.removed', { name: tradeName(card, locale) })),
            () =>
              rpc('partner_remove', { p_id: card.id, p_reason: reason }) as Promise<{
                request_id?: string | null;
              } | null>,
            { after: refresh },
          );
        }}
        words={{
          reason: t('common.reason'),
          save: t('common.remove'),
          cancel: t('common.cancel'),
          reasonRequired: t('settings.form.reasonRequired'),
        }}
      />
      {contact !== null ? (
        <ContactDialog
          open
          onOpenChange={(o) => !o && setContact(null)}
          partnerId={card.id}
          current={contact === 'new' ? null : contact}
          roles={lists.roles}
          onDone={refresh}
        />
      ) : null}
      <Confirm
        open={removingContact !== null}
        onOpenChange={(o) => !o && setRemovingContact(null)}
        // the contact by the name the reader reads it by, as the list above shows it
        title={t('partners.contact.removeTitle', { name: removingContact ? contactName(removingContact) : '' })}
        // Landing 66 (F-04): removing the primary contact says what follows — the organisation keeps a primary
        // contact, the one added first among those that stay (the database's rule, partner.contacts_remove)
        body={
          removingContact && removesPrimary(card.contacts, removingContact)
            ? t('partners.contact.removePrimaryBody', { name: contactName(removingContact) })
            : t('confirm.body', { item: removingContact ? contactName(removingContact) : '' })
        }
        cancelLabel={t('common.cancel')}
        confirmLabel={t('common.remove')}
        onConfirm={async () => {
          const c = removingContact!;
          setRemovingContact(null);
          await remove(t('partners.contact.removed', { name: contactName(c) }), 'contacts_remove', [c.id]);
        }}
      />
      {reference !== null ? (
        <ReferenceDialog
          open
          onOpenChange={(o) => !o && setReference(null)}
          partnerId={card.id}
          current={reference === 'new' ? null : reference}
          systems={lists.systems}
          // a new reference goes on a side this reader may write, or is shared by all
          sidesOn={sidesOn.filter((s) => mayWriteSide(s.side)).map((s) => s.side)}
          onDone={refresh}
        />
      ) : null}
      <Confirm
        open={removingRef !== null}
        onOpenChange={(o) => !o && setRemovingRef(null)}
        title={t('partners.reference.removeTitle', { value: removingRef?.value ?? '' })}
        body={t('confirm.body', { item: removingRef?.value ?? '' })}
        cancelLabel={t('common.cancel')}
        confirmLabel={t('common.remove')}
        onConfirm={async () => {
          const r = removingRef!;
          setRemovingRef(null);
          await remove(t('partners.reference.removed'), 'references_remove', [r.id]);
        }}
      />
      {contract !== null ? (
        <ContractDialog
          open
          onOpenChange={(o) => !o && setContract(null)}
          partnerId={card.id}
          current={contract === 'new' ? null : contract}
          // a new contract goes on a side this reader may write (partner.side_writable) — never offered a side the
          // save would refuse
          sidesOn={sidesOn.filter((s) => mayWriteSide(s.side))}
          onDone={refresh}
        />
      ) : null}
      <Confirm
        open={removingContract !== null}
        onOpenChange={(o) => !o && setRemovingContract(null)}
        title={t('partners.contract.removeTitle', { title: removingContract?.title ?? '' })}
        body={t('confirm.body', { item: removingContract?.title ?? '' })}
        cancelLabel={t('common.cancel')}
        confirmLabel={t('common.remove')}
        onConfirm={async () => {
          const c = removingContract!;
          setRemovingContract(null);
          await remove(t('partners.contract.removed', { title: c.title }), 'contracts_remove', [c.id]);
        }}
      />
    </>
  );
}
