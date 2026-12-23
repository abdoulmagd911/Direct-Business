/** The Pipeline specs' made-up boards: each test has a board of its own, so two running at once never meet. Every value is made up. */
import { expect, type BrowserContext, type Page } from '@playwright/test';
import { callAs, sql, type TestPerson } from './stack';

export const hydrated = (page: Page) => page.waitForFunction(() => !!document.querySelector('[data-hydrated]'));

export async function api<T = Record<string, unknown>>(ctx: BrowserContext, fn: string, args: Record<string, unknown>) {
  const r = await callAs(ctx, fn, args);
  expect(r.status, `${fn}: ${JSON.stringify(r.body)}`).toBe(200);
  return r.body as T;
}

/** A person's own made-up team: a task needs its owner's. */
export async function teamFor(p: TestPerson) {
  await sql(
    `with t as (insert into core.team (department_id, code, name_en, name_ar)
       select department_id, 'pipe_' || left($1::text, 8), 'Made-up team ' || left($1::text, 8), 'فريق تجريبي' from core.person where id = $1::uuid
       returning id) update core.person set team_id = (select id from t) where id = $1::uuid`,
    [p.id],
  );
}

export async function partner(ctx: BrowserContext, name: string, ar?: string) {
  const r = await api<{ id: string }>(ctx, 'partner_create', {
    p_partner: { trade_name_en: name, trade_name_ar: ar ?? null, sides: [{ side: 'client', type: 'corporate' }] },
  });
  return r.id;
}

const letters = (s: string) => s.replace(/[^a-f]/g, '').toUpperCase();

/** A new deal board, by an admin, starting as Corporate deals is set up. */
export async function boardFor(ctx: BrowserContext, tag: string, name = `Made-up deals ${tag}`, ar?: string) {
  const r = await api<{ key: string }>(ctx, 'pipeline_board_save', {
    p_board: null,
    p_values: { name_en: name, name_ar: ar ?? name, prefix: `${letters(tag)}TSTT`.slice(0, 5) },
  });
  return r.key;
}

/** Cards: [title, stage, value, days from today, lost after]. */
export type Seed = { title: string; stage?: string; value?: number; due?: number; partner: string; owner?: string };
export async function cardsOn(ctx: BrowserContext, board: string, seeds: Seed[]) {
  const [row] = await sql<{ today: string }>(`select (now() at time zone 'Asia/Riyadh')::date::text as today`);
  const day = (n: number) => {
    const d = new Date(`${row!.today}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  };
  const ids: string[] = [];
  for (const s of seeds) {
    const r = await api<{ id: string }>(ctx, 'pipeline_card_save', {
      p_board: board,
      p_id: null,
      p_values: {
        title: s.title,
        partner_id: s.partner,
        source: 'referral',
        ...(s.owner ? { owner_id: s.owner } : {}),
        ...(s.value === undefined ? {} : { value: s.value }),
        ...(s.due === undefined ? {} : { due: day(s.due) }),
        ...(s.stage ? { stage: s.stage } : {}),
      },
    });
    ids.push(r.id);
  }
  return ids;
}
