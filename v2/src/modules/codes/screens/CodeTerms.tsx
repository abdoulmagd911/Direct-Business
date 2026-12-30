'use client';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useState } from 'react';
import { command } from '@/core/commands/command';
import { rpc } from '@/core/db/rpc';
import { formatDate } from '@/core/i18n/format';
import { today, useWords } from '@/modules/partners/screens/record/words';
import { nameOf, type ListEntry } from '@/modules/partners/types';
import { Button } from '@/ui/Button';
import { Checkbox } from '@/ui/Checkbox';
import { DatePicker } from '@/ui/DatePicker';
import { Dialog } from '@/ui/Dialog';
import { Field } from '@/ui/Field';
import { Input, Textarea } from '@/ui/Input';
import { Select } from '@/ui/Select';
import type { CodeDetail, CodeTerms } from '../types';

/** What a code covers and gives, as a form holds it: no service (or channel) picked means all of them (V471). */
export type TermsDraft = { services: string[]; channels: string[]; fee: string; approver: string };
export const NO_TERMS: TermsDraft = { services: [], channels: [], fee: '', approver: '' };

/** The typed percent, 0 to 100 with up to two decimals; null for anything else. */
export function percentOf(typed: string): number | null {
  const s = typed
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .trim()
    .replace(/[%٪]$/, '')
    .replace('٫', '.')
    .trim();
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(s)) return null;
  const n = Number(s);
  return n <= 100 ? n : null;
}

/** Terms are typed in full or not at all: a scope or a discount goes with the other and with who approved it (V65). */
export const termsState = (d: TermsDraft): 'none' | 'partial' | 'ready' =>
  !d.services.length && !d.channels.length && !d.fee.trim() && !d.approver
    ? 'none'
    : percentOf(d.fee) !== null && d.approver
      ? 'ready'
      : 'partial';

type Lists = { services: ListEntry[]; channels: ListEntry[] };

