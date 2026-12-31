'use client';
import { DbError } from '@/core/db/errors';
import { refusalOf } from './command';

/** One of the admin's sign-in routes (/auth/admin/…): its answer, or its refusal in the route's own words. */
export async function adminPost<T extends object>(path: string, body: Record<string, unknown>): Promise<T> {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }).catch(() => {
    throw new DbError('Unavailable', 'common.unavailable');
  });
  if (!res.ok) throw await refusalOf(res);
  return (await res.json()) as T;
}
