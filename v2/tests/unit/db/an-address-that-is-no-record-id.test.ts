/**
 * V585: text in an address that is not a record's id ends the page as Not found (404) before any read; a real id, in
 * either case, goes on. Sabotage: tests/sabotage/an-address-that-is-no-record-id.mjs.
 */
import { describe, expect, it } from 'vitest';
import { recordIdOrNotFound } from '@/core/db/record-id';

const ID = '7d1869cb-5cc1-4051-b02b-37a7e73827ae';

describe('an address that is no record id', () => {
  it.each(['DK-P-9999', 'nonsense', '', ID.slice(0, -1), `${ID}0`, ` ${ID}`, `${ID}\n`, ID.replaceAll('-', '')])(
    'is Not found: %j',
    (text) => {
      expect(() => recordIdOrNotFound(text)).toThrow(/404/);
    },
  );

  it.each([ID, ID.toUpperCase()])('lets a real id through: %s', (id) => {
    expect(recordIdOrNotFound(id)).toBe(id);
  });
});
