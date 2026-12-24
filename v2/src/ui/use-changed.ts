import { useState } from 'react';

/** Two forms hold the same values. */
export const sameValues = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Whether a form differs from what it held when it opened: what a Dialog's `dirty` asks. An edit form is never empty,
 * so "not empty" kept Escape from closing one nobody had touched. `openFor` is what the form is open on, null while closed.
 */
export function useChanged(openFor: unknown, values: unknown): boolean {
  const now = JSON.stringify(values);
  const [at, setAt] = useState({ openFor, first: now });
  if (at.openFor !== openFor) {
    setAt({ openFor, first: now });
    return false;
  }
  return openFor !== null && now !== at.first;
}
