// Landing 72 (the November review, R6 and R8) · the server's and the browser's part of sign-in hardening: the door
// gives one answer when the setting is on (and says why when it is off, as it was drawn), and every cookie the app
// writes carries its flags. Each sabotage takes one of those back; the test named must go red for it. The database's
// part (R6's lock, R7): LOCK-02, LOCK-03 and their own sabotages under supabase/tests/sabotage.
const PASSWORD = 'src/core/auth/password-actions.ts';
const CODE = 'src/core/auth/actions.ts';
const APP = 'src/core/settings/app.ts';
const FLAGS = 'src/core/http/cookie-flags.ts';
const PROXY = 'src/core/db/proxy-session.ts';
const SERVER = 'src/core/db/server.ts';
const CLIENT = 'src/core/db/client.ts';
const PREFS = 'src/core/prefs/index.ts';
const DOOR = 'unit:tests/unit/auth/landing-72-the-door-gives-one-answer-when-switched-on.test.ts';
const COOKIES = 'unit:tests/unit/http/landing-72-every-cookie-carries-its-flags.test.ts';
const BROWSER = 'unit:tests/unit/http/landing-72-the-browser-writes-its-cookies-with-the-same-flags.test.ts';

export const sabotages = [
  // ---- R6
  {
    name: 'l72-the-switch-changes-nothing-at-the-door',
    breaks: [DOOR],
    expect: '> with one answer on, an e-mail not listed or switched off hears what a wrong password hears',
    edits: [
      {
        file: PASSWORD,
        find: 'if (!(await getAppSettings()).sign_in_one_answer) return null;',
        replace: 'if (state) return null;',
      },
    ],
  },
  {
    // the door gives one answer whatever the switch says: the words it was drawn with are gone
    name: 'l72-one-answer-whatever-the-switch',
    breaks: [DOOR],
    expect: '> as drawn, the door says why: not on the team list, switched off',
    edits: [
      { file: PASSWORD, find: '  if (!(await getAppSettings()).sign_in_one_answer) return null;\n', replace: '' },
    ],
  },
  {
    // an e-mail that is not listed never hears "too many attempts": the fifth try tells it from a listed one
    name: 'l72-a-locked-stranger-still-hears-wrong-password',
    breaks: [DOOR],
    expect: 'the try that locked it',
    edits: [
      {
        file: PASSWORD,
        find: "return limited.data === 'locked' ? 'rate_limited' : 'wrong_password';",
        replace: "return limited.data === 'never' ? 'rate_limited' : 'wrong_password';",
      },
    ],
  },
  {
    name: 'l72-the-code-door-still-says-why',
    breaks: [DOOR],
    expect: '> the emailed-code door, with one answer on, says "sent" to every e-mail',
    edits: [
      {
        file: CODE,
        find: 'if (refused && (await getAppSettings()).sign_in_one_answer) return { ok: true, email };',
        replace: '',
      },
    ],
  },
  {
    name: 'l72-the-switch-is-on-for-any-value',
    breaks: [DOOR],
    expect: 'only a plain true switches it on',
    edits: [
      {
        file: APP,
        find: "sign_in_one_answer: v['auth.sign_in_one_answer'] === true,",
        replace: "sign_in_one_answer: !!v['auth.sign_in_one_answer'],",
      },
    ],
  },
  // ---- R8
  {
    name: 'l72-no-cookie-is-ever-secure',
    breaks: [COOKIES],
    expect: '> the rule: Secure on https only, SameSite=Lax, the whole app',
    edits: [
      {
        file: FLAGS,
        find: "return { path: '/', sameSite: 'lax', secure: https };",
        replace: "return { path: '/', sameSite: 'lax', secure: false };",
      },
    ],
  },
  {
    name: 'l72-the-proxy-leaves-the-library-defaults',
    breaks: [COOKIES],
    expect: 'the session cookie options',
    edits: [
      {
        file: PROXY,
        find: '    cookieOptions: sessionCookieOptions(isHttps(request.nextUrl.protocol)),\n',
        replace: '',
      },
    ],
  },
  {
    // Secure on plain http: a browser that does not keep such a cookie signs the builder out at every refresh
    name: 'l72-a-plain-address-gets-a-secure-session',
    breaks: [COOKIES],
    expect: "> on a builder's plain http address nothing is Secure, so the browser keeps the session",
    edits: [
      {
        file: PROXY,
        find: '    cookieOptions: sessionCookieOptions(isHttps(request.nextUrl.protocol)),\n',
        replace: '    cookieOptions: sessionCookieOptions(true),\n',
      },
    ],
  },
  {
    name: 'l72-the-still-in-use-mark-loses-its-flags',
    breaks: [COOKIES],
    expect: 'the mark only the server reads',
    edits: [
      {
        file: PROXY,
        find: '          ...sessionCookieOptions(isHttps(request.nextUrl.protocol)),\n',
        replace: '',
      },
    ],
  },
  {
    name: 'l72-the-server-leaves-the-library-defaults',
    breaks: [COOKIES],
    expect: 'https at the front door',
    edits: [{ file: SERVER, find: '    cookieOptions: sessionCookieOptions(https),\n', replace: '' }],
  },
  {
    name: 'l72-the-browser-leaves-the-library-defaults',
    breaks: [BROWSER],
    expect: '> on https: the session the browser refreshes is Secure, SameSite=Lax',
    edits: [
      {
        file: CLIENT,
        find: "    cookieOptions: sessionCookieOptions(typeof window !== 'undefined' && isHttps(window.location.protocol)),\n",
        replace: '',
      },
    ],
  },
  {
    name: 'l72-the-look-cookies-are-never-secure',
    breaks: [BROWSER],
    expect: '> on https: the session the browser refreshes is Secure, SameSite=Lax',
    edits: [
      {
        file: PREFS,
        find: 'cookieAttributes(isHttps(window.location.protocol))',
        replace: 'cookieAttributes(false)',
      },
    ],
  },
];
