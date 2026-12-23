# Landing 69 — Activity, Undo and links

23 Dec 2026 · base `v2/g-landing-66-partners-codes` (Landing 66, on `04055fa`) · target `v2/main` · branch
`v2/g-landing-69-activity-undo` · by pull request, after Landing 66.

From the fix plan of 2 Dec (`egm-fix/FIX-PLAN-2026-12-02.md`, Batch 2): findings F-17 to F-23. F-03 (Undo's stale
rendering after a restore) is listed under this landing and under Landing 64; it is left to that lane and is **not**
here. It follows V681 (new, this landing), V128 and V161 (the change log, and who may see what in it), V97 (Activity is
its own page) and V11 (screens carry data and controls, no hint text).

## What each finding was on today's code, and what changes

| Finding | On Landing 66's head | What changes |
| --- | --- | --- |
| **F-18** No search on Activity (blocks work) | **Still there.** The page had Who, What and Since, and no search. | A search box with the filters. Enter asks; the words go into the address beside the other filters, so a searched log can be shared and Back keeps it. The database searches the **whole** log, not the rows on screen: a request is found by a value one of its changes wrote or replaced, by its reason, by the name of who made it, and by the values of its own line — whatever the letters' case. It never finds a change the reader may not see. Fewer than two characters is no search. "Show all" counts what was searched for, and "Show earlier" loads older pages of the same search. The Settings log tab is searched over the words its rows show. |
| **F-19** "Since" leaves out the day asked for (wrong data) | **Still there**, and the cause is not the comparison: the page asked from that day's **noon** in Riyadh, so "Since 2 Dec" hid everything done on 2 Dec before twelve. (The database's rule was already "from that moment on".) | Since is asked from the first moment of the day in Riyadh. |
| **F-21** File, Comment, Contact, Note and Side rows are not links (cosmetic) | **Still there.** Those records have no page of their own, and a line's title only linked a record that has one (plus a contract, to its organisation). | Each request in the log now says the record whose page shows its first change — the organisation a contact, a side or a client ID belongs to, the task a comment or an action item is on, the record a note or a file is attached to — and the line's title opens it. Named only when the reader may see that record; a line with nothing to open stays plain text, never a link to nowhere. |
| **F-22** A change shows "— → —" for fields that point at another record (wrong data) | **Still there.** A changed field holding another record's id (a side's type or tier, a contact's role, a task's organisation) was shown through the people list only, so anything that is not a person read as a dash. | Each request carries the names, in English and Arabic, of the records its changed fields point at, and the line reads by them. Which record a field points at is read from the database's own links between tables, not from a list kept in the code. A settings list's entry is named for anyone (everyone reads those lists); any other record only for a reader who may see it — otherwise it stays a dash, never the id. |
| **F-23** The What filter uses internal names (cosmetic) | **Already fixed** for every kind of record there is today: each has its word in both languages, and a test pins that (`the-registry-agrees-with-its-snapshot-and-its-wording`). One gap was left: a kind with no word fell back to the name the code calls it (`match_pin`). | The fallback is plain words ("Match pin"), in the picker and in a line's title. Some of today's words are still technical ("Match pin", "Setting definition", "Record type"): they are wording choices, listed below for the owner. |
| **F-17** The toast's Undo is gone after moving to another page (cosmetic) | **Cannot tell without the live site.** By the code it should not happen: the toast is drawn by the frame around every page, which stays in place when the page inside it changes, and a toast with Undo stays 10 seconds. What does end it: the 10 seconds, a full reload of the browser tab, and opening Quick capture (which clears toasts on purpose). | **Nothing is changed here.** After the toast, the same Undo is on Activity (each line has it) and a removed record is in Recently deleted. |
| **F-20** The not-found page names the previous page (cosmetic) | **Cannot tell without the live site.** The page says "There is nothing at" and the address it was asked for, which the code takes from the request itself, under the heading "Page not found". Nothing in the code names an earlier page, so it needs to be seen: which words were wrong — the address in the sentence, the browser tab's name, or the "Back to Partners" button on a missing supplier. | **Nothing is changed here.** One screenshot of it settles which. |

## Decisions taken (please confirm or overrule)

1. **What a search reads.** The values of a change, the reason, the maker's name and the request's own line. It does
   not read ids, dates and times, or the version number: nobody types those, and matching them would answer every
   search with noise. Search by day with Since.
2. **A row lives on the record of its own family.** A contact, a side, a client ID, a reference or a credit limit on
   its organisation; a comment, an action item or a helper on its task; a participant on its achievement; a target on
   its plan; a person's e-mail or level on the person; a note, a comment or a file on the record it is attached to. A
   row that only *mentions* an organisation — an invoice, a tender, an imported row — is given no link here: an
   invoice has no page yet, and linking it to the organisation instead is a choice for the Finance lane.
3. **Names are given under the same rule as the log itself**: what the reader may not open is not named.
4. **Enter asks, typing does not.** Each letter would be a new address and a new read of the whole log.
5. **Arabic words are drafts** for the Arabization pass: «بحث», «ابحث في السجل…», «مسح التصفية», «لا شيء في السجل يطابق».

