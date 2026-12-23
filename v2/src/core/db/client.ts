'use client';

// The browser's one Supabase client (A4): created once, shared by every screen. The old app had five clients fighting
// over refresh tokens and signing people out. Only the `api` schema is reachable (A6).
import { createBrowserClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';
import { isHttps, sessionCookieOptions } from '@/core/http/cookie-flags';
import type { Database } from './database.types';
import { publishableKey, supabaseUrl } from './env';

export type Db = SupabaseClient<Database, 'api'>;

let client: Db | undefined;

export function browserDb(): Db {
  // Landing 72 (R8): a session the browser refreshes itself is written with the same flags the server writes
  client ??= createBrowserClient<Database, 'api'>(supabaseUrl(), publishableKey(), {
    db: { schema: 'api' },
    cookieOptions: sessionCookieOptions(typeof window !== 'undefined' && isHttps(window.location.protocol)),
  });
  return client;
}
