/**
 * Landing 81 (V722) — the numbers on Tasks. The count line and the Show done button count the same tasks in the same
 * words: a cancelled task is named, never folded into "done"; with a filter on, the line says it is of what the filter
 * leaves. Every value is made up. Sabotage: tests/sabotage/landing-81.mjs.
 */
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import { workCount } from '@/modules/tasks/my-work-count';
import { parseFilters, type TaskFilters } from '@/modules/tasks/rules';
import { ME, STATUSES, row } from './fixtures';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
  usePathname: () => '/tasks',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/core/auth/me-context', () => ({
  useMe: () => ({ person: { id: ME, locale: 'en' }, levels: { tasks: 'own' }, capabilities: [] }),
}));
vi.mock('@/ui/shell/PageGroup', () => ({ PageDoors: () => null }));
vi.mock('@/ui/SavedViewsBar', () => ({ SavedViewsBar: () => null }));
const { TaskListScreen } = await import('@/modules/tasks/screens/TaskListScreen');

const lookups = {
  statuses: STATUSES,
  priorities: [],
  types: [],
  partners: [],
  projects: [],
  org: { departments: [], teams: [], roles: [], people: [] },
  failed: [],
} as never;
const task = (n: number, meaning: 'not_started' | 'done' | 'cancelled') =>
  row({ id: `t${n}`, number: `TSK-2026-09${n}`, title: `Made-up task ${n}`, status: meaning, meaning });
const ROWS = [task(1, 'not_started'), task(2, 'done'), task(3, 'done'), task(4, 'cancelled')];
const draw = (f: TaskFilters, rows = ROWS, locale: 'en' | 'ar' = 'en') =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale={locale} messages={locale === 'ar' ? ar : en} timeZone="Asia/Riyadh">
      <TaskListScreen data={{ filters: f, list: { rows, total: rows.length, more: false }, lookups, adding: false }} />
    </NextIntlClientProvider>,
  );
const line = (html: string) =>
  /data-task-count-line[^>]*>([\s\S]*?)<\/p>/
    .exec(html)![1]!
    .replace(/<[^>]+>/g, '')
    .trim();
const button = (html: string) => /data-task-show-done="off"[^>]*>([^<]*)</.exec(html)?.[1];

describe('the numbers on Tasks say what they count', () => {
  it('2 done and 1 cancelled: the line names both, and the button brings back the 3', () => {
    const html = draw(parseFilters({}));
    expect(line(html)).toBe('My work · 1 open task · 0 due today · 0 overdue · 2 done · 1 cancelled');
    expect(button(html)).toBe('Show done and cancelled (3)');
    const c = workCount(ROWS, '2026-11-15', ME);
    expect(c.done + c.cancelled, 'the line’s two numbers are the button’s one').toBe(3);
  });

  it('with nothing cancelled the words stay as they were', () => {
    const html = draw(parseFilters({}), ROWS.slice(0, 3));
    expect(line(html)).toBe('My work · 1 open task · 0 due today · 0 overdue · 2 done');
    expect(button(html)).toBe('Show done (2)');
  });

  it('with a filter on, the line says it counts what the filter leaves, and the tab shows no number', () => {
    const html = draw(parseFilters({ q: 'made-up' }), ROWS.slice(0, 1));
    expect(line(html)).toMatch(/^My work, filtered · 1 open task/);
    expect(line(draw(parseFilters({ q: 'made-up' }), ROWS.slice(0, 1), 'ar'))).toContain('بعد التصفية');
    const tab = (h: string) => /aria-current="page"[^>]*>([\s\S]*?)<\/a>/.exec(h)![1]!.replace(/<[^>]+>/g, '');
    expect(tab(html), 'no number on the tab').not.toMatch(/\d/);
    expect(tab(draw(parseFilters({}))), 'the whole tab has it').toMatch(/1/);
  });
});
