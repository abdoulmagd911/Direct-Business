/**
 * The hand-over window offers only the people who can open all of a leaver's work (V886). Every value is made up.
 * Sabotage: tests/sabotage/hand-over-people.mjs.
 */
import { describe, expect, it } from 'vitest';
import { handoverPeople, type OpenWork } from '../../../src/modules/org/open-work';

const none: OpenWork = { tasks: 0, projects: 0, action_items: 0, sides: 0, templates: 0, heads: [] };
const people = [{ id: 'a' }, { id: 'b' }];

describe('who a hand-over offers', () => {
  it('offers only those who can open all of the work', () => {
    expect(handoverPeople(people, { ...none, tasks: 1, receivers: ['b'] })).toEqual([{ id: 'b' }]);
    expect(handoverPeople(people, { ...none, kpis: 1, receivers: [] })).toEqual([]);
  });
  it('offers everybody with nothing to hand over, before the count is there, and on a database not yet updated', () => {
    expect(handoverPeople(people, { ...none, receivers: ['b'] })).toEqual(people);
    expect(handoverPeople(people, null)).toEqual(people);
    expect(handoverPeople(people, { ...none, tasks: 1 })).toEqual(people);
  });
});
