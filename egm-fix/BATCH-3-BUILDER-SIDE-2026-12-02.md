# Batch 3 — Settings, Arabic, journeys (builder's side)

| | |
|---|---|
| **Date** | 2 Dec 2026 |
| **Roles used** | none signed in (see F-B3-01); signed-out visitor only |
| **Width** | 1919 px (headless Chromium, viewport set to 1919×1080); no 375 px pass |
| **Head verified** | eb69b3de: main's head on GitHub at the start of the batch. The hash is not shown in the app. |
| **Live site** | https://www.directksab2b.com — serves the Direct Corporate Workspace; the sign-in page title is "Sign in · Direct Corporate Workspace" |

REPORT-ONLY. No code was changed. Nothing was written to the live database. No function was created. No sign-in
setting was touched. No password was typed. Nothing was submitted.

## Tested: 18 cells

- **S1–S12:** 12 cells.
- **C-3a:** the email field only; no submit.
- **C-3c:** looked at the set-password link; not pressed.
- **C-3d:** the language control.
- **L30, C30, B30:** the sign-in page looks.

## Findings: 4

| # | Severity | Short name |
|---|---|---|
| F-B3-01 | blocks work | No saved Admin session in this browser |
| F-B3-02 | cosmetic | Set-password link takes the whole sentence |
| F-B3-03 | cosmetic | Arabization of the sign-in page |
| F-B3-04 | cosmetic | Not checked: the signed-in theme setting |

## What passed

- **S1–S12 (signed out):** all 12 addresses lead to sign-in, in 0.4–2.2 s each. No content shows, no blank page, no
  Not found.
  - /my-day → `/sign-in?next=%2Fmy-day`
  - /tasks → `/sign-in?next=%2Ftasks`
  - /clients → `/sign-in?next=%2Fclients`
  - /suppliers → `/sign-in?next=%2Fsuppliers`
  - /pipeline → `/sign-in?next=%2Fpipeline`
  - /finance → `/sign-in?next=%2Ffinance`
  - /kpis → `/sign-in?next=%2Fkpis`
  - /settings → `/sign-in?next=%2Fsettings`
  - /profile → `/sign-in?next=%2Fprofile`
  - /files → `/sign-in?next=%2Ffiles`
  - /codes → `/sign-in?next=%2Fcodes`
  - /reports → `/sign-in?next=%2Freports`
- **C-3a:** the Work email field takes an address typed into it. The address was cleared afterwards and nothing was
  submitted.
- **C-3c:** the set-password link is present. Its label: "Have a temporary password? Set your password". Not pressed.
- **C-3d:** the language control is a button in the top corner. In English it reads "العربية" and sits top right
  (x 1792, y 24). In Arabic it reads "English" and sits top left (x 40, y 24).
  - Pressing it re-renders the page in Arabic: `lang=ar`, `dir=rtl`.
  - Pressing it again brings English back: `lang=en`, `dir=ltr`. The known label "Work email" reads English again.
- **L30 (English look):** one finished screen.
  - Brand panel on the left, form card centred on the right, the main action (Sign in, accent colour) stands out.
  - No sideways scroll, no clipped text, no console errors.
  - Screenshot: `L30-signin-en-1919.png`.
- **B30 (Arabic look):**
  - **Mirroring:** the brand panel moves to the right edge and the form to the left; text is aligned right; the
    language button is mirrored to the top left.
  - **Shaping:** the Arabic letters join properly.
  - **Mixed content:** the footer "© 2026 دايركت للشركات" reads in the right order.
  - **Clipping:** no clipping and no sideways scroll.
  - Screenshot: `B30-signin-ar-1919.png`.
- **C30 (English wording):** no jargon, no raw key, no lecture banner.
  - "Forgot your password? Ask your admin." is plain.
- **W3 (backfill stays absent), known-absent look:** no backfill page is registered in the live access list.
  - Route-level check signed out: every address leads to sign-in, so absence in nav, Files and Settings could not be
    looked at.
  - Recorded as a partial look, not passed.

**Batch 0 values, confirmed in the live database (read-only; not a substitute for the screen cells):**
- Weekly review nudge time: 11:00 (default 11:00).
- work.week_starts_on: sunday.
- Default theme: light.
- Workspace Arabic switch: off.
- TEST managers: Member → Manager, Commercial → Manager, Manager → Head; Admin, Head and Viewer have none.
- Achievement categories active: 35.
- TEST Commercial's weekly-unlogged notification is ON (`alert_weekly_unlogged: in_app true`, last changed 12 Nov). The
  N5 kind-off for CO has therefore not been applied yet.
- No TEST person has a start page set.
- TEST Member's saved language is `en` and density `comfortable`.

## What failed

**F-B3-01**
- **Page:** every signed-in page in Brief 3 (§A /profile, §B Settings groups, §C person record, Recently deleted,
  Redirects G1–G8, §D Arabic pass, §E Shell, §F Journeys, §G Misuse, §H Mirror-breaker, §I Refusals).
