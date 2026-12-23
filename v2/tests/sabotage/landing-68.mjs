// Landing 68 (the review of 2 Dec, findings B1 to B5 and B8) · My day and Tasks behaviour, the screen's part: a done
// task's tick unticks it, "The rest of today" opens as the person chose and its switch is named, Edit holds the
// partner, the project, the Responsible and the helpers, the weekly review keeps earlier tasks out of "Done this
// week", a refused number's error leaves when the number changes, and a page's own saved views do not wait for the
// saved ones. Each sabotage takes one of those back; the test named must go red for it. The database's part:
// TSK-08, REST-01, VIEW-02 and their own sabotages under supabase/tests/sabotage.
const TICK = 'src/modules/tasks/screens/StatusControl.tsx';
const BLOCK = 'src/modules/my-day/screens/TodayBlock.tsx';
const LOGIC = 'src/modules/my-day/logic.ts';
const RULES = 'src/modules/tasks/rules.ts';
const RECORD = 'src/modules/tasks/screens/TaskRecord.tsx';
const REVIEW = 'src/modules/weekly-review/screens/WeeklyReview.tsx';
const VIEWS = 'src/core/views/useSavedViews.ts';
const TEST = 'unit:tests/unit/tasks/landing-68-my-day-and-tasks-behave.test.tsx';

export const sabotages = [
  // ---- B1
  {
    name: 'l68-a-done-tick-is-a-picture-again',
    breaks: [TEST],
    expect: '> the tick of a done task is a button; it asks first, then reopens the task through the database',
    edits: [{ file: TICK, find: "  if (task.meaning === 'done') {", replace: "  if (task.meaning === 'never') {" }],
  },
  {
    name: 'l68-the-untick-does-not-ask',
    breaks: [TEST],
    expect: '> the tick of a done task is a button; it asks first, then reopens the task through the database',
    edits: [{ file: TICK, find: 'onClick={() => setUnticking(true)}', replace: 'onClick={() => void reopen()}' }],
  },
  {
    name: 'l68-the-screen-picks-the-status-itself',
    breaks: [TEST],
    expect: 'the database reopens it: the screen names no status',
    edits: [
      {
        file: TICK,
        find: "() => rpc('task_reopen', { p_id: task.id }) as Promise<{ request_id?: string | null }>,",
        replace:
          "() => rpc('task_status_set', { p_id: task.id, p_status: 'not_started' }) as Promise<{ request_id?: string | null }>,",
      },
    ],
  },
  // ---- B2
  {
    name: 'l68-an-unknown-answer-opens-the-boxes',
    breaks: [TEST],
    expect: '> it opens on what the database says for this person, and an answer that says nothing reads by kind',
    edits: [
      {
        file: LOGIC,
        find: "REST_VIEWS.find((v) => v === said) ?? 'kind';",
        replace: "REST_VIEWS.find((v) => v === said) ?? 'priority';",
      },
    ],
  },
  {
    name: 'l68-the-switch-has-no-name',
    breaks: [TEST],
    expect: '> the switch is named, in both languages',
    edits: [
      {
        file: BLOCK,
        find: "            {t('pages.myDay.today.groupBy')}\n          </span>",
        replace: '          </span>',
      },
    ],
  },
  {
    name: 'l68-the-choice-stays-in-the-browser-only',
    breaks: [TEST],
    expect: '> a choice is saved for the person, and leaves this browser once the database holds it',
    edits: [{ file: BLOCK, find: "      await rpc('my_day_view_set', { p_view: v });\n", replace: '' }],
  },
  {
    name: 'l68-a-saved-choice-is-left-in-the-browser',
    breaks: [TEST],
    expect: 'and gone once it is saved',
    edits: [{ file: BLOCK, find: '      clearRestView(v);\n', replace: '' }],
  },
  // ---- B8
  {
    name: 'l68-a-changed-partner-keeps-the-old-kind-of-work',
    breaks: [TEST],
    expect: '> only what changed is sent, with the kind of work that goes with it',
    edits: [
      {
        file: RULES,
        find: "  if (Object.keys(out).length) out.work_type = now.project || now.partner ? 'client' : 'internal';\n",
        replace: '',
      },
    ],
  },
  {
    name: 'l68-edit-has-no-partner-box',
    breaks: [TEST],
    expect: '> the form offers the partner, the project, the Responsible with Hand over, and the helpers',
    edits: [{ file: RECORD, find: '      {partnerOptions ? (', replace: '      {partnerOptions && false ? (' }],
  },
  {
    name: 'l68-edit-offers-hand-over-to-anyone',
    breaks: [TEST],
    expect: '> someone who may not hand over or change helpers is offered neither, and still edits the rest',
    edits: [{ file: RECORD, find: '              {onHandOver ? (', replace: '              {onHandOver || true ? (' }],
  },
  // ---- B3
  {
    name: 'l68-earlier-tasks-read-as-done-this-week',
    breaks: [TEST],
    expect: '> a task finished before this week sits under its own heading, never under "Done this week"',
    edits: [{ file: REVIEW, find: '    (u.this_week ? rows : earlier).push({', replace: '    rows.push({' }],
  },
  // ---- B4
  {
    name: 'l68-a-refused-number-stays-refused',
    breaks: [TEST],
    expect: '> "Enter a number" leaves as soon as a refused number is changed',
    edits: [{ file: REVIEW, find: '                setNumberBad(false);\n', replace: '' }],
  },
  // ---- B5
  {
    name: 'l68-the-pages-own-views-wait-for-the-read',
    breaks: [TEST],
    expect: '> Starred, Need help and Mine are drawn while the saved views are still being read',
    edits: [
      {
        file: VIEWS,
        find: '    views: [...builtIn, ...(views ?? [])],',
        replace: '    views: views === null ? [] : [...builtIn, ...views],',
      },
    ],
  },
];
