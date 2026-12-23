// @ts-check
// What of a red target's output counts as the failure (V556). Playwright lists every test of a spec, the ones that
// passed too, and the SQL suite prints a test's title whatever went wrong in it. A sabotage whose `expect` is only found
// there proves nothing: something else went red. Vitest names no passing test of a red file, and a check prints only
// its findings, so theirs is read whole.

/** A line of Playwright's list reporter for a test that passed or was skipped. */
const E2E_NOT_RED = /^\s*(?:✓|ok|-)\s+\d+ \[/;
/** The SQL suite's own lines about a test: its verdict with its title, and its file. */
const SQL_TITLE = /^(?:ok|FAIL)\s|^\s+supabase\/tests\/\S+\.sql$/;

/** @param {string} target `<kind>:<what>` @param {string} output @returns {string} */
export function redPart(target, output) {
  const drop = target.startsWith('e2e:') ? E2E_NOT_RED : target.startsWith('sql:') ? SQL_TITLE : null;
  return drop
    ? output
        .split('\n')
        .filter((l) => !drop.test(l))
        .join('\n')
    : output;
}
