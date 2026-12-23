// Landing 72 (the November review, R6 and R8) in the browser. Each sabotage takes one fix of the landing back on the
// way to the screen; the browser test named must go red for it, with the words given.
// The spec: tests/e2e/landing-72-the-door-gives-one-answer.alone.spec.ts.
const SPEC = 'e2e:tests/e2e/landing-72-the-door-gives-one-answer.alone.spec.ts';
const PASSWORD = 'src/core/auth/password-actions.ts';
const FLAGS = 'src/core/http/cookie-flags.ts';

export const sabotages = [
  {
    name: 'e2e-l72-the-switch-changes-nothing-at-the-door',
    breaks: [SPEC],
    expect: 'with one answer on, an e-mail that is not listed hears the wrong-password words',
    edits: [
      {
        file: PASSWORD,
        find: 'if (!(await getAppSettings()).sign_in_one_answer) return null;',
        replace: 'if (state) return null;',
      },
    ],
  },
  {
    name: 'e2e-l72-a-locked-stranger-still-hears-wrong-password',
    breaks: [SPEC],
    expect: "the fifth try locks an e-mail that is not listed, in the page's words",
    edits: [
      {
        file: PASSWORD,
        find: "return limited.data === 'locked' ? 'rate_limited' : 'wrong_password';",
        replace: "return limited.data === 'never' ? 'rate_limited' : 'wrong_password';",
      },
    ],
  },
  {
    // Secure on a plain address too
    name: 'e2e-l72-a-plain-address-gets-a-secure-session',
    breaks: [SPEC],
    expect: 'on a plain address the session is not Secure',
    edits: [
      {
        file: FLAGS,
        find: "return { path: '/', sameSite: 'lax', secure: https };",
        replace: "return { path: '/', sameSite: 'lax', secure: true };",
      },
    ],
  },
];
