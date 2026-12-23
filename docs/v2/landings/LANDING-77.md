# Landing 77 — Projects that open

**Decisions:** V706 to V709 · **Boards:** 34 to 39 · **Builder:** P · **Date:** 23 Dec 2026

## Why

The Projects page said "Being built". The database kept projects and their tasks, but nobody could open one, see how far
it had come or who was on it, and its statuses could be renamed only.

## What changes

1. **The Projects list**: a banner with the count; the views All, Open and Active and any view a person saves; filters
   for Status, Responsible, Partner and Type; every column orders the list. All of it is kept in the address. On a phone
   each project is a card.
2. **A project's page**: progress, tasks done, due day and status at the top; tasks ticked and added in place; updates;
   activity; its partner and the Pipeline card it comes from; its people; its files.
3. **New project and Edit**: one form at the side, with the columns and sections an admin added.
4. **Edit projects** (admins), from Edit columns on the list and Arrange on a project: statuses, list columns and page
   sections — added, renamed, put in order, hidden and removed by clicks.
5. **Settings › Projects**: what a member sees (the projects they are on, at the start).

## Gate card (V508)

| Role | Menu | Buttons on the list | Buttons on a project |
|---|---|---|---|
| Admin | +1 (Projects) | Edit columns, New project | Arrange, Edit |
| Head, manager | +1 | New project | Edit |
| Member | +1 | New project | Edit on their own; none on one they are only on |
| Viewer | +1 | none | none |

One main action on the list: New project.

## Shared files touched

`registry.json`, `grants.expected`, `database.types.ts`, `jsonb-columns.txt`, `messages/en.json` and `ar.json` (Projects'
own keys), `DECISIONS.md` (end), `START-HERE.md`, `src/ui/shell/nav.ts` (V709), `src/ui/entity-route.ts` and
`src/ui/record/CommentExtras.tsx` (a project's link). From Landing 76, moved into files of their own so both modules use
one: `EditRows.tsx`, `FilterMenu.tsx`. Overview is now the one page left unbuilt, so three menu tests name it; whoever
builds it takes it out of them. No new dependency.

## Verification

Local, 23 Dec 2026: types, lint, format, the checks, generated types and the registry — clean. Unit tests: 273 files,
2,136 tests, all passing. Database tests: 413 of 413 (PRJ-02, 03 and 04 new). Browser: four new tests (the list, a project
worked on a PC, a member, a phone at 375 px), one of Edit projects by clicks and one in Arabic, all passing; the menu,
shell and Pipeline tests again. Deliberate breaks proved red: six in the database, eight unit; four in the browser run
on GitHub.

The browser found two faults that are fixed: Arrange opened the form at its top instead of at the sections, and a phone
card stood in the middle instead of at the start.

**Not checked:** the full browser run is GitHub's. `nav-access` "Finance fills the lists beside the figures" fails on the
local machine, as in Landing 76. The Arabic words are a draft.

**Seen, not changed:** the quick add on Tasks cannot put a task on an internal project (it does not say what kind of work
it is, and the database refuses). Adding it from the project's page works. Recommended: the Tasks lane sends the
project's kind with the task.

## Live check

After the merge: as the TEST users, a TEST column and section added and used on a TEST project, a task ticked, a person
added, the project opened as that person, at desktop and phone width; then the column, the section and the project
taken away.
