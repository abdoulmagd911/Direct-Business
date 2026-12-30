import { parseCreditLimit } from '@/modules/settings/credit-limit';
import type { CreditLimit, Identifier } from './types';

// A client's own credit limit on its record (V589, V590). The database keeps every limit with its day, its approver and
// its reason (V70, V136); which one is in force is worked out here the way finance.partner_credit does it: the newest
// whose day has come.

/** The limit in force on a day, and the ones still to come, the nearest first. */
export function limitsOn(
  limits: readonly CreditLimit[],
  day: string,
): { now: CreditLimit | null; next: CreditLimit[] } {
  const by = [...limits].sort((a, b) => b.effective_from.localeCompare(a.effective_from));
  return {
    now: by.find((l) => l.effective_from <= day) ?? null,
    next: by.filter((l) => l.effective_from > day).reverse(),
  };
}

/** Whether Direct's own limit speaks for this client while it has none of its own: only a postpaid one owes. */
export const isPostpaid = (identifiers: readonly Pick<Identifier, 'kind' | 'subkind'>[]): boolean =>
  identifiers.some((i) => i.kind === 'payments_client_id' && i.subkind === 'postpaid');

/** What was typed as whole riyals; 0 is a limit too, "Prepaid only" (V92). Null for anything else. */
export function parseOwnLimit(text: string): number | null {
  return /^\s*0+\s*$/.test(text) ? 0 : parseCreditLimit(text);
}
