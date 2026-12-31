// Sabotages for the sign-in E2E specs (P3-2): each plants one mistake in the app and the named spec must go red for
// that reason. The runner builds the app first, so every edit still compiles. Run: node scripts/sabotage.mjs --kind e2e
const e2e = (spec) => `e2e:tests/e2e/${spec}.spec.ts`;
const REFUSAL_LINE = "getByRole('main').getByRole('alert')";

export const sabotages = [
  {
    name: 'e2e-first-page-draws-nothing',
    breaks: [e2e('the-app-serves-its-first-page')],
    expect: 'Direct Corporate Workspace',
    edits: [
      {
        file: 'src/modules/org/screens/SignIn.tsx',
        find: `{t('sign_in.heading.lead')} <span className="door-heading-pill">{t('sign_in.heading.pill')}</span>`,
        replace: '{null}',
      },
    ],
  },
  {
    name: 'e2e-sign-in-forgets-the-device',
    breaks: [e2e('an-allowed-email-signs-in-with-the-emailed-code')],
    expect: 'signs in',
    edits: [
      {
        file: 'src/core/auth/actions.ts',
        find: "const done = await db.rpc('sign_in_complete', {",
        replace: "const done = await serviceDb().rpc('sign_in_complete', {",
      },
      {
        file: 'src/core/auth/password-actions.ts',
        find: "  }\n  const done = await db.rpc('sign_in_complete', {",
        replace: "  }\n  const done = await serviceDb().rpc('sign_in_complete', {",
      },
    ],
  },
  {
    name: 'e2e-codes-for-anyone',
    // Both doors: the code door's spec runs under SIGN_IN_METHOD=code; password.spec.ts holds the same promise.
    breaks: [e2e('password'), e2e('a-switched-off-person-is-refused-at-once-with-the-message')],
    expect: REFUSAL_LINE,
    edits: [
      {
        file: 'src/core/auth/actions.ts',
        find: "if (check.data === 'not_listed' || check.data === 'switched_off') return { ok: false, error: check.data };",
        replace: '',
      },
      {
        file: 'src/core/auth/actions.ts',
        find: "if (check.data !== 'allowed') return { ok: false, error: 'unavailable' };",
        replace: "if (!check.data) return { ok: false, error: 'unavailable' };",
      },
      {
        file: 'src/core/auth/password-actions.ts',
        find: "if (check.data === 'not_listed' || check.data === 'switched_off') return { ok: false, error: check.data };",
        replace: '',
      },
      {
        file: 'src/core/auth/password-actions.ts',
        find: "if (check.data !== 'allowed') return { ok: false, error: 'unavailable' };",
        replace: "if (!check.data) return { ok: false, error: 'unavailable' };",
      },
    ],
  },
  // ---- the password door (owner, 29 Sep 13:50)
  {
    name: 'password-too-short-accepted',
    breaks: [e2e('password')],
    expect: 'the server refuses a short password',
    edits: [
      {
        file: 'src/core/auth/password-rules.ts',
        find: '[...password].length < MIN_PASSWORD',
        replace: '[...password].length < 1',
      },
    ],
  },
  {
    name: 'a-forgotten-password-cannot-be-reset',
    breaks: [e2e('password')],
    expect: 'a password they hold is replaced only after a second question',
    edits: [
      {
        file: 'src/modules/org/screens/PersonRecord.tsx',
        find: "e.key !== 'person_password.has_one') throw e;",
        replace: "e.key !== 'person_password.none') throw e;",
      },
    ],
  },
  {
    name: 'must-change-not-enforced',
    breaks: [e2e('password')],
    expect: 'set-password',
    edits: [
      {
        file: 'src/core/auth/require-me.ts',
        find: "if (me.status === 'must_change_password') redirect(`${CHANGE_PASSWORD_PATH}?next=${encodeURIComponent(here)}`);",
        replace: "if (me.status === 'must_change_password') return me as never;",
      },
    ],
  },
  {
    name: 'e2e-deep-links-forget-where',
    breaks: [e2e('a-signed-out-deep-link-returns-to-the-same-address')],
    expect: 'next=%2Ftasks%2Fsome-task',
    edits: [
      {
        file: 'src/core/db/proxy-session.ts',
        find: 'return redirectWith(request, response, `${to}?next=${encodeURIComponent(here)}`);',
        replace: 'return redirectWith(request, response, `${to}?next=%2F`);',
      },
    ],
  },
  {
    name: 'e2e-gate-draws-first',
    breaks: [e2e('no-content-is-drawn-before-me-is-known')],
    expect: 'a refused session gets no content',
    edits: [
      {
        file: 'src/core/auth/require-me.ts',
        find: "if (me.status !== 'ok') redirect(`/auth/sign-out?next=${encodeURIComponent(here)}`);",
        replace: "if (me.status !== 'ok') return me as never;",
      },
    ],
  },
  {
    name: 'e2e-gate-lets-refusals-in',
    breaks: [e2e('a-device-idle-for-31-days-asks-for-a-new-code-while-one-used-yesterday-does-not')],
    expect: 'the idle device asks for a new code',
    edits: [
      {
        file: 'src/core/auth/require-me.ts',
        find: "if (me.status !== 'ok') redirect(",
        replace: "if (me.status === 'not_listed' || me.status === 'switched_off') redirect(",
      },
      { file: 'src/core/auth/require-me.ts', find: '  return me;', replace: '  return me as never;' },
      {
        file: 'src/core/db/proxy-session.ts',
        find: "if (state === 'signed_out') {",
        replace: "if (state === 'never') {",
      },
    ],
  },
  {
    name: 'e2e-refused-devices-not-told-why',
    breaks: [
      e2e('signing-out-a-device-from-another-refuses-its-next-request'),
      e2e('an-admin-signing-a-person-out-refuses-their-next-request'),
    ],
    expect: REFUSAL_LINE,
    edits: [
      {
        file: 'src/app/auth/sign-out/route.ts',
        find: "if (reason) params.set('reason', reason);",
        replace: 'void reason;',
      },
    ],
  },
  {
    name: 'e2e-removed-email-not-banned',
    breaks: [e2e('an-admin-allows-an-email-and-removing-it-refuses-its-sign-in')],
    expect: "the removed email's auth user is banned",
    edits: [
      {
        file: 'src/core/auth/allow-list.ts',
        find: 'for (const authUserId of removed.ban) await setBanned(authUserId, true);',
        replace: 'for (const authUserId of removed.ban) void authUserId;',
      },
    ],
  },
  {
    name: 'e2e-undo-leaves-the-ban',
    breaks: [
      e2e('undoing-an-email-removal-lifts-its-ban'),
      e2e('undoing-a-switch-off-lifts-its-ban-and-the-person-signs-in-again'),
    ],
    expect: 'lifts the ban',
    edits: [
      {
        file: 'src/core/auth/allow-list.ts',
        find: 'for (const personId of done.auth_resync ?? []) synced += (await syncPerson(personId)).synced;',
        replace: 'for (const personId of done.auth_resync ?? []) void personId;',
      },
    ],
  },
  {
    // V166, V441: the database decides and logs, but only the server's secret key puts the password into Auth.
    name: 'e2e-password-never-reaches-auth',
    breaks: [e2e('an-admin-generates-a-temporary-password-that-must-be-changed-first')],
    expect: 'Auth took the generated password',
    edits: [
      {
        file: 'src/core/auth/allow-list.ts',
        find: 'await serviceDb().auth.admin.updateUserById(authUserId, { password, email_confirm: true });',
        replace: '{ error: null } as { error: null | { message: string } }; void authUserId;',
      },
    ],
  },
  {
    name: 'change-password-skips-the-current',
    breaks: [e2e('password')],
    expect: 'the current password is checked',
    edits: [
      {
        file: 'src/core/auth/password-actions.ts',
        find: "  const check = await changeWithCurrent(email, String(rawCurrent ?? ''), password);\n",
        replace:
          "  const check = ((await db.auth.updateUser({ password })).error ? 'unavailable' : 'ok') as 'ok' | 'wrong' | 'unavailable';\n  void changeWithCurrent;\n",
      },
    ],
  },
  // ---- the 17:22 audit (V172): too many tries, and a server action called by its ID keeps its rules
  {
    name: 'e2e-a-locked-email-reads-as-a-broken-server',
    breaks: [e2e('five-wrong-passwords-lock-the-email-for-fifteen-minutes')],
    expect: 'and the right password is refused in the same words',
    edits: [
      {
        file: 'src/core/auth/password-actions.ts',
        find: "  if (check.data === 'locked' || check.data === 'rate_limited') return { ok: false, error: 'rate_limited' };\n",
        replace: '',
      },
    ],
  },
  {
    name: 'e2e-own-password-without-the-rule',
    breaks: [e2e('a-server-action-called-by-its-id-keeps-its-rules')],
    expect: 'setOwnPassword sets a password only when the database says a change is due',
    edits: [
      {
        file: 'src/core/auth/password-actions.ts',
        find: "  if (status === 'ok') return { ok: false, error: 'not_needed' };\n  if (status !== 'must_change_password') return { ok: false, error: 'not_signed_in' };\n",
        replace:
          "  if (status !== 'ok' && status !== 'must_change_password') return { ok: false, error: 'not_signed_in' };\n",
      },
    ],
  },
  {
    name: 'e2e-a-code-checked-while-the-door-is-off',
    breaks: [e2e('a-server-action-called-by-its-id-keeps-its-rules')],
    expect: 'verifyCode refuses while the door is off',
    edits: [
      {
        file: 'src/core/auth/actions.ts',
        find: "  if (!(await signInMethods()).code) return { ok: false, error: 'code_off' };\n",
        replace: '',
      },
    ],
  },
  {
    name: 'e2e-a-wrong-current-password-is-not-counted',
    breaks: [e2e('a-server-action-called-by-its-id-keeps-its-rules')],
    expect: 'a wrong current password counts as a wrong password: the fifth locks the e-mail',
    edits: [
      {
        file: 'src/core/auth/password-actions.ts',
        find: "    const counted = await serviceDb().rpc('sign_in_password_refused', {\n      p_email: email,\n      p_detail: 'invalid_credentials',\n      p_user_agent: ua ?? undefined,\n    });\n",
        replace: '    const counted = { data: String(ua).slice(0, 0) as string };\n',
      },
    ],
  },
  {
    name: 'e2e-a-prefetch-signs-the-browser-out',
    breaks: [e2e('a-background-request-never-loses-the-reason-for-a-refusal')],
    expect: 'the real visit is still told why',
    edits: [
      {
        file: 'src/app/auth/sign-out/route.ts',
        find: '  if (isBackground(request)) return goTo(`/sign-in?${params}`);\n',
        replace: '',
      },
    ],
  },
  {
    name: 'e2e-everyone-gets-nothing',
    breaks: [e2e('generate-for-everyone-without-a-password.alone')],
    expect: 'everyone without a password gets one',
    edits: [
      {
        file: 'src/core/auth/allow-list.ts',
        find: '      out.push({ ...p, temporary_password });\n',
        replace: '      if (!temporary_password) out.push({ ...p, temporary_password });\n',
      },
    ],
  },
  {
    // ACC-100: a switch-off bans in the same call, so Auth never lags behind the database.
    name: 'e2e-switch-leaves-auth-behind',
    breaks: [e2e('undoing-a-switch-off-lifts-its-ban-and-the-person-signs-in-again')],
    expect: 'the switch-off bans the auth user',
    edits: [
      {
        file: 'src/core/auth/allow-list.ts',
        find: 'return { ...done, ...(await syncPerson(personId)) };',
        replace: 'return { ...done, synced: 0 };',
      },
    ],
  },
  {
    // ACC-021: the server signs the other devices out when the person changes their own password.
    name: 'e2e-own-password-keeps-the-other-devices',
    breaks: [e2e('changing-your-own-password-signs-your-other-devices-out')],
    expect: 'the other device is signed out',
    edits: [
      {
        file: 'src/core/auth/password-actions.ts',
        find: "const { error } = await serviceDb().rpc('own_password_set', {",
        replace: "const { error } = await serviceDb().rpc('password_changed', { p_auth_user: authUserId }); void ({",
      },
    ],
  },
  {
    // ACC-093: the new person's e-mail is linked to its auth user in the same call.
    name: 'e2e-a-new-person-without-a-sign-in',
    breaks: [e2e('adding-a-person-with-an-email-is-one-request')],
    expect: 'the e-mail has its sign-in',
    edits: [
      {
        file: 'src/core/auth/allow-list.ts',
        find: 'const authUserId = email ? await linkAuthUser(db, email) : null;',
        replace: 'const authUserId = null; void linkAuthUser;',
      },
    ],
  },
  {
    name: 'e2e-a-taken-email-reads-as-a-broken-server',
    breaks: [e2e('an-email-already-held-is-named-and-nobody-is-added')],
    expect: 'That email already belongs to',
    edits: [
      {
        file: 'src/modules/org/screens/OrgAccess.tsx',
        find: 'if (!body.ok) throw new DbError(body.error.kind, body.error.key, body.error.detail);',
        replace: 'if (!body.ok) throw new Error(body.error.key);',
      },
    ],
  },
  {
    // QA-561: the Sign out redirect built from the server's own host again — the CSP blocks it and the page stays.
    name: 'e2e-sign-out-redirects-to-the-server-host',
    breaks: [e2e('the-real-sign-out-button-lands-on-sign-in-with-nothing-left')],
    expect: 'the browser lands on the sign-in page',
    edits: [
      {
        file: 'src/app/auth/sign-out/route.ts',
        find: 'export async function POST() {',
        replace: 'export async function POST(request: NextRequest) {',
      },
      {
        file: 'src/app/auth/sign-out/route.ts',
        find: "  return goTo('/sign-in', 303);",
        replace: "  return NextResponse.redirect(new URL('/sign-in', request.url), 303);",
      },
    ],
  },
];