- **Control:** Sign in.
- **Steps:**
  1. Open https://www.directksab2b.com/sign-in in this session's browser.
  2. Look for a saved session or saved login.
- **What happened:** this session's browser holds no saved session for the live site, and no password is stored in
  this environment. The brief's own rule applies: "If the page asks for a password with no saved login, stop the line
  and report — do not invent or type one." Every signed-in cell is stopped.
- **What should happen:** the run signs in as Admin through a saved session.
- **Severity:** blocks work. Every signed-in cell in this brief is unrunnable from this session.
- **Role + width:** signed-out visitor, 1919 px.
- **Batch:** Batch 3. Date: 2 Dec 2026. **Seed row:** none.

**F-B3-02**
- **Page:** /sign-in.
- **Look:** C30.
- **Checklist item:** C1, wording and links.
- **Steps:**
  1. Open /sign-in signed out.
  2. Look at the set-password line.
- **What happened:** the whole sentence "Have a temporary password? Set your password" is one underlined link. The
  question part is part of the link too.
- **What should happen:** only the action words ("Set your password") are the link, with the question as plain text.
- **Severity:** cosmetic.
- **Role + width:** signed-out visitor, 1919 px.
- **Batch:** Batch 3. Date: 2 Dec 2026. **Seed row:** none.

**F-B3-03**
- **Page:** /sign-in (Arabic).
- **Look:** B30.
- **Checklist item:** 5, Arabic wording (Arabization, not translation).
- **Steps:**
  1. Open /sign-in signed out.
  2. Press "العربية".
  3. Read every line.
- **What happened:** three lines read as word-for-word translations:
  - «لديك كلمة مرور مؤقتة؟ عيّن كلمة مرورك» — "عيّن" is literal for "set". Natural Arabic: «أنشئ كلمة المرور».
  - «مساحة العمل» is a calque of "Workspace". The owner chooses the proper term (for example «منصّة العمل»).
  - «البريد الإلكتروني للعمل» is longer than natural; «بريد العمل» is the usual form.
- **What should happen:** proper Arabic terms, agreed by the owner and Rocky.
- **Severity:** cosmetic.
- **Role + width:** signed-out visitor, 1919 px.
- **Batch:** Batch 3. Date: 2 Dec 2026. **Seed row:** none.

**F-B3-04 (missing, recorded per the brief)**
- **Page:** /settings/app and /profile.
- **Look:** E7 and E8.
- **Checklist item:** default theme and the theme the screen actually shows.
- **Steps:**
  1. Read the default-theme setting in the live database: light.
- **What happened:** the theme the signed-in screen renders cannot be seen, because of F-B3-01. Only the stored value
  was confirmed.
- **What should happen:** the stored value and the theme on screen are both recorded.
- **Severity:** cosmetic. It is a missing look, not a defect.
- **Role + width:** none, 1919 px.
- **Batch:** Batch 3. Date: 2 Dec 2026. **Seed row:** none.

## What is missing (blocked by F-B3-01; findings, not skips)

**Profile and Settings**
- §A A-1 to A-14 (/profile, ME and AD).
- §B B-1 to B-6 (all six Settings groups), including the B-2c nudge-time and B-2d workspace Arabic switch attacks.

**Records and redirects**
- §C C-1 (person record).
- §C C-2 (Recently deleted).
- §C C-3b (submit).
- §C C-4 G1–G8 (redirects need a signed-in role).

**Arabic and shell**
- §D D-1 to D-5 and H1–H5 (Arabic pass, signed in).
- §E E-1 to E-9 (shell).

**Journeys, misuse and refusals**
- §F J1–J6, J8, J9.
- §G U1–U9.
- §H K1–K10.
- §I X1–X4.

**Looks**
- L1, L21–L29, L31–L35, with their C and B pairs.
- E7, E8.
- O look: only the sign-in page was seen, and nothing odd was found on it.

**Other blocked items**
- **Codes:** not confirmed. The live database table holding the Batch 0 value of 36 codes was not identified in the
  time; the table first queried holds 0.

## Restores done

None needed. Nothing was changed: no setting, notification kind, name or start page was touched.

## Back on Admin

Not applicable. This session never signed in. The signed-out browser was closed at the end.

## Cleanup done

None needed. No record was made or removed. Recently Deleted was not checked (signed in only).

## Thursday items

- **N7:** not provable in this round from this session (signed out).
- **T5:** no Later press was made.
- **CO kind restore:** not applicable. The CO kind was not switched off; the database shows it still on.

## Next

The signed-in cells of Brief 3 move to the side holding the saved Admin session (Rocky's browser).

One point to settle first: the brief names the Admin login as business@directksa.com. The repo's standing notes
(CLAUDE.md, D13) record business@ as the QA test account and aboelmagd@ as the owner's admin account. Confirm which
account the round runs as before the signed-in cells.
