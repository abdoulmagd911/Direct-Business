import { getTranslations } from 'next-intl/server';
import { requireMe } from '@/core/auth/require-me';
import { serverRpc } from '@/core/db/server-rpc';
import { DataState } from '@/ui/DataState';
import { PageHeader } from '@/ui/PageHeader';
import { Page } from '@/ui/shell/Page';
import { mayTypeInvoice } from '../own-clients';
import { riyadhDay } from '../period';
import {
  entryRulesOf,
  invoiceCardOf,
  STRICT_RULES,
  type InvoiceCard,
  type ListEntry,
  type Lists,
} from '../invoice-form';
import { InvoiceAchievements, type InvoiceAchievement } from './InvoiceAchievements';
import { NewInvoice } from './NewInvoice';

const list = async (name: string, hiddenToo = false) =>
  ((await serverRpc('list', { p_list: name, ...(hiddenToo ? { p_include_retired: true } : {}) })) as
    ListEntry[] | null) ?? [];

/** The word lists the form offers, read from the database, never typed into the screen (V621); null when unreadable. */
async function readLists(): Promise<Lists | null> {
  try {
    const [status, expenseStatus, product, service, commission] = await Promise.all([
      list('status_map'),
      list('expense_status_word'),
      list('product'),
      list('service'),
      list('commission_kind', true),
    ]);
    return { status, expenseStatus, product, service, commission };
  } catch {
    return null;
  }
}

/** The entry rules that are settings (Landing 63); the strict ones when they cannot be read — the door decides anyway. */
const readRules = async () => {
  try {
    return entryRulesOf(await serverRpc('finance_entry_rules', {}));
  } catch {
    return STRICT_RULES;
  }
};

/**
 * New invoice (P4-4, GC-5): for a person with Full on Finance — typing an invoice is a write (V622). The word lists the
 * form offers (statuses, services, products, channels) are read from the database, never typed into the screen (V621).
 * A list that cannot be read is said so in place; the form is not drawn half-empty.
 */
export async function NewInvoicePage() {
  const [me, t] = await Promise.all([requireMe(), getTranslations()]);
  // Landing 56: Own types an invoice too — the database keeps it only when the client is their own
  const full = mayTypeInvoice(me.levels.finance);
  const [lists, rules] = full ? await Promise.all([readLists(), readRules()]) : [null, STRICT_RULES];
  return (
    <Page page="finance" title={t('nav.finance')}>
      {!full ? (
        <>
          <PageHeader title={t('finance.new.title')} />
          <DataState
            kind="no-access"
            what={t('finance.new.title')}
            message={t('state.noAccess', { what: t('finance.new.title') })}
            goHome={t('errors.notFound.goMyDay')}
          />
        </>
      ) : (
        <NewInvoice today={riyadhDay()} lists={lists} rules={rules} />
      )}
    </Page>
  );
}

/**
 * Edit invoice (Landing 63, the fix plan's A4): the same form, opened on one saved invoice — to change its fields, its
 * lines and its expenses, or to remove it. Who may is the database's own rule (`may_edit`: Full on Finance, or Own and
 * the client is theirs; a monthly invoice is changed at its transactions). An invoice that is not there, or that the
 * reader may not change, is said so in words — the form is never drawn for a save that would be refused.
 */
export async function EditInvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, me, t] = await Promise.all([params, requireMe(), getTranslations()]);
  const may = mayTypeInvoice(me.levels.finance);
  let card: InvoiceCard | null = null;
  if (may && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    try {
      card = invoiceCardOf(await serverRpc('finance_invoice_card', { p_invoice: id }));
    } catch {
      card = null;
    }
  }
  const title = t('finance.edit.title', { ref: card?.ref ?? '' }).trim();
  if (!may || !card || !card.mayEdit)
    return (
      <Page page="finance" title={t('nav.finance')}>
        <PageHeader crumbs={[{ label: t('nav.finance'), href: '/finance' }, { label: title }]} title={title} />
        <DataState
          kind={may && !card ? 'empty' : 'no-access'}
          what={title}
          message={t(may && !card ? 'finance.edit.notFound' : 'finance.edit.notYours')}
          goHome={t('errors.notFound.goMyDay')}
        />
      </Page>
    );
  const [lists, rules, achievements] = await Promise.all([
    readLists(),
    readRules(),
    // a card beside the form: a read that fails leaves it out and never stops the edit
    (serverRpc('finance_invoice_achievements', { p_invoice: card.id }) as Promise<unknown>).catch(() => []),
  ]);
  return (
    <Page page="finance" title={t('nav.finance')}>
      <NewInvoice today={riyadhDay()} lists={lists} rules={rules} editing={card} />
      <InvoiceAchievements rows={achievements as InvoiceAchievement[]} />
    </Page>
  );
}
