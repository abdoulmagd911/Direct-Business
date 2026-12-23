/**
 * Landing 72 — sign-in hardening (the November review, R6 and R8), on the real stack.
 * As drawn, the door tells an e-mail that is not on the team list so. With "Sign-in gives one answer" switched on
 * (Settings › People & access) it hears the words a wrong password hears, and "Too many attempts" on its fifth
 * try — the try a listed e-mail hears it on with five wrong passwords; the sign-in log keeps the real reason. And the
 * session cookie of a signed-in person carries its flags. The first test changes a setting of the whole app, so the
 * file runs alone, after the others (playwright.config.ts, the `alone` project). Every value is made up.
 * The database's part: LOCK-02, LOCK-03. Sabotages: tests/sabotage/landing-72-e2e.mjs.
 */
import { expect, test, type Page } from '@playwright/test';
import { logOf, makePerson, signIn, sql, unlistedEmail } from './support/stack';

test.skip(process.env.SIGN_IN_METHOD === 'code', 'the code door is on instead');

const NOT_LISTED = "This email isn't on the team list. Ask your admin to add you.";
const NO_MATCH = "That email and password don't match. Try again or ask your admin to reset it.";
const TOO_MANY = 'Too many attempts. Try again in 15 minutes or ask your admin.';
const refusal = (page: Page) => page.getByRole('main').getByRole('alert');

async function tryPassword(page: Page, email: string, password: string) {
  await page.getByLabel('Work email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}

test('as drawn the door says why; with one answer on, every e-mail hears the same words and is locked on the same try', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const admin = await makePerson({ admin: true });
  const person = await makePerson();
  const stranger = unlistedEmail();
  await page.goto('/sign-in');
  await tryPassword(page, stranger, 'Not-the-password-0');
  await expect(refusal(page), 'as drawn, the door says why').toHaveText(NOT_LISTED);

  await sql(
    `insert into core.setting (key, value, valid_from, reason, created_by)
       values ('auth.sign_in_one_answer', 'true'::jsonb, current_date, 'Made-up reason: the door gives one answer', $1)`,
    [admin.id],
  );
  try {
    const second = unlistedEmail();
    await page.goto('/sign-in');
    for (let n = 1; n <= 4; n++) {
      await tryPassword(page, second, `Not-the-password-${n}`);
      await expect.poll(async () => (await logOf(second)).length, 'each try is logged').toBe(n);
      await expect(
        refusal(page),
        'with one answer on, an e-mail that is not listed hears the wrong-password words',
      ).toHaveText(NO_MATCH);
    }
    await tryPassword(page, second, 'Not-the-password-5');
    await expect(refusal(page), "the fifth try locks an e-mail that is not listed, in the page's words").toHaveText(
      TOO_MANY,
    );
    expect(await logOf(second), 'the sign-in log keeps the real reason').toEqual([
      'not_listed',
      'not_listed',
      'not_listed',
      'not_listed',
      'not_listed',
    ]);

    // a listed e-mail with wrong passwords: the same words, the same try
    await page.goto('/sign-in');
    for (let n = 1; n <= 4; n++) {
      await tryPassword(page, person.email, `Not-the-password-${n}`);
      await expect.poll(async () => (await logOf(person.email)).length, 'each try is one line').toBe(n);
      await expect(refusal(page), 'a wrong password hears the same words').toHaveText(NO_MATCH);
    }
    await tryPassword(page, person.email, 'Not-the-password-5');
    await expect(refusal(page), 'and is locked on its fifth too').toHaveText(TOO_MANY);
    expect(await logOf(person.email), 'five tries are five lines').toEqual([
      'wrong_password',
      'wrong_password',
      'wrong_password',
      'wrong_password',
      'wrong_password',
    ]);
  } finally {
    await sql(
      `update core.setting set deleted_at = now(), delete_reason = 'made-up test'
        where key = 'auth.sign_in_one_answer' and reason like 'Made-up reason%' and deleted_at is null`,
    );
  }
  await page.goto('/sign-in');
  await tryPassword(page, unlistedEmail(), 'Not-the-password-0');
  await expect(refusal(page), 'switched off again, the door says why again').toHaveText(NOT_LISTED);
});

test('a signed-in person: one line in the sign-in log, and a session cookie that carries its flags', async ({
  page,
}) => {
  const person = await makePerson();
  await signIn(page, person.email, '/my-day');
  expect(await logOf(person.email), 'the try that signed in is not left behind as a wrong password').toEqual(['ok']);
  const cookies = await page.context().cookies();
  const session = cookies.filter((c) => /^sb-.+-auth-token(\.\d+)?$/.test(c.name));
  expect(session.length, 'the session cookie is there').toBeGreaterThan(0);
  for (const c of session) {
    expect(c.sameSite, `${c.name}: SameSite`).toBe('Lax');
    expect(c.path, `${c.name}: the whole app`).toBe('/');
    // the test stack is a plain http address: Secure is for https (the unit tests hold the https side)
    expect(c.secure, `${c.name}: on a plain address the session is not Secure`).toBe(false);
  }
  const seen = cookies.find((c) => c.name === 'v2_seen');
  expect(seen?.httpOnly, 'the "still in use" mark is the server\'s alone').toBe(true);
  expect(seen?.sameSite).toBe('Lax');
});
