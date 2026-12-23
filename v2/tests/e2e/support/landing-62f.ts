/**
 * Landing 62f — what its two browser specs share: an admin in a department of their own whose plan is in force, with a
 * satisfaction KPI typed as a percentage and a revenue KPI typed in SAR. Every name and number is made up (rule 7).
 */
import { mkdirSync } from 'node:fs';
import { expect, type Page } from '@playwright/test';
import { callAs, makePerson, sql, type TestPerson } from './stack';

export const riyadhToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Riyadh' });

/** With L62F_SHOTS set to a folder, each view is saved there as a picture (for the builder's own look). */
export async function shot(page: Page, name: string) {
  const dir = process.env.L62F_SHOTS;
  if (!dir) return;
  mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: `${dir}/${name}.png`, fullPage: true });
}

export async function adminOfNewDepartment(): Promise<{ admin: TestPerson; dept: string; deptId: string }> {
  const admin = await makePerson({ admin: true });
  const tag = admin.id.slice(0, 6);
  const dept = `Made-up typed dept ${tag}`;
  const [row] = (await sql(`insert into core.department (code, name_en, name_ar) values ($1, $2, $3) returning id`, [
    `t_${tag}`,
    dept,
    `إدارة ${tag}`,
  ])) as { id: string }[];
  await sql(`update core.person set department_id = $1, team_id = null where id = $2`, [row!.id, admin.id]);
  return { admin, dept, deptId: row!.id };
}

/** The plan, opened and in force through the app's own doors, as the signed-in admin. */
export async function planInForce(page: Page, deptId: string): Promise<string> {
  const ctx = page.context();
  const opened = await callAs(ctx, 'plan_open', { p_department: deptId, p_year: Number(riyadhToday().slice(0, 4)) });
  expect(opened.status).toBe(200);
  const id = (opened.body as { id: string }).id;
  const plan = (await callAs(ctx, 'plan', { p_id: id })).body as { version: number };
  const on = await callAs(ctx, 'plan_set_status', { p_id: id, p_status: 'active', p_version: plan.version });
  expect(on.status).toBe(200);
  return id;
}

/** One KPI's card on KPI pace: an admin sees every department's, so it is told apart by the plan its pencil leads to. */
export const cardOf = (page: Page, planId: string, code: string) =>
  page
    .locator(`[data-pace-kpi="${code}"]`)
    .filter({ has: page.locator(`[data-pace-edit][href="/settings/performance/${planId}"]`) });
