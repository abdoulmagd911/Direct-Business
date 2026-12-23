/** Landing 78 (the Overview) · what its two browser specs share. Every value is made up. */
import { mkdirSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { personAs, today } from './landing-32';
import { seedTask, staffAs } from './landing-34';
import { sql } from './stack';

const SHOTS = process.env.L78_SHOTS;
/** With L78_SHOTS set to a folder, a view is saved there as a picture (the builder's own look; nothing reads it). */
export async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  const height = await page.evaluate(() => document.querySelector('[data-page]')?.scrollHeight ?? 900);
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: size.width, height: Math.max(size.height, height + 140) });
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
  await page.setViewportSize(size);
}

/**
 * A manager and a member of one made-up team in a made-up department of its own, so the team's figures are this
 * spec's alone: the member has a task due today, one overdue by two days and one done
 * today; the manager has one due today.
 */
export async function seedTeam(word: string) {
  const manager = await staffAs('manager');
  const [dept] = await sql<{ id: string }>(
    `insert into core.department (code, name_en, name_ar) values ($1, $2, $3) returning id`,
    [`l78_${word}`, `Made Up Overview Department ${word}`, `قسم النظرة ${word}`],
  );
  await sql(`update core.team set department_id = $2 where id = $1`, [manager.teamId, dept!.id]);
  const member = { ...(await personAs('member')), teamId: manager.teamId };
  await sql(`update core.person set team_id = $2, department_id = $3 where id = any($1::uuid[])`, [
    [manager.id, member.id],
    manager.teamId,
    dept!.id,
  ]);
  await seedTask(member, `Made-up due today ${word}`, { offset: 0 });
  await seedTask(member, `Made-up overdue ${word}`, { offset: -2 });
  await seedTask(member, `Made-up done ${word}`, { offset: 0, doneOn: today() });
  await seedTask(manager, `Made-up for the manager ${word}`, { offset: 0 });
  return { manager, member };
}

/** A made-up role with a manager's own access, so an arrangement for a role reaches this spec's people alone. */
export async function roleLikeManager(key: string): Promise<string> {
  const [role] = await sql<{ id: string }>(
    `insert into core.role (key, name_en, name_ar, is_admin) values ($1, $2, $3, false) returning id`,
    [key, `Test Role ${key}`, `دور تجريبي ${key}`],
  );
  await sql(
    `update core.role_page_level l set level = m.level
       from core.role_page_level m join core.role r on r.id = m.role_id and r.key = 'manager'
       where l.role_id = $1 and l.page_key = m.page_key and l.deleted_at is null and m.deleted_at is null`,
    [role!.id],
  );
  await sql(
    `insert into core.role_page_level (role_id, page_key, level, created_by)
       select $1, m.page_key, m.level, m.created_by from core.role_page_level m join core.role r on r.id = m.role_id
       where r.key = 'manager' and m.deleted_at is null
         and not exists (select 1 from core.role_page_level l where l.role_id = $1 and l.page_key = m.page_key)`,
    [role!.id],
  );
  await sql(
    `insert into core.role_capability (role_id, capability_key, granted, created_by)
       select $1, c.capability_key, c.granted, c.created_by
       from core.role_capability c join core.role r on r.id = c.role_id
       where r.key = 'manager' and c.deleted_at is null
         and not exists (select 1 from core.role_capability l where l.role_id = $1 and l.capability_key = c.capability_key)`,
    [role!.id],
  );
  return role!.id;
}
