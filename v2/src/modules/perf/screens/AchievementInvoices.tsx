'use client';
import { X } from 'lucide-react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { command } from '@/core/commands/run';
import { rpc } from '@/core/db/rpc';
import { formatDate, formatMoney } from '@/core/i18n/format';
import { StatusChip } from '@/ui/Chip';
import { Field } from '@/ui/Field';
import { IconButton } from '@/ui/IconButton';
import { Input } from '@/ui/Input';
import { invoiceHitRoute } from '@/ui/shell/invoice-hit';
import { invoiceHitsOf, type AchievementInvoice, type InvoiceHit } from '../invoices';
import { useCommandWords } from './words';

/**
 * The invoices an achievement stands on (Landing 92, V593), for people with Finance only — the page never asks for them
 * otherwise. Each says what Finance counts of it: its Revenue, Provisional while a cost is not known, or that it is not
 * counted. Whoever may change the achievement finds an invoice by its number and takes one off; both have Undo.
 */
export function AchievementInvoices({
  id,
  invoices,
  canEdit,
}: {
  id: string;
  /** null when they could not be read. */
  invoices: AchievementInvoice[] | null;
  canEdit: boolean;
}) {
  const t = useTranslations('pages.achievements.invoices');
  const tc = useTranslations();
  const locale = useLocale() as 'en' | 'ar';
  const router = useRouter();
  const words = useCommandWords();
  const [q, setQ] = useState('');
  const [found, setFound] = useState<{ term: string; hits: InvoiceHit[] | null }>({ term: '', hits: [] });
  const [busy, setBusy] = useState(false);
  const term = q.trim();
  useEffect(() => {
    if (term.length < 2) return;
    let live = true;
    const wait = setTimeout(() => {
      rpc('finance_search', { p_text: term, p_limit: 8 })
        .then((a) => live && setFound({ term, hits: invoiceHitsOf(a) }))
        .catch(() => live && setFound({ term, hits: null }));
    }, 250);
    return () => {
      live = false;
      clearTimeout(wait);
    };
  }, [term]);
  const answered = term.length >= 2 && found.term === term;
  const add = async (h: InvoiceHit) => {
    setBusy(true);
    await command(
      words(t('added')),
      () =>
        rpc('achievement_invoice_add', { p_id: id, p_source: h.source, p_invoice: h.invoice_id }) as Promise<{
          request_id?: string | null;
        }>,
      {
        after: () => {
          setQ('');
          router.refresh();
        },
      },
    );
    setBusy(false);
  };
  const day = (d: string | null) => (d ? formatDate(d, locale) : null);
  return (
    <section className="flex flex-col gap-2" data-achievement-invoices>
      <h3 className="text-base font-semibold">{t('title')}</h3>
      {invoices === null ? (
        <p className="text-sm text-muted">{tc('state.failed', { what: t('title') })}</p>
      ) : invoices.length ? (
        <ul className="flex flex-col divide-y divide-border rounded-lg border border-border">
          {invoices.map((i) => (
            <li
              key={i.id}
              className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2"
              data-achievement-invoice={i.ref}
            >
              {/* opens where the top search opens an invoice: the Ledger on its day, for typed and imported alike (V862) */}
              <Link
                href={invoiceHitRoute(i)}
                className="inline-flex min-h-6 items-center font-data text-link underline underline-offset-[3px] max-sm:min-h-11"
                data-achievement-invoice-open
              >
                <bdi>{i.ref}</bdi>
              </Link>
              {i.created_on ? <span className="text-sm text-muted">{day(i.created_on)}</span> : null}
              {i.counted ? (
                <span className="text-sm" data-invoice-revenue>
                  {t('revenue')} <span className="font-data font-medium">{formatMoney(i.revenue ?? 0, locale)}</span>
                </span>
              ) : (
                <StatusChip tone="neutral">{t(i.pay_state === 'paid' ? 'notCounted' : 'notPaid')}</StatusChip>
              )}
              {i.counted && i.provisional ? <StatusChip tone="neutral">{t('provisional')}</StatusChip> : null}
              {canEdit ? (
                <IconButton
                  size="sm"
                  className="ms-auto"
                  label={t('remove', { ref: i.ref })}
                  icon={<X />}
                  onClick={() =>
                    void command(
                      words(t('removed')),
                      () =>
                        rpc('achievement_invoice_remove', { p_id: i.id }) as Promise<{ request_id?: string | null }>,
                      { after: () => router.refresh() },
                    )
                  }
                  data-invoice-remove
                />
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted" data-no-invoices>
          {t('none')}
        </p>
      )}
      {canEdit ? (
        <Field label={t('add')}>
          {(p) => (
            <div className="flex max-w-xl flex-col gap-1">
              <Input {...p} mono value={q} maxLength={60} autoComplete="off" onChange={(e) => setQ(e.target.value)} />
              {answered && found.hits?.length ? (
                <ul className="flex flex-col rounded-md border border-border bg-raised p-1" data-invoice-hits>
                  {found.hits.map((h) => (
                    <li key={h.invoice_id}>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void add(h)}
                        className="flex min-h-11 w-full flex-wrap items-center gap-x-3 gap-y-0.5 rounded-sm px-2 py-1 text-start hover:bg-surface focus-visible:outline-2 focus-visible:outline-focus"
                        data-invoice-hit={h.ref}
                      >
                        <bdi className="font-data">{h.ref}</bdi>
                        {h.customer_name ? <bdi className="min-w-0 break-words">{h.customer_name}</bdi> : null}
                        {h.created_on ? <span className="text-sm text-muted">{day(h.created_on)}</span> : null}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : answered ? (
                <p className="text-sm text-muted" role="status">
                  {found.hits === null ? tc('state.failed', { what: t('title') }) : t('notFound')}
                </p>
              ) : null}
            </div>
          )}
        </Field>
      ) : null}
    </section>
  );
}
