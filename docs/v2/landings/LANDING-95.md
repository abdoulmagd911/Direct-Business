# Landing 95 — Activity opens fast on a long log

24 Dec 2026 · branch `v2/c-fast-activity`, from `v2/c-next-joined-after-445` (04171eeb) · fault 8 of the row 137 run · no
pull request of its own. Decision V790; V791 to V794 were not used.

## What a person gets

Activity, its filters, its search and "Show earlier" answer in about a second for a Head or a Manager. While older changes
wait, the button under the list says "Show the newest 500" and no longer names the size of the whole log.

## Measured

On a local copy with 47,000 made-up actions (100,000 changes), reading 500, other work running beside it:

| Read                                              | Before                              | After |
| ------------------------------------------------- | ----------------------------------- | ----- |
| Head or Manager, first open                       | 44 s, and 38 s more for the count   | 0.8 s |
| Admin, first open                                 | 5.8 s, and 5.2 s more for the count | 0.2 s |
| A search that finds nothing (reads the whole log) | not measured                        | 1.1 s |
| Tasks only, for a Manager of another department   | not measured                        | 1.5 s |

**Still slow:** somebody with Activity but with nearly every other page shut goes through the whole log to fill a page: about
11 s at this size, so past the 8 second limit. It is about 3 s at 13,000 actions. None of the five roles is set up so by default.

## Who sees what is the same

- 558,000 answers (115 people of every role, with their own levels and extra access, by every row the log names):
  `authz.can_see_among` against `authz.can_see_as`, no difference.
- 88 whole pages (two people of each of the five roles; all, older page, one type, several types with reports and
  appraisals, since, four searches): the old function and the new one return the same, byte for byte.
- `test.same_sight(...)` at the end of twelve tests keeps it so, reports (V775) and appraisals (V754) among them.

## Database

`20261225190000_audit_activity_opens_fast.sql`: one index on `audit.request`, functions only otherwise. No table, setting or
row changes. `audit.request_says` is gone. `api.activity_total` stays for a page still open from the version before; it
counts to 501 and may be dropped in a later landing.

## For whoever joins this branch

- Whatever else declares `audit.activity`, `audit.activity_total` or `audit.request_says` must go into this file's versions.
- A new rule in `authz.can_see_as` itself (not in the registry) must go into `authz.can_see_among` too; the tests say so.
- Regenerate `supabase/grants.expected`.
