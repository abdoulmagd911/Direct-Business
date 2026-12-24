'use client';
import { useLocale, useTranslations } from 'next-intl';
import { formatMoney } from '@/core/i18n/format';
import type { Preview, RuleCheck, RuleCount } from '@/modules/imports';
import { StatusChip } from '@/ui/Chip';

/** What the code text of this import matched; 'unchecked' when the check itself did not answer. */
export type ImportCodeState = 'found' | 'not_found' | 'ambiguous' | 'overlap' | 'unchecked';

/** Why a code text is left for a person, in words. */
const CODE_WORDS = {
  not_found: 'import.codeNotFound',
  ambiguous: 'import.codeHeld',
  overlap: 'import.codeOverlaps',
} as const;

/** The database's answer to api.import_code_check, as a state the preview can say. */
export function importCodeStateOf(answer: unknown): ImportCodeState {
  const s = answer && typeof answer === 'object' ? (answer as { state?: unknown }).state : null;
  return s === 'found' || s === 'not_found' || s === 'ambiguous' || s === 'overlap' ? s : 'unchecked';
}

/**
 * What stands above the import preview (Landing 32, A2 + A3), never silent: the code text's state — found, not
 * found, or held because more than one code carries it or another live code covers its service (V781) — and what the exclusion list does to this import: every row
 * stored but not counted (naming the rule: its kind, its value, its reason), or the single rows the list names. A
 * check that did not answer says so in words; the preview never passes for "nothing is excluded" by staying quiet.
 */
export function ImportRuleNotes({
  check,
  checkFailed,
  count,
  codeState,
}: {
  check: RuleCheck | null;
  checkFailed: boolean;
  count: RuleCount;
  /** Null when this import carries no code text. */
  codeState: ImportCodeState | null;
}) {
  const t = useTranslations();
  const kind = (k: string | null) => (k && t.has(`import.ruleKind.${k}`) ? t(`import.ruleKind.${k}`) : (k ?? '—'));
  return (
    <>
      {codeState ? (
        <p className="flex flex-wrap items-center gap-2 text-base" data-import-code-state={codeState}>
          {codeState === 'found' ? (
            <StatusChip tone="success">{t('import.codeFound')}</StatusChip>
          ) : codeState === 'unchecked' ? (
            <span role="alert" className="text-danger">
              {t('import.codeCheckFailed')}
            </span>
          ) : (
            <StatusChip tone="warning" className="h-auto min-h-6 whitespace-normal py-0.5">
              <span role="alert">{t(CODE_WORDS[codeState])}</span>
            </StatusChip>
          )}
        </p>
      ) : null}
      {checkFailed ? (
        <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2.5 text-base text-danger" data-import-rule-failed>
          {t('import.ruleCheckFailed')}
        </p>
      ) : null}
      {check?.excluded ? (
        <p
          role="alert"
          className="rounded-lg bg-warning-soft px-3 py-2.5 text-base text-warning [overflow-wrap:anywhere]"
          data-import-rule-excluded="all"
        >
          {t('import.ruleExcluded', {
            kind: kind(check.kind),
            value: check.value ?? '—',
            reason: check.reason ?? t('import.ruleNoReason'),
          })}
        </p>
      ) : count.rowNos.length > 0 ? (
        <p
          role="alert"
          className="rounded-lg bg-warning-soft px-3 py-2.5 text-base text-warning"
          data-import-rule-excluded="rows"
        >
          {t('import.ruleNumbers', { count: count.rowNos.length })}
        </p>
      ) : null}
    </>
  );
}

/** The stored, counted invoices this file says are no longer fully paid: said with their riyals before Confirm (V541). */
export function ImportLeavingNote({ leaving }: { leaving: Preview['leaving'] }) {
  const t = useTranslations();
  const locale = useLocale() as 'en' | 'ar';
  if (leaving.count === 0) return null;
  return (
    <p
      role="alert"
      className="rounded-lg bg-warning-soft px-3 py-2.5 text-base text-warning"
      data-import-leaving={leaving.count}
    >
      {t('import.leaving', {
        count: leaving.count,
        amount: formatMoney(leaving.amount, locale, Number.isInteger(leaving.amount) ? 0 : 2),
      })}
    </p>
  );
}

/** A file with no "Last Status At" is taken as the newest: said when it meets stored invoices whose time is known (V541). */
export function ImportUndatedNote({ undated }: { undated: Preview['undated'] }) {
  const t = useTranslations();
  if (undated.count === 0) return null;
  return (
    <p
      role="alert"
      className="rounded-lg bg-warning-soft px-3 py-2.5 text-base text-warning"
      data-import-undated={undated.count}
    >
      {t('import.undated', { count: undated.count, flips: undated.flips })}
    </p>
  );
}
