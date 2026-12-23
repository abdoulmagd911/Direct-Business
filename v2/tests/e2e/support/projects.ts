/** The Projects specs' made-up work: each test has a team, a partner and projects of its own. Every value is made up. */
import { type BrowserContext } from '@playwright/test';
import { api } from './pipeline';
import { sql } from './stack';

/** The Riyadh day `n` days from today, as the database counts it. */
export async function day(n: number): Promise<string> {
  const [row] = await sql<{ d: string }>(`select ((now() at time zone 'Asia/Riyadh')::date + $1::int)::text as d`, [n]);
  return row!.d;
}

export type Made = { id: string; number: string; version: number };
export async function project(ctx: BrowserContext, values: Record<string, unknown>): Promise<Made> {
  return api<Made>(ctx, 'project_save', { p_id: null, p_values: { work_type: 'internal', ...values } });
}

/** Tasks in a project: [title, days from today (none without), done]. */
export async function tasksIn(
  ctx: BrowserContext,
  p: Made,
  type: 'client' | 'internal',
  tasks: { title: string; due?: number; done?: boolean; owner?: string }[],
) {
  for (const x of tasks) {
    const r = await api<{ id: string }>(ctx, 'task_create', {
      p_values: {
        title: x.title,
        project_id: p.id,
        work_type: type,
        ...(x.owner ? { owner_id: x.owner } : {}),
        ...(x.due === undefined ? {} : { due_on: await day(x.due) }),
      },
    });
    if (x.done) await api(ctx, 'task_status_set', { p_id: r.id, p_status: 'done' });
  }
}
