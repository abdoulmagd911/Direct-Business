/**
 * Landing 74 (the Vision board) · what its two browser specs share: Landing 54's made-up department (its plan in force,
 * its KPIs, a manager, a member and a viewer) with, for the member, an appraisal of their own holding two items with a
 * target, three tasks and one achievement of today. Every value is made up.
 */
import type { Browser, Page } from '@playwright/test';
import { doorOf, signedInAs, tag, today } from './landing-32';
import { seedPace, type PaceSeed } from './landing-54';
import { sql } from './stack';

export type VisionSeed = PaceSeed & { department: string; appraisalId: string; title: string };

export async function seedVision(page: Page, browser: Browser): Promise<VisionSeed> {
  const seed = await seedPace(page, browser);
  const t = tag();
  await sql(`update core.person set manager_id = $1 where id = $2`, [seed.manager.id, seed.member.id]);
  const [dept] = await sql<{ name_en: string }>(
    `select d.name_en from core.department d join core.person p on p.department_id = d.id where p.id = $1`,
    [seed.member.id],
  );
  const asAdmin = doorOf(page.context());
  const day = today();
  const year = Number(day.slice(0, 4)) - (day.slice(5) < '04-01' ? 1 : 0);
  const template = await asAdmin('appraisal_template_save', { p_id: null, p_name: `Made-up vision ${t}` });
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
  const item = (code: string, title_en: string, title_ar: string, sort: number) =>
    node({ kind: 'item', parent: 'S1', code, title_en, title_ar, weight: 50, target: 100, scoring: 'ratio', sort });
  await item('K1', 'Made-up partners won', 'شركاء جدد تجريبي', 1);
  await item('K2', 'Made-up visits', 'زيارات تجريبية', 2);
  const cycle = await asAdmin('appraisal_cycle_open', {
    p_template: template.id,
    p_name: `Made-up ${t}`,
    p_starts: `${year}-04-01`,
    p_ends: `${year + 1}-03-31`,
  });
  const started = await seed.asManager('appraisal_start', { p_cycle: cycle.id, p_person: seed.member.id });
  type Got = { version: number; self: { nodes: { id: string; code: string }[] } };
  const { version } = await seed.asManager<Got>('appraisal_get', { p_id: started.id });
  await seed.asManager('appraisal_step_to', { p_id: started.id, p_step: 'self', p_version: version });

  const m = await signedInAs(browser, seed.member);
  const mine = doorOf(m.context);
  const own = await mine<Got>('appraisal_get', { p_id: started.id });
  await mine('appraisal_score_set', {
    p_id: started.id,
    p_node: own.self.nodes.find((n) => n.code === 'K1')!.id,
    p_values: { self_value: 62 },
  });
  const task = (title: string, due?: string) =>
    mine('task_create', {
      p_values: { title: `${title} ${t}`, work_type: 'internal', ...(due ? { due_on: due } : {}) },
    });
  await task('Made-up open task');
  await task('Made-up task due today', day);
  const done = await task('Made-up finished task');
  await mine('task_status_set', { p_id: done.id, p_status: 'done' });
  const title = `Made-up win ${t}`;
  await mine('achievement_log', { p_values: { category: 'PROBLEM', title, happened_on: day } });
  await m.context.close();
  return { ...seed, department: dept!.name_en, appraisalId: started.id!, title };
}
