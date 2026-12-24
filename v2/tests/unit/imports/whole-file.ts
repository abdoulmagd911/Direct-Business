import { normaliseFile, type NormaliseResult } from '@/modules/imports/normalise';
import { missingColumns, type SignatureKey } from '@/modules/imports/signatures';

/**
 * The file a test wrote, with the columns it says nothing about there and empty, as a real export has them: a file
 * without the columns its figures need is not read (V852), and most tests are about something else.
 */
export function wholeFile(
  key: SignatureKey,
  header: string[],
  rows: string[][],
  opts?: { sourcePromo?: string | null },
): NormaliseResult {
  const more = missingColumns(key, header).map((c) => c.split(' / ')[0]!);
  return normaliseFile(
    key,
    [...header, ...more],
    rows.map((r) => [...header.map((_, i) => r[i] ?? ''), ...more.map(() => '')]),
    opts,
  );
}
