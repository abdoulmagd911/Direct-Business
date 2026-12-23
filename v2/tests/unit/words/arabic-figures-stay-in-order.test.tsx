/**
 * Arabic words round a figure (V40): digits are 0 to 9 in every message, one word is used for the riyal, and a figure
 * that Arabic would draw backwards — a percentage, a cycle's name, a band of numbers — stands in its own run. Without a
 * browser; how it is drawn is tests/e2e/arabic-figures-read-the-right-way-round.alone.spec.ts.
 * Sabotage: tests/sabotage/arabic-figures-read-the-right-way-round.mjs.
 */
import { describe, expect, test } from 'vitest';
import ar from '../../../messages/ar.json';
import { inReadingOrder } from '@/modules/settings/words';
import { personOf } from '@/ui/person';

type Words = { [key: string]: string | Words };
const all = (words: Words, at = ''): [string, string][] =>
  Object.entries(words).flatMap(([k, v]) => (typeof v === 'string' ? [[`${at}${k}`, v]] : all(v, `${at}${k}.`))) as [
    string,
    string,
  ][];
const messages = all(ar as Words);
const failing = (bad: RegExp) => messages.filter(([, text]) => bad.test(text)).map(([key]) => key);

describe('figures in the Arabic words', () => {
  test('every digit is 0 to 9', () => expect(failing(/[٠-٩۰-۹]/)).toEqual([]));
  test('the riyal is one word on every screen', () => expect(failing(/ر\.\s?س/)).toEqual([]));
  test('a percentage filled in stands in its own run', () => expect(failing(/(?<!\u2066)\{\w+\}[%٪]/)).toEqual([]));
  test('a cycle’s name stands in its own run', () => expect(failing(/(?<!\u2068)\{cycle\}/)).toEqual([]));
});

test('a grade band is read from its start to its end', () => {
  const band: [string, number][] = [
    ['to_pct', 69.99],
    ['label', 1],
    ['from_pct', 65],
  ];
  expect(inReadingOrder(band).map(([k]) => k)).toEqual(['label', 'from_pct', 'to_pct']);
});

test('the top bar goes by the Arabic name in Arabic', () => {
  const me = {
    person: { id: 'p1', full_name_en: 'Test Person', full_name_ar: 'شخص تجريبي' },
    profile: null,
  } as unknown as Parameters<typeof personOf>[0];
  expect(personOf(me, 'ar').displayName).toBe('شخص تجريبي');
  expect(personOf(me, 'en').displayName).toBe('Test Person');
});
