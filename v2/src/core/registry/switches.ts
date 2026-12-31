import type { Me } from '../auth/me';
import { modules } from './index';

/**
 * One on/off switch per module (V513, V847). The database decides what is off and closes its pages to everyone
 * (authz.level_of); this file only answers the two questions a screen has: is that module on, and does this address
 * belong to one that is off. The core has no switch: Partners, People & access, Settings and Activity.
 */
const CORE = ['partners', 'org', 'settings'];

/** The switch a module follows, as core.switch_of says it: the Career view is read from appraisals and goes with them. */
export function switchOf(module: string): string | null {
  if (CORE.includes(module)) return null;
  return module === 'career' ? 'appraisal' : module;
}

export function moduleOn(me: Pick<Me, 'modules_off'>, key: string): boolean {
  return !(me.modules_off ?? []).includes(key);
}

/** Whether a page (by its key) belongs to a module that is off. A module's Settings page never does: that is setup. */
export function pageOff(me: Pick<Me, 'modules_off'>, page: string): boolean {
  if (!me.modules_off?.length || page.startsWith('settings.')) return false;
  const key = modules.find((m) => m.pages?.some((p) => p.key === page))?.key;
  const own = key ? switchOf(key) : null;
  return !!own && !moduleOn(me, own);
}

/** Where the logo leads: My day, or the root (the start page) while My day is off. */
export const homeOf = (me: Pick<Me, 'modules_off'>) => (moduleOn(me, 'my_day') ? '/my-day' : '/');

/**
 * Addresses that show another page's records: the short address of Achievements, the two views of Reports drawn from the
 * achievements alone, and a plan with its targets. They go with the page they show.
 */
const SHOWS: Record<string, string> = {
  '/achievements': '/kpis',
  '/reports/summary': '/kpis',
  '/reports/kpi-pace': '/kpis',
  '/settings/performance/': '/kpis',
};

/** The page of a module that is off which this address belongs to, or null: the longest route that begins it. */
export function offPageAt(me: Pick<Me, 'modules_off'>, pathname: string): { switch: string; label: string } | null {
  if (!me.modules_off?.length) return null;
  const shows = Object.keys(SHOWS).find((a) => pathname === a || (a.endsWith('/') && pathname.startsWith(a)));
  const path = shows ? SHOWS[shows]! : pathname;
  let best: { route: string; module: string; label: string } | null = null;
  for (const m of modules)
    for (const p of m.pages ?? []) {
      const route = p.route.split('?')[0]!;
      if (path !== route && !path.startsWith(`${route}/`)) continue;
      if (!best || route.length > best.route.length) best = { route, module: m.key, label: p.label };
    }
  const key = best && !best.route.startsWith('/settings') ? switchOf(best.module) : null;
  return best && key && !moduleOn(me, key) ? { switch: key, label: best.label } : null;
}
