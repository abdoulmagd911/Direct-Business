// The flags every cookie of the app carries (Landing 72; the November review, R8).
//   · Secure     — on an https address the browser sends the cookie over https only. Off on plain http, which is only
//                  a builder's own machine: a Secure cookie would not be kept there by every browser.
//   · SameSite   — Lax: another site's own requests (a form, a picture, a script) never carry the session.
//   · Path       — the whole app.
// HttpOnly is NOT set on the session cookie, on purpose: the screens talk to the database from the browser as the
// signed-in person (core/db/client.ts), so the browser has to read its own session. The session cookie is the Supabase
// library's; before this landing it was written with the library's own defaults, which have no Secure.

/** Whether an address is https. */
export const isHttps = (protocol: string | null | undefined): boolean =>
  (protocol ?? '').split(',')[0]!.trim().replace(/:$/, '') === 'https';

/** The options the session cookie is written with, on a secure or a plain address. */
export function sessionCookieOptions(https: boolean): { path: '/'; sameSite: 'lax'; secure: boolean } {
  return { path: '/', sameSite: 'lax', secure: https };
}

/** The same flags as the attributes of a cookie the browser writes itself (`document.cookie`). */
export function cookieAttributes(https: boolean): string {
  return `path=/; samesite=lax${https ? '; secure' : ''}`;
}
