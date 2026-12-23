/**
 * Landing 82 (V733): a record's own History keeps what the database says of each change — the row that changed, the
 * record it lives on, the names its fields point at — when a request's changes are put together as one line; and the
 * kinds of record have plain names in both languages. Every value is made up.
 * Sabotages: tests/sabotage/landing-82.mjs.
 */
import { describe, expect, it } from 'vitest';
import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import { historyRows } from '../../../src/ui/record/history';

const change = (over: Record<string, unknown>) => ({
  change_id: 1,
  request_id: 'r1',
  at: '2026-12-01T09:00:00Z',
  actor_id: 'p1',
  kind: 'ui',
  label_key: null,
  label_args: null,
  reason: null,
  action: 'update',
  fields: ['type_id'],
  before: { type_id: 'a' },
  after: { type_id: 'b' },
  undone: false,
  undo_of: null,
  entity: 'task',
  ...over,
});

describe('a record’s own History', () => {
  it('keeps the row that changed, its home and every name of the request', () => {
    const [row, ...rest] = historyRows(
      [
        change({
          id: 'h1',
          entity: 'task_helper',
          home: { entity: 'task', id: 't1' },
          names: { a: { en: 'A', ar: null } },
        }),
        change({ change_id: 2, id: 't1', home: { entity: 'task', id: 't1' }, names: { b: { en: 'B', ar: null } } }),
      ],
      'task',
      't1',
    );
    expect(rest).toEqual([]);
    expect(row!.changes.map((c) => c.id)).toEqual(['h1', 't1']);
    expect(row!.home).toEqual({ entity: 'task', id: 't1' });
    expect(row!.names).toEqual({ a: { en: 'A', ar: null }, b: { en: 'B', ar: null } });
  });

  it('a change with no home of its own opens the record whose History it is in', () => {
    const [row] = historyRows([change({ id: 'n1', entity: 'reminder', home: null, names: null })], 'partner', 'o1');
    expect(row!.home).toEqual({ entity: 'partner', id: 'o1' });
  });

  it('no kind of record has a technical name', () => {
    for (const [key, word] of Object.entries(en.entity)) {
      expect(word, key).not.toMatch(/capabilit|identifier|definition|match pin|\bentity\b|page level/i);
      expect((ar.entity as Record<string, string>)[key], key).toMatch(/[\u0600-\u06ff]/);
    }
  });
});
