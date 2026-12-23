/**
 * Landing 75 (the Career view) · what its two browser specs share: Landing 54's made-up department with, for the member,
 * two appraisal cycles — last year's, scored by their manager and locked, with one achievement that has evidence, and
 * this year's, waiting for the member's own scoring. Every value is made up.
 */
import type { Browser, Page } from '@playwright/test';
import { doorOf, signedInAs, tag, today, type Door } from './landing-32';
import { seedPace, type PaceSeed } from './landing-54';
import { sql } from './stack';

export type CareerSeed = PaceSeed & {
  /** The names of the two cycles. */
  last: string;
  current: string;
  lastStart: string;
  title: string;
};

type Got = { version: number; self: { nodes: { id: string; code: string }[] } };

export async function seedCareer(page: Page, browser: Browser): Promise<CareerSeed> {
  const seed = await seedPace(page, browser);
  const t = tag();
  await sql(`update core.person set manager_id = $1 where id = $2`, [seed.manager.id, seed.member.id]);
  const asAdmin = doorOf(page.context());
  const day = today();
  const year = Number(day.slice(0, 4)) - (day.slice(5) < '04-01' ? 1 : 0);
  // the achievement of last cycle belongs to this year's plan: opened here where the department has none yet
  const [had] = await sql<{ id: string }>(
    `select p.id from perf.plan p join core.person m on m.department_id = p.department_id
      where m.id = $1 and p.year = $2 and p.deleted_at is null`,
    [seed.member.id, year],
  );
  const [dept] = await sql<{ id: string }>(`select department_id as id from core.person where id = $1`, [
    seed.member.id,
  ]);
  const plan = had ?? (await asAdmin<{ id: string }>('plan_open', { p_department: dept!.id, p_year: year }));
  await asAdmin('achievement_category_save', {
    p_id: null,
    p_plan: plan.id,
    p_values: {
      code: 'MADEUPWINS',
      name_en: 'Made-up wins',
      name_ar: 'فوز تجريبي',
      scope: 'personal',
      appraisal_section_code: 'K1',
    },
  });

  const template = await asAdmin('appraisal_template_save', { p_id: null, p_name: `Made-up career ${t}` });
  const node = (values: Record<string, unknown>) =>
    asAdmin('appraisal_template_node_save', { p_template: template.id, p_id: null, p_values: values });
  await node({
    kind: 'section',
    code: 'S1',
    title_en: 'Made-up section',
    title_ar: 'قسم تجريبي',
    weight: 100,
    sort: 1,
  });
  const item = (code: string, title_en: string, title_ar: string, sort: number, over: Record<string, unknown>) =>
    node({ kind: 'item', parent: 'S1', code, title_en, title_ar, weight: 25, sort, ...over });
  await item('C1', 'Made-up company sales', 'مبيعات تجريبية', 1, {
    target: 6000000,
    unit: 'SAR',
    source: 'corporate',
    scoring: 'ratio',
  });
  await item('K1', 'Made-up partners won', 'شركاء جدد تجريبي', 2, { target: 10, scoring: 'ratio' });
  await item('K2', 'Made-up visits', 'زيارات تجريبية', 3, { target: 10, scoring: 'ratio' });
  await item('R1', 'Made-up manner', 'سلوك تجريبي', 4, { scoring: 'rating', rating_max: 5 });
  const cycle = (from: number, name: string) =>
    asAdmin('appraisal_cycle_open', {
      p_template: template.id,
      p_name: name,
      p_starts: `${from}-04-01`,
      p_ends: `${from + 1}-03-31`,
    });
  const last = `${year - 1}-${String(year).slice(2)} ${t}`;
  const current = `${year}-${String(year + 1).slice(2)} ${t}`;
  const [oldCycle, newCycle] = [await cycle(year - 1, last), await cycle(year, current)];
  const m = await signedInAs(browser, seed.member);
  const mine = doorOf(m.context);
  const start = async (id?: string) =>
    (await seed.asManager<{ id: string }>('appraisal_start', { p_cycle: id, p_person: seed.member.id })).id;
  const [oldId, newId] = [await start(oldCycle.id), await start(newCycle.id)];
  const read = (id: string) => seed.asManager<Got>('appraisal_get', { p_id: id });
  const nodes = (await read(oldId)).self.nodes;
  const of = (code: string) => nodes.find((n) => n.code === code)!.id;
  const step = async (door: Door, id: string, to: string) =>
    door('appraisal_step_to', { p_id: id, p_step: to, p_version: (await read(id)).version });
  const score = async (door: Door, side: string, values: Record<string, number>) => {
    for (const [code, value] of Object.entries(values))
      await door('appraisal_score_set', { p_id: oldId, p_node: of(code), p_values: { [side]: value } });
  };

  await asAdmin('appraisal_corporate_set', { p_cycle_node: of('C1'), p_actual: 5400000 });
  await step(seed.asManager, oldId, 'self');
  await score(mine, 'self_value', { K1: 10, K2: 8, R1: 5 });
  const title = `Made-up signing ${t}`;
  await mine('achievement_log', {
    p_values: { category: 'MADEUPWINS', title, happened_on: `${year}-02-10` },
    p_refs: [{ system: 'booking', value: `MADE-UP-${t}` }],
  });
  await step(mine, oldId, 'manager_review');
  await score(seed.asManager, 'manager_value', { K1: 9, K2: 5, R1: 4 });
  await step(seed.asManager, oldId, 'calibration');
  await mine('appraisal_acknowledge', {
    p_id: oldId,
    p_comment: 'Made-up comment',
    p_version: (await read(oldId)).version,
  });
  await seed.asManager('appraisal_lock', {
    p_id: oldId,
    p_comment: 'Made-up sign-off',
    p_version: (await read(oldId)).version,
  });
  await step(seed.asManager, newId, 'self');
  await m.context.close();
  return { ...seed, last, current, lastStart: `${year - 1}-04-01`, title };
}
