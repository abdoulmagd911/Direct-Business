# Landing 72 — sign-in hardening

23 Dec 2026 · base `v2/j-landing-71-numbers-dates` (Landing 71, on `04055fa`) · target `v2/main` · branch
`v2/j-landing-72-sign-in` · by pull request, after Landing 71.

From the fix plan of 2 Dec (`egm-fix/FIX-PLAN-2026-12-02.md`, "The November review … 42 findings routed"): the review's
R6, R7, R8 and R9. It follows V689 (new, this landing), V172 (too many tries), V213 (the door as drawn), V166 (e-mail
and password) and V97 (what can change is a setting).

The review's own text is not in the repository: each finding was read from the one line the plan gives it, then
looked for on today's code. **Nothing here was tried against the real sign-in service** (Supabase Auth): the
database's part was run on a plain Postgres, the server's part with stand-ins. GitHub's browser tests sign in for
real; until they are green this landing is built, not proven.

## What each finding was on today's code, and what changes

| Finding | On Landing 71's head | What changes |
| --- | --- | --- |
| **R6** Sign-in names which e-mails exist ("not listed", "switched off") versus "wrong password" | **Still there, as drawn.** The door answers "This email isn't on the team list" and "Your account is switched off" before any password is checked — the words of the approved board (V213). So anyone can ask the door whether an e-mail is on the team list. | **A setting**, Settings › People & access: "Sign-in gives one answer: it never says whether an email is on the team list". **Off** as shipped, so the door reads exactly as it was drawn. On, such an e-mail hears the words a wrong password hears, and is locked on its fifth try exactly as a listed e-mail is on its fifth wrong password; the emailed-code door (off today) says "sent" and sends nothing. The sign-in log still shows the admin the real reason. |
| **R7** (a) The lock is per e-mail only: anyone can lock a colleague | **Still there, by decision** (V172: the database counts per e-mail because Supabase's own limit sees the server's address, not the person's). Five wrong passwords at a colleague's e-mail lock it for fifteen minutes; a person already signed in keeps working; an admin lifts it at once by setting a password. | **Not changed** — see "Needs the owner's decision". |
| **R7** (b) Parallel tries might slip past | **Still there — shown.** The door asked "may this e-mail try?", Supabase checked the password, and only then was a wrong one written down. Twenty tries sent at the same moment were all let through to the password check (run here against a copy of the test database: 20 of 20 allowed). | **Fixed.** A try is written down the moment it is allowed, and one e-mail's checks are taken one at a time: of twenty sent at the same moment, **5 are allowed and 15 are refused** before any password is checked (run here the same way). The right password after four wrong ones still signs in. |
| **R8** (a) No cookie flags set | **Partly there.** The session cookie was written with the sign-in library's own defaults: SameSite=Lax and the whole app's path were set, **Secure was not**. The look-and-language cookies had no Secure either. (The site already tells browsers to use https only, so the gap was the first visit of a new browser.) | **Fixed.** Every cookie the app writes carries its flags by the app's own rule: Secure on an https address, SameSite=Lax. HttpOnly stays **off** the session cookie on purpose — the screens read the database from the browser as the signed-in person, so the browser must read its own session; the server's "still in use" mark keeps HttpOnly. |
| **R8** (b) `unsafe-inline` scripts allowed | **Still there, by decision** (W31, written in `security-headers.ts`: the page framework writes its own small inline scripts; a per-request nonce was judged not worth its cost in an internal app). | **Not changed** — see "Needs the owner's decision". Changing it blind could stop every page from starting; it needs a walk of every page in a real browser. |
| **R9** A session under 24 hours old may change its password without the current one | **Still there, as Supabase's own rule — by code reading; cannot be tried without the sign-in service.** The app's own Change password asks for the current password and checks it (My profile). But a session less than a day old may set a new password straight at Supabase, without the app. The setting that closes it is Supabase's own. | **Not changed** — see "Needs the owner's decision". No code in this repository can close it; and switching Supabase's setting on today would break the app's two password flows, which do not send the current password in the form that setting expects. |

## What changes, in the owner's words

1. **Many tries at once are counted.** Before, a program could send twenty passwords for one e-mail in the same
   second and have all twenty checked. Now the sixth is refused, as if they had been typed one after another.
2. **Nothing changes for a person signing in normally**: four wrong passwords and then the right one still signs in;
   the fifth wrong one still locks the e-mail for fifteen minutes, with the same sentence.
3. **A new switch for the admin**, Settings › People & access, off as shipped: "Sign-in gives one answer". Off,
   the door says "This email isn't on the team list" as today. On, it never says whether an e-mail is on the list.
4. **The session cookie is marked Secure** on the live site (https). Nobody sees a difference.

## Decisions taken (please confirm or overrule)

1. **R6 ships as a switch, off.** The door's words are an approved board (V213) and they help a colleague who typed
   the wrong address; the review asks for the opposite. Both are one click apart now. Nothing was removed.
2. **With one answer on, an e-mail that is not listed is locked after five tries**, not twenty. Otherwise the sixth
   try would tell a listed e-mail ("Too many attempts") from one that is not ("don't match").
3. **A try whose answer never came stays a wrong password** (the server stopped between asking and hearing). The safe
   side; it lapses with the fifteen minutes like any other.
4. **The lock's numbers are still V172's and still fixed in the database** — five wrong passwords, fifteen minutes,
   twenty checks. They were not made settings here: the door's sentence says "15 minutes" in words on an approved
   board, and a setting would have to change that sentence too. No new number was added by this landing.
5. **One older test changed by one line**: `tests/unit/prefs.test.ts` builds the app-wide settings by hand; the type
   gained `sign_in_one_answer`, so the made-up value gained `sign_in_one_answer: false`. `LOCK-01` is unchanged and
   green, and so is every older sabotage: the door's own refusal line was kept word for word, so
   `e2e-codes-for-anyone` (which removes it) still plants as it is.
6. **The Arabic name of the setting is a draft** for the Arabization pass: «تسجيل الدخول يعطي إجابة واحدة: لا يذكر إن
   كان البريد ضمن قائمة الفريق».

## Needs the owner's decision

- **R6 — switch "one answer" on?** **Recommendation:** leave it off while only the team knows the address; switch it
  on (one click, Settings › People & access) before the workspace's address is given to anyone outside Direct.
  One thing it cannot hide even when on: a refused e-mail is answered a little faster than a wrong password, because
  no password is checked for it.
- **R7 — may anyone lock a colleague's e-mail for fifteen minutes?** Today yes, by typing five wrong passwords.
  **Recommendation:** keep it. The other design (count per e-mail **and** per network address) lets a patient
  outsider try many more passwords, and needs the live host's address rules, which cannot be tried here. If it is
  ever abused: an admin sets the colleague a password and the lock is gone at once.
- **R7 — the lock's numbers as settings** (5 tries, 15 minutes, 20 checks)? **Recommendation:** yes, in a small
  landing of its own with the door's sentence ("Try again in N minutes"), after this one is live.
- **R8 — inline scripts.** **Recommendation:** leave as it is for go-live; do it as its own landing with a full walk
  of every page on a preview, because a mistake there stops the whole app from opening.
- **R9 — Supabase's "Require current password when changing password".** **Recommendation:** first a small landing
  that makes the app's two password flows send the current password the way that setting expects, tried on a preview;
  then the oversight switches the setting on in Supabase. Not before: switched on today it would stop people from
  changing their password. (Builders do not change hosted settings.)

## Database — forward-only

Migration `20261223170000_core_sign_in_counts_tries_and_one_answer.sql`:

- `core.sign_in_password_check`, `core.sign_in_password_refused`, `core.sign_in_complete` and `core.sign_in_limited`
  again: the statements of `20260929094000`, with the marked lines changed. `core.app_settings()` again: Landing 71's
  statement with one key added (`auth.sign_in_one_answer`).
- Two new internal functions, `core.sign_in_one_answer()` and `core.sign_in_try_take(text)`: callable by nobody
  (revoked from everyone; only the functions above call them).
- No table, no column, no constraint: a waiting try is a line of the sign-in log that already exists (result
  "wrong_password", detail "waiting"), settled or taken away when the answer comes.
- No signature or grant change: `supabase/grants.expected` and `src/core/db/database.types.ts` are **not** touched.

Migration `20261223170100_core_registry_sync.sql` (written by `pnpm registry:sync`): the new setting
`auth.sign_in_one_answer` (Settings › People & access), registered in `src/modules/org/module.ts`;
`supabase/registry.json` gains it.

> **For whoever merges this after another lane:** a registry sync migration lists every setting the tree knew when
> it was written and switches off any other. Finance's lane adds `finance.entry_negative_amounts` (its sync
> `20261223010100`) and the Tasks lane adds `my_day.rest_view` (its sync `20261223120100`); this branch's sync,
> stamped later, knows neither. When this branch is brought level with a `v2/main` that holds theirs, **delete this
> branch's `20261223170100_core_registry_sync.sql`, take `v2/main`'s `registry.json`, and run `pnpm registry:sync`
> again** — it writes a sync that knows all three. The branch is not merged yet, so replacing its own unmerged sync
> file is not editing a migration that has run anywhere. `REG-01` fails loudly if this step is missed.

