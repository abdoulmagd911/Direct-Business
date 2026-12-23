# Landing 80 — Themes

23 Dec 2026 · target `v2/main` · branch `v2/l-landing-80-themes` · by pull request · decisions V674 and V675. The branch
stands on Landing 75 (and so on 74 and 65); its pull request also shows their commits until they are merged.

Ordered by the owner on 23 Dec 2026 for lane V. It follows design boards 53 to 56 and extends what was there (V636,
V641): the five modes, their cards on My profile and the colour tokens. No second theme system.

## What it is

**My profile → Look** (`/profile/look`, everyone's own). A mode, an accent, and a small picture of the app in both.
Nothing changes until Apply, which saves the two together with one Undo. The five cards on My profile still change the
mode at once, as before; a button beside them opens Look.

**Settings → Look** (admins). Accents are added, renamed in both languages, recoloured, put in order, hidden and removed;
each mode is switched on or off; and three choices: the mode new people start with, their accent, and what each person
may change (mode and accent, mode only, nothing). One Save, one Undo. What new people start with is locked.

**The device's own colours** ("System" until now) is called **Device**, the board's word.

## A colour nobody could read is refused

Every accent must reach 4.5 to 1 (AA) as a button under white words, and as words in Light and in Dark. The reason stands
under the row in plain words, Save is off, and the database refuses the same colour by any door. The seven starting
accents pass. #FBAE16 is too light; #000000 is too dark. A unit test checks thirteen pairs of words and ground, in both
modes, for every allowed colour of an even sample of the whole range.

The app's own orange missed the rule in one place: as words in Light on the page's grey it was 4.48 to 1. Those words now
take the deeper orange that Direct already used (#B23D0A, 5.45 to 1). Orange buttons are unchanged.

## Differences from the boards

- Five modes are listed, not three: Direct and Turquoise exist and people wear them. An admin can switch each off.
- "Text on accent" is left out: White is the only answer that can pass (V675).
- An accent has two name boxes, English and Arabic.
- Order is changed by the arrows; there is no drag handle.
- "New people start with" offers Light, Dark and Direct: Device stays a personal choice, as before.

## Menu and button counts

No new entry in the main menu. Settings has one more page for admins (Look). My profile has one more button.

## Database

`20261224030000_core_look_accents.sql`: one column (`core.person_profile.accent`), the contrast rule, a check on the
setting, the door `api.look_save()`; `core.profile_update`, `core.me` and `core.app_settings` made again to carry the
accent and the look. `20261224030100_core_registry_sync.sql` is generated: the page, its levels, the settings.

Shared files touched: `registry.json`, `grants.expected` (+2 lines), `messages/en.json` and `ar.json`,
`database.types.ts` (+1 line), `src/app/layout.tsx`, `src/app/(app)/layout.tsx`, `settings/[group]/page.tsx`,
`tokens.json` and `tokens.css` (one colour), `ThemePicker.tsx`, `ProfileMenu.tsx`, `BottomBar.tsx`, `MyProfile.tsx`, `diff-words.ts`, the end of `DECISIONS.md`.

## Tests

- Database: `supabase/tests/settings/LOOK-01`, with six sabotages (`the-look-*`). That only an admin saves the look is
  held twice (its own door and the settings door under it), so no single break opens it.
- Unit: `tests/unit/look/` (two files), with seven sabotages (`l80-*`).
- Browser: `tests/e2e/landing-80-themes.spec.ts` (desktop, a second device, 375 px) and
  `landing-80-look-settings.alone.spec.ts` (the admin's clicks wide and on a phone, Arabic), with two sabotages.

## What is left open

The Arabic words are a draft, to be read by a person.
