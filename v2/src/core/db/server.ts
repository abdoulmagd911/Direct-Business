import 'server-only';

// The per-request client of server components, server actions and route handlers: it acts as the signed-in person
// (their session cookie), so row rules and api.* functions see who is asking. One per request — never shared, and
// never one per RPC: a page that makes 16 reads used to build 16 clients (FIX-45), one per call.
import { cache } from 'react';
import { createServerClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';
import { cookies, headers } from 'next/headers';
import { isHttps, sessionCookieOptions } from '@/core/http/cookie-flags';
import type { Database } from './database.types';
import { publishableKey, supabaseUrl } from './env';

export type ServerDb = SupabaseClient<Database, 'api'>;

export const serverDb = cache(async (): Promise<ServerDb> => {
  const store = await cookies();
  // Landing 72 (R8): the session a sign-in or a sign-out writes is Secure on https — the address the visitor used,
  // as the host's front door reports it (x-forwarded-proto); a builder's own machine on plain http has none.
  const https = isHttps((await headers()).get('x-forwarded-proto'));
  return createServerClient<Database, 'api'>(supabaseUrl(), publishableKey(), {
    db: { schema: 'api' },
    cookieOptions: sessionCookieOptions(https),
    cookies: {
      getAll: () => store.getAll(),
      setAll(list) {
        try {
          for (const { name, value, options } of list) store.set(name, value, options);
        } catch {
          // A server component may not set cookies; the proxy refreshes the session on the next request.
        }
      },
    },
  });
});