## Tests

- **Database** — `LOCK-02` (tries sent together: five allowed, the sixth refused; an answer settles its line and adds
  none; four wrong then the right one signs in; one right and one wrong together; a failure of the service is no
  try; a wrong current password on My profile is written as before; a refused e-mail has no try waiting) and
  `LOCK-03` (off: says why, five tries lock nothing; only an admin switches it; on: the server is told before
  sign-in, an e-mail not listed and one switched off are locked on the fifth try like a listed one, the log keeps
  the reason; off again). `LOCK-01` unchanged. Seven sabotages: `a-try-is-counted-only-once-answered`,
  `an-answer-adds-a-second-line`, `a-sign-in-leaves-its-try-a-wrong-password`,
  `a-failure-to-reach-auth-stays-a-wrong-password`, `one-answer-locks-only-listed-emails`,
  `one-answer-never-reaches-the-server`, `an-unlisted-email-is-locked-whatever-the-setting`.
- **By hand, on a copy of the test database** (`/home/claude/lanes/numbers-tools/conc.sh` and `conc2.sh`, not in the
  repository): twenty checks of one e-mail on twenty connections at once. Before this landing: 20 allowed. With it:
  5 allowed, 15 refused. With the tries written down but **without** taking one e-mail's checks one at a time:
  8 allowed — which is why both halves are there. And twenty whole tries at once (the check, then the answer "wrong
  password"): 5 allowed, 15 refused, and exactly 5 wrong-password lines in the log, none left waiting. The test
  suite itself runs one connection at a time and cannot hold this; nothing in GitHub's checks does either.
- **Unit** — `landing-72-the-door-gives-one-answer-when-switched-on` (6 tests),
  `landing-72-every-cookie-carries-its-flags` (4 tests),
  `landing-72-the-browser-writes-its-cookies-with-the-same-flags` (2 tests). Sabotages:
  `tests/sabotage/landing-72.mjs` (12).
- **Browser** — `tests/e2e/landing-72-the-door-gives-one-answer.alone.spec.ts` (two tests; alone because it changes a
  setting of the whole app), sabotages `tests/sabotage/landing-72-e2e.mjs` (3).

## Simplicity gate (V633)

No page, menu entry or button added or removed. Settings › People & access: one more switch, for the admin
only. The sign-in page: no new word, no new control.

## Files

`v2/supabase/migrations/20261223170000_core_sign_in_counts_tries_and_one_answer.sql`,
`20261223170100_core_registry_sync.sql`, `v2/supabase/registry.json`; `v2/src/modules/org/module.ts`;
`v2/src/core/settings/app.ts`; `v2/src/core/auth/password-actions.ts`, `actions.ts`;
`v2/src/core/http/cookie-flags.ts` (new); `v2/src/core/db/proxy-session.ts`, `server.ts`, `client.ts`;
`v2/src/core/prefs/index.ts`; `v2/messages/en.json`, `ar.json` (one key each); the tests above;
`v2/tests/unit/prefs.test.ts` (one line); `docs/v2/DECISIONS.md` (V689) and this note.

## Verification (the builder's machine — a cloud container, plain Postgres 16, made-up data)

| Check | Result |
| --- | --- |
| Base is Landing 71's head, itself on `v2/main` (`04055fa`) | yes |
| `pnpm typecheck` · `pnpm lint` · `pnpm format:check` · `pnpm checks` · `pnpm registry:sync --check` | exit 0 · exit 0 · exit 0 · 19 green · agrees |
| Unit tests (`pnpm test`) | 2,048 passed, 0 failed (272 files; Landing 71's 2,036 + 12) |
| SQL suite, a fresh database from zero (325 migrations), plain Postgres 16 | 406 passed, 0 failed (`v2/main`'s 403 + `WEEK-01`, `LOCK-02`, `LOCK-03`) |
| `GRANTS-01` to `05`, `SEC-01`, `SEC-02` and `REG-01` (the grants snapshot, who may call what, the registry against the database) | green, inside the suite above |
| Sabotage — SQL: the 7 new ones, and the 15 older ones that re-issue a statement this landing or Landing 71 changed | all red as they must be |
| Sabotage — unit: the 12 new ones | all red as they must be |
| Sabotage — every unit, check and lint sabotage Landings 71 to 73 could have affected since `v2/main` (the runner's own choice, `--changed-since 04055fa`), run on Landing 73's head, which holds this landing | 396 sabotages, 399 target runs, all red as they must be |
| Every sabotage in the repository still finds the line it breaks | yes (0 no longer apply) |
| Twenty tries at the same moment, by hand | 5 allowed, 15 refused (20 allowed before) — see Tests |
| **The real sign-in service (Supabase Auth)** | **not run here.** No sign-in was made for real: the server's part ran against stand-ins. |
| Browser tests (2) and their 3 sabotages; the older sign-in browser tests (`password`, `five-wrong-passwords…`, `door`, `changing-your-own-password…` and the rest) | **written / not run here** — they need the Supabase stack, in use by the merge rehearsal. **GitHub's checks decide this landing**: they sign in for real. |
| `Secure` on the live site's cookies | **cannot tell without the live site** (the stand-in address here is plain http; the rule is held by unit tests for both kinds of address). |
| The SQL suite on the Supabase stack, Supabase's advisors, the types check | **not run here** — GitHub runs them. No signature changed, so `database.types.ts` is untouched. |
| Seen on a screen | **no** — no browser was run here. |

## Live checks, after it is live — for Rocky (TEST users and TEST data only)

1. Sign in as a TEST member with the right password: straight in, as before. On that person's record (Settings ›
   People & access → the person), the sign-in log shows one line for it, "Signed in" — no "Wrong password" beside it.
2. Sign out. Type the TEST member's e-mail with a wrong password four times: "That email and password don't match"
   each time. The fifth: "Too many attempts. Try again in 15 minutes or ask your admin." As the admin, set the
   person a new password: they can sign in at once.
3. Type an e-mail nobody has (made up): "This email isn't on the team list. Ask your admin to add you." — as today.
4. Settings › People & access as the admin: the switch "Sign-in gives one answer…" is there, off. Switch it on
   (give a reason). Sign out and type another made-up e-mail: now it says "That email and password don't match".
   Switch it off again unless the owner said to keep it on.
5. In the browser's own cookie list for the site (the padlock → Cookies): the cookie whose name starts with `sb-`
   shows "Secure" and "SameSite: Lax".