## Needs the owner's decision

- **F-17 and F-20**: one look on the live site each (above). If the Undo toast should stay longer than 10 seconds,
  that time can become a setting — say so and it is a small change.
- **The What filter's words** — technical ones an admin may want reworded: "Match pin", "Identifier" (client IDs,
  codes and registration numbers together), "Setting definition", "Record type", "Capability definition",
  "Side owner", "Wrap-up move". They are wording, changed in the catalogs; no build.
- **The same two fixes on a record's own History tab** (F-21 and F-22 are fixed on the Activity page, which is what
  was reported): a record's History reads through another door (`api.record_history`) used by every record page in
  the app, so it was left alone here. Recommendation: yes, as its own small landing.

## Database — forward-only

Migration `20261224014000_activity_search_where_a_change_lives_and_names.sql`:

- `audit.activity` and `audit.activity_total` (and their doors `api.activity`, `api.activity_total`) take one more
  argument, the search (`p_q`), and each answered request gains `home` and `names`. The old signatures are dropped
  first, as the last change to them did (20261112000003); every existing call keeps working. The bodies are otherwise
  word for word, with only the marked lines added.
- New, the log's own lookups, granted to no one: `audit.row_as_json`, `audit.home_of`, `audit.reference_word`,
  `audit.change_says`, `audit.search_needle`, `audit.request_says`.
- No table, no column, no row changes; nothing is written. No money figure can move.
- The grants snapshot follows the two changed signatures. `src/core/db/database.types.ts` gains `p_q` on both doors —
  **written by hand** in the generator's own form (the generator needs the Supabase stack); GitHub's check compares it.
- **Speed**: a search reads the values of the log's changes; with today's log (hundreds of requests) it answers at
  once. It has no index of its own. If the log grows into the hundreds of thousands, give it one then.

## Tests

- **Database** — `HIST-04` (the search, through a request that touches a record the reader may see and one they may
  not; where a change lives; the names; that the lookups are open to no one). Ten sabotages:
  `the-log-search-finds-what-the-reader-may-not-see`, `the-log-search-ignores-the-words`,
  `the-log-total-ignores-the-search`, `the-log-search-matches-ids`, `a-one-letter-search-is-run`,
  `a-contacts-line-has-no-home`, `a-home-is-named-to-anyone`, `a-changed-reference-carries-no-name`,
  `a-record-is-named-to-anyone`, `the-logs-helpers-are-open-to-anyone`.
- **Unit** — three files, 33 tests, English and Arabic:
  `landing-69-since-is-the-whole-day-and-a-search-has-its-words`,
  `landing-69-the-activity-page-asks-for-the-whole-day-and-the-search`,
  `landing-69-the-activity-log-is-searched-and-its-rows-open-and-name`. Sabotages: `tests/sabotage/landing-69.mjs` (16).
- **Browser** — `tests/e2e/landing-69-activity-search-links-and-names.spec.ts` (one test, ending at 375 px),
  sabotages `tests/sabotage/landing-69-e2e.mjs` (4).

## Verification (the builder's machine — a cloud container, plain Postgres 16, made-up data)

| Check | Result |
| --- | --- |
| Base is Landing 66's head, itself on `v2/main` (`04055fa`) | yes |
| `pnpm typecheck` · `pnpm lint` · `pnpm format:check` · `pnpm checks` | exit 0 · exit 0 · exit 0 · 19 green |
| Unit tests (`pnpm test`) | 2,096 passed, 0 failed (273 files; Landing 66's 2,063 + 33) |
| SQL suite, a fresh database from zero, plain Postgres 16 | 407 passed, 0 failed (Landing 66's 406 + `HIST-04`) |
| Sabotage — unit, check and lint: every one this change could have broken since Landing 66, the 16 new ones among them | 161 sabotages, 164 target runs, all red as they must be |
| Sabotage — SQL: the 10 new ones | all red as they must be |
| Browser test and its 4 sabotages | **written, not run here** — they need the Supabase stack, which was not this builder's to start on the shared machine. The automatic checks on GitHub run them. |
| `database.types.ts` against the generator | **not run here** (the generator needs the stack): `p_q` was added by hand in the generator's form. GitHub's "types match the migrations" check decides. |
| The SQL suite on the Supabase stack, and Supabase's advisors | **not run here** — GitHub runs them. |

## Live checks, after it is live — for Rocky (nothing here changes anything)

1. Activity → Changes: type part of a TEST organisation's name in Search, press Enter. Only lines that say it are
   listed, and the address ends in `q=…`.
2. Clear the search. Set Since to today: this morning's changes are listed.
3. Find a "Contact added" or "Contact changed" line: its title is a link, and it opens that contact's organisation.
4. Find a line where a side's Tier or Type changed: it reads "Tier: — → Basic" (the tier's name), not "— → —".
5. Search for words nothing says: "Nothing in the log matches", with Clear filters.
6. On a phone: the four boxes stack, and nothing scrolls sideways.