/** The services and channels a scope is picked from, read when a form that needs them opens; null until then. */
export function useCodeLists(wanted: boolean): { lists: Lists | null; failed: boolean; again: () => void } {
  const [lists, setLists] = useState<Lists | null>(null);
  const [failed, setFailed] = useState(false);
  const [turn, setTurn] = useState(0);
  const need = wanted && !lists;
  useEffect(() => {
    if (!need) return;
    let live = true;
    const list = (p_list: string) => rpc('list', { p_list }, { retry: true }) as unknown as Promise<ListEntry[]>;
    Promise.all([list('service'), list('code_channel')]).then(
      ([services, channels]) => {
        if (!live) return;
        setLists({ services, channels });
        setFailed(false);
      },
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [need, turn]);
  return { lists, failed, again: () => setTurn((n) => n + 1) };
}

/** One scope: "All …" ticked while nothing is picked, then each entry of the list. */
function ScopePicks({
  label,
  all,
  entries,
  picked,
  onChange,
  name,
}: {
  label: string;
  all: string;
  entries: { id: string; name_en: string; name_ar: string | null }[];
  picked: string[];
  onChange: (ids: string[]) => void;
  name: 'services' | 'channels';
}) {
  const locale = useLocale() as 'en' | 'ar';
  const base = useId();
  const row = (id: string, text: string, checked: boolean, set: (v: boolean) => void) => (
    <span key={id} className="flex min-w-0 items-center gap-1 sm:gap-2" data-code-pick={id}>
      <Checkbox id={`${base}-${id}`} label={text} checked={checked} onCheckedChange={set} />
      <label htmlFor={`${base}-${id}`} className="min-w-0 text-sm [overflow-wrap:anywhere]">
        {text}
      </label>
    </span>
  );
  return (
    <div role="group" aria-label={label} className="flex flex-col gap-1.5" data-code-scope={name}>
      <span className="text-sm font-medium leading-[18px] text-strong">{label}</span>
      <div className="grid grid-cols-2 gap-x-4 sm:gap-y-2">
        {row('all', all, picked.length === 0, () => onChange([]))}
        {entries.map((e) =>
          row(e.id, nameOf(e, locale), picked.includes(e.id), (v) =>
            onChange(v ? [...picked, e.id] : picked.filter((x) => x !== e.id)),
          ),
        )}
      </div>
    </div>
  );
}

/** A code's services, channels, discount and who approved it: the same fields where a code is added and changed. */
export function CodeTermsFields({
  value,
  onChange,
  lists,
  failed,
  onAgain,
  people,
  kept = [],
}: {
  value: TermsDraft;
  onChange: (v: TermsDraft) => void;
  lists: Lists | null;
  failed: boolean;
  onAgain: () => void;
  people: { id: string; name: string }[];
  /** Entries the code already names that a list no longer offers (archived since): kept, and shown to be taken off. */
  kept?: { id: string; name_en: string; name_ar: string | null }[];
}) {
  const t = useTranslations('pages.codes.terms');
  const tc = useTranslations('common');
  const badFee = !!value.fee.trim() && percentOf(value.fee) === null;
  const withKept = (entries: ListEntry[], ids: string[]) => [
    ...entries,
    ...kept.filter((k) => ids.includes(k.id) && !entries.some((e) => e.id === k.id)),
  ];
  return (
    <div className="flex flex-col gap-4" data-code-terms-fields>
      {lists ? (
        <>
          <ScopePicks
            name="services"
            label={t('services')}
            all={t('allServices')}
            entries={withKept(lists.services, value.services)}
            picked={value.services}
            onChange={(services) => onChange({ ...value, services })}
          />
          <ScopePicks
            name="channels"
            label={t('channels')}
            all={t('allChannels')}
            entries={withKept(lists.channels, value.channels)}
            picked={value.channels}
            onChange={(channels) => onChange({ ...value, channels })}
          />
        </>
      ) : failed ? (
        <p role="alert" className="flex flex-wrap items-center gap-2 text-sm text-danger" data-code-lists-failed>
          {t('listsFailed')}
          <Button size="sm" onClick={onAgain}>
            {tc('tryAgain')}
          </Button>
        </p>
      ) : (
        <p className="text-sm text-muted">{tc('loading')}</p>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Field label={t('fee')} error={badFee ? t('feeInvalid') : undefined}>
          {(p) => (
            <Input
              {...p}
              inputMode="decimal"
              autoComplete="off"
              dir="ltr"
              value={value.fee}
              onChange={(e) => onChange({ ...value, fee: e.target.value })}
              className="font-data tabular"
            />
          )}
        </Field>
        <Field label={t('approver')}>
          {(p) => (
            <Select
              {...p}
              value={value.approver}
              onValueChange={(approver) => onChange({ ...value, approver })}
              options={people.map((x) => ({ value: x.id, label: x.name }))}
            />
          )}
        </Field>
      </div>
    </div>
  );
}

/**
 * A last day that is already behind takes days the code covered away from it: an invoice of those days that is matched
 * to the partner by this code alone stops counting under the partner (V28), so the window says it (V782).
 */
export const endsInThePast = (day: string, was: string | null, now: string) =>
  !!day && day < now && (was === null || day < was);

const FACT = 'text-xs leading-4 text-muted';

/**
 * A code's terms on its page (V65, V471): the services and channels it covers, its discount, from when and who approved
 * it. A change is a new set of terms from a day, so what the code gave before stays on record.
 */
export function CodeTermsCard({
  detail,
  people,
  mayChange,
  onDone,
  card,
  title,
}: {
  detail: CodeDetail;
  people: Record<string, string>;
  mayChange: boolean;
  onDone: () => void;
  /** The page's own card and title classes. */
  card: string;
  title: string;
}) {
  const t = useTranslations('pages.codes.terms');
  const locale = useLocale() as 'en' | 'ar';
  const [open, setOpen] = useState<'terms' | 'end' | null>(null);
  const terms = detail.terms ?? [];
  const day = (d: string) => formatDate(`${d}T12:00:00Z`, locale, { dateStyle: 'medium' });
  const names = (list: CodeTerms['services'], all: string) =>
    list.length ? list.map((x) => nameOf(x, locale)).join(locale === 'ar' ? '، ' : ', ') : all;
  const shown: (CodeTerms | null)[] = terms.length ? terms : [null];
  return (
    <section className={card} data-code-terms>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
        <h2 className={title}>{t('title')}</h2>
        {mayChange ? (
          <span className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => setOpen('end')} data-code-end>
              {t('end')}
            </Button>
            <Button size="sm" onClick={() => setOpen('terms')} data-code-terms-change>
              {t('change')}
            </Button>
          </span>
        ) : null}
      </div>
      <ul className="divide-y divide-border">
        {shown.map((x) => (
          <li
            key={x?.id ?? 'none'}
            className="grid grid-cols-2 gap-x-4 gap-y-3 px-4 py-3 @3xl:grid-cols-4"
            data-code-terms-row={x?.id ?? 'none'}
          >
            <span className="col-span-2 flex min-w-0 flex-col @3xl:col-span-1">
              <span className={FACT}>{t('services')}</span>
              <span className="text-sm text-text [overflow-wrap:anywhere]" data-code-terms-services>
                {names(x?.services ?? [], t('allServices'))}
              </span>
            </span>
            <span className="col-span-2 flex min-w-0 flex-col @3xl:col-span-1">
              <span className={FACT}>{t('channels')}</span>
              <span className="text-sm text-text [overflow-wrap:anywhere]" data-code-terms-channels>
                {names(x?.channels ?? [], t('allChannels'))}
              </span>
            </span>
            <span className="flex min-w-0 flex-col">
              <span className={FACT}>{t('fee')}</span>
              <bdi className="self-start font-data text-sm tabular text-text">
                {x ? `${Number(x.fee_percent)}%` : '—'}
              </bdi>
            </span>
            <span className="flex min-w-0 flex-col">
              <span className={FACT}>{t('from')}</span>
              <span className="text-sm text-text">{x ? day(x.effective_from) : '—'}</span>
              {x && people[x.approved_by] ? (
                <span className="text-xs text-muted [overflow-wrap:anywhere]">
                  {t('approvedBy', { name: people[x.approved_by]! })}
                </span>
              ) : null}
            </span>
          </li>
        ))}
      </ul>
      {mayChange ? (
        <>
          <TermsDialog
            open={open === 'terms'}
            onOpenChange={(o) => setOpen(o ? 'terms' : null)}
            detail={detail}
            people={people}
            onDone={onDone}
          />
          <EndDialog
            open={open === 'end'}
            onOpenChange={(o) => setOpen(o ? 'end' : null)}
            detail={detail}
            onDone={onDone}
          />
        </>
      ) : null}
    </section>
  );
}

/** New terms from a day, starting from the latest ones; countries and volume steps already on them are kept. */
function TermsDialog({
  open,
  onOpenChange,
  detail,
  people,
  onDone,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  detail: CodeDetail;
  people: Record<string, string>;
  onDone: () => void;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const words = useWords();
  const last = detail.terms?.[0];
  const start = (): TermsDraft => ({
    services: last?.services.map((s) => s.id) ?? [],
    channels: last?.channels.map((c) => c.id) ?? [],
    fee: last ? String(Number(last.fee_percent)) : '',
    approver: '',
  });
  const [draft, setDraft] = useState(start);
  const [from, setFrom] = useState(today);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setDraft(start());
      setFrom(today());
    }
  }
  const [busy, setBusy] = useState(false);
  const { lists, failed, again } = useCodeLists(open);
  const fee = percentOf(draft.fee);
  const save = async () => {
    if (fee === null) return;
    setBusy(true);
    await command(
      words(t('pages.codes.terms.saved')),
      () =>
        rpc('code_terms_add', {
          p_identifier: detail.id,
          p_campaign: null as unknown as string,
          p_fee_percent: fee,
          p_approved_by: draft.approver,
          p_approved_on: today(),
          p_effective_from: from,
          p_services: draft.services,
          p_channels: draft.channels,
          p_countries: last?.countries ?? [],
          p_tiers: (last?.tiers ?? []) as never,
          p_review_on: last?.review_on ?? undefined,
        }) as Promise<{ request_id?: string | null } | null>,
      {
        after: () => {
          onOpenChange(false);
          onDone();
        },
      },
    );
    setBusy(false);
  };
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={t('pages.codes.terms.changeTitle', { code: detail.code })}
      size="sm"
      closeLabel={t('common.close')}
      dirty={JSON.stringify(draft) !== JSON.stringify(start())}
      footer={
        <>
          <Button onClick={() => onOpenChange(false)}>{t('common.cancel')}</Button>
          <Button
            variant="primary"
            disabled={!lists || fee === null || !draft.approver || !from}
            loading={busy}
            onClick={() => void save()}
            data-code-terms-save
          >
            {t('common.save')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4" data-code-terms-form>
        <CodeTermsFields
          value={draft}
          onChange={setDraft}
          lists={lists}
          failed={failed}
          onAgain={again}
          kept={[...(last?.services ?? []), ...(last?.channels ?? [])]}
          people={Object.entries(people)
            .map(([id, name]) => ({ id, name }))
            .sort((a, b) => a.name.localeCompare(b.name, locale))}
        />
        <Field label={t('pages.codes.terms.from')}>
          {(p) => (
            <DatePicker
              id={p.id}
              describedBy={p['aria-describedby']}
              invalid={p['aria-invalid']}
              value={from || undefined}
              onChange={(v) => setFrom(v ?? '')}
              className="font-data"
            />
          )}
        </Field>
      </div>
    </Dialog>
  );
}

/** The code's last day, with why: a new code for the same services can start the day after. */
function EndDialog({
  open,
  onOpenChange,
  detail,
  onDone,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  detail: CodeDetail;
  onDone: () => void;
}) {
  const t = useTranslations();
  const words = useWords();
  const [on, setOn] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setOn(detail.valid_to ?? today());
      setReason('');
    }
  }
  const save = async () => {
    setBusy(true);
    await command(
      words(t('pages.codes.terms.ended')),
      () =>
        rpc('code_end', { p_id: detail.id, p_valid_to: on, p_reason: reason.trim() }) as Promise<{
          request_id?: string | null;
        } | null>,
      {
        after: () => {
          onOpenChange(false);
          onDone();
        },
      },
    );
    setBusy(false);
  };
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={t('pages.codes.terms.endTitle', { code: detail.code })}
      size="sm"
      closeLabel={t('common.close')}
      dirty={!!reason}
      footer={
        <>
          <Button onClick={() => onOpenChange(false)}>{t('common.cancel')}</Button>
          <Button
            variant="primary"
            disabled={!on || !reason.trim()}
            loading={busy}
            onClick={() => void save()}
            data-code-end-save
          >
            {t('common.save')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4" data-code-end-form>
        <Field label={t('pages.codes.terms.lastDay')}>
          {(p) => (
            <DatePicker
              id={p.id}
              describedBy={p['aria-describedby']}
              invalid={p['aria-invalid']}
              value={on || undefined}
              onChange={(v) => setOn(v ?? '')}
              className="font-data"
            />
          )}
        </Field>
        {endsInThePast(on, detail.valid_to, today()) ? (
          <p role="alert" className="rounded-lg bg-warning-soft px-3 py-2.5 text-sm text-text" data-code-end-warning>
            {t('pages.codes.terms.pastDay')}
          </p>
        ) : null}
        <Field label={t('common.reason')}>
          {(p) => <Textarea {...p} rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />}
        </Field>
      </div>
    </Dialog>
  );
}
