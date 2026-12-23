'use client';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { command } from '@/core/commands/command';
import { rpc } from '@/core/db/rpc';
import { formatDate, formatMoney } from '@/core/i18n/format';
import { nameOf as personName, type OrgAnswer } from '@/modules/org/types';
import type { CreditLimitAnswer } from '@/modules/settings/credit-limit';
import { Button } from '@/ui/Button';
import { DatePicker } from '@/ui/DatePicker';
import { Dialog } from '@/ui/Dialog';
import { Field } from '@/ui/Field';
import { Input, Textarea } from '@/ui/Input';
import { RailField } from '@/ui/record/Rail';
import { Select } from '@/ui/Select';
import { isPostpaid, limitsOn, parseOwnLimit } from '../../credit';
import type { CreditLimit, PartnerCard } from '../../types';
import { today, useWords } from './words';

// api.finance_credit_limit is newer than the generated database types (Landing 31): read by name until they are
// regenerated.
const readCompanyLimit = () =>
  (rpc as unknown as (fn: string, args: Record<string, never>) => Promise<unknown>)(
    'finance_credit_limit',
    {},
  ) as Promise<CreditLimitAnswer>;

/**
 * A client's credit limit in the Client part of the rail (V589, V590): its own when it has one, with the day it started
 * and who approved it; else Direct's limit for a postpaid client, said to be that; and any limit still to come. It is
 * drawn only for a reader the database gave the limits to (Finance · View), and Change only to one who may set them.
 */
export function CreditLimitField({
  card,
  org,
  mayChange,
  onDone,
}: {
  card: Pick<PartnerCard, 'id' | 'identifiers' | 'credit_limits'>;
  org: OrgAnswer;
  mayChange: boolean;
  onDone: () => void;
}) {
  const t = useTranslations();
  const locale = useLocale() as 'en' | 'ar';
  const [open, setOpen] = useState(false);
  const { now, next } = limitsOn(card.credit_limits ?? [], today());
  const asksCompany = card.credit_limits !== null && !now && isPostpaid(card.identifiers);
  const [company, setCompany] = useState<number | null>(null);
  useEffect(() => {
    if (!asksCompany) return;
    let live = true;
    // a read that failed draws no figure: the line under it still says whose limit it is
    void readCompanyLimit().then(
      (a) => live && setCompany(a.amount),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [asksCompany]);
  if (card.credit_limits === null) return null;

  const figure = (amount: number) =>
    amount === 0 ? (
      <span>{t('partners.credit.prepaidOnly')}</span>
    ) : (
      <bdi dir="ltr" className="font-data tabular">
        <span className="font-ui text-xs font-medium text-muted">SAR</span> {formatMoney(amount, locale)}
      </bdi>
    );
  const day = (d: string) => formatDate(d, locale, { dateStyle: 'medium' });
  const approver = (l: CreditLimit) => {
    const p = org.people.find((x) => x.id === l.approved_by);
    return p ? personName(p, locale) : null;
  };
  const by = now ? approver(now) : null;

  return (
    <>
      <RailField label={t('settings.credit.title')}>
        <div
          className="flex flex-col items-start gap-0.5"
          data-own-credit-limit={now ? 'own' : asksCompany ? 'company' : 'none'}
        >
          {now ? (
            figure(now.amount_sar)
          ) : asksCompany && company !== null ? (
            figure(company)
          ) : (
            <span className="text-muted">—</span>
          )}
          {now ? (
            <span className="text-xs text-muted">
              {t('partners.credit.from', { day: day(now.effective_from) })}
              {by ? (
                <>
                  {' · '}
                  {t('partners.credit.approvedBy', { name: by })}
                </>
              ) : null}
            </span>
          ) : asksCompany ? (
            <span className="text-xs text-muted">{t('partners.credit.shared')}</span>
          ) : null}
          {next.map((l) => (
            <span key={l.id} className="text-xs text-muted" data-credit-limit-next>
              {t('partners.credit.next', { day: day(l.effective_from) })} {figure(l.amount_sar)}
            </span>
          ))}
          {mayChange ? (
            <Button variant="link" size="xs" onClick={() => setOpen(true)} data-credit-limit-change-own>
              {now ? t('partners.credit.change') : t('partners.credit.set')}
            </Button>
          ) : null}
        </div>
      </RailField>
      {mayChange ? (
        <CreditLimitDialog open={open} onOpenChange={setOpen} partnerId={card.id} org={org} onDone={onDone} />
      ) : null}
    </>
  );
}

/** A limit from a day, with who approved it and why: the database asks for all of them (V136). */
function CreditLimitDialog({
  open,
  onOpenChange,
  partnerId,
  org,
  onDone,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  partnerId: string;
  org: OrgAnswer;
  onDone: () => void;
}) {
  const t = useTranslations();
  const locale = useLocale() as 'en' | 'ar';
  const words = useWords();
  const blank = () => ({ amount: '', from: today(), approver: '', reason: '' });
  const [f, setF] = useState(blank);
  // every opening starts from a blank form
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setF(blank());
  }
  const [busy, setBusy] = useState(false);
  const amount = parseOwnLimit(f.amount);
  const save = async () => {
    if (amount === null) return;
    setBusy(true);
    await command(
      words(t('settings.credit.saved')),
      () =>
        rpc('credit_limit_set', {
          p_partner: partnerId,
          p_amount: amount,
          p_effective_from: f.from,
          p_approved_by: f.approver,
          p_reason: f.reason.trim(),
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
      title={t('partners.credit.title')}
      size="sm"
      closeLabel={t('common.close')}
      dirty={!!f.amount || !!f.reason}
      footer={
        <>
          <Button onClick={() => onOpenChange(false)}>{t('common.cancel')}</Button>
          <Button
            variant="primary"
            disabled={amount === null || !f.from || !f.approver || !f.reason.trim()}
            loading={busy}
            onClick={() => void save()}
            data-own-credit-limit-save
          >
            {t('common.save')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4" data-own-credit-limit-form>
        <Field
          label={t('partners.credit.amount')}
          error={f.amount.trim() && amount === null ? t('partners.credit.invalid') : undefined}
        >
          {(p) => (
            <Input
              {...p}
              inputMode="numeric"
              autoComplete="off"
              dir="ltr"
              value={f.amount}
              onChange={(e) => setF({ ...f, amount: e.target.value })}
              onBlur={() => amount !== null && setF({ ...f, amount: formatMoney(amount, locale) })}
              className="font-data tabular"
              autoFocus
            />
          )}
        </Field>
        <Field label={t('partners.ownerDialog.from')}>
          {(p) => (
            <DatePicker
              id={p.id}
              describedBy={p['aria-describedby']}
              invalid={p['aria-invalid']}
              value={f.from || undefined}
              onChange={(v) => setF({ ...f, from: v ?? '' })}
              className="font-data"
            />
          )}
        </Field>
        <Field label={t('partners.credit.approver')}>
          {(p) => (
            <Select
              {...p}
              value={f.approver}
              onValueChange={(v) => setF({ ...f, approver: v })}
              options={org.people.map((x) => ({ value: x.id, label: personName(x, locale) }))}
            />
          )}
        </Field>
        <Field label={t('common.reason')}>
          {(p) => (
            <Textarea {...p} rows={2} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} />
          )}
        </Field>
      </div>
    </Dialog>
  );
}
