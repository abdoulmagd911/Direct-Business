import 'server-only';
import type { Json } from '@/core/db/database.types';
import { serverRpc } from '@/core/db/server-rpc';
import { periodAsk } from '@/modules/finance/period';
import { boardOf } from './types';
import type { Asked, Block, BlockData, Layout, Scope, View } from './types';

export async function readLayout(view: View, scope?: Scope, role?: string): Promise<Layout> {
  return (await serverRpc('overview_layout', {
    p_view: view,
    ...(scope ? { p_scope: scope } : {}),
    ...(role ? { p_role: role } : {}),
  })) as unknown as Layout;
}

/** The read behind one block, or null for a kind this build does not know. */
function askFor(b: Block, a: Asked, today: string): Promise<Json> | null {
  const board = boardOf(b.kind);
  if (board) return serverRpc('overview_funnel', { p_board: board });
  switch (b.kind) {
    case 'today':
      return serverRpc('overview_today', { p_view: a.view, p_rows: b.rows });
    case 'waits':
      return serverRpc('overview_waits', { p_rows: b.rows });
    case 'kpi_pace':
      return serverRpc('overview_kpi_quarter', { p_year: a.year, p_quarter: a.quarter });
    case 'my_kpis':
      return serverRpc('overview_my_kpis', { p_year: a.appraisal });
    case 'my_pipeline':
      return serverRpc('overview_my_pipeline', { p_rows: b.rows });
    case 'projects':
      return serverRpc('overview_projects', { p_view: a.view, p_rows: b.rows });
    case 'team_load':
      return serverRpc('team_load', {});
    case 'achievements':
      return serverRpc('achievements', {
        p_filter: { draft: false, ...(a.view === 'me' ? { scope: 'mine' } : {}) },
        p_limit: b.rows,
      });
    // each block's own period (V890); without one, the period it always showed
    case 'finance': {
      const { from, to } = periodAsk({ period: b.period ?? 'mtd' }, today);
      return serverRpc('finance_period', { p_from: from, p_to: to });
    }
    case 'figures':
      return serverRpc('overview', { p_period: b.period ?? 'ytd' });
    case 'reports':
      return serverRpc('overview_reports', { p_rows: b.rows });
    default:
      return null;
  }
}

/**
 * Every shown block's own read, all asked at once. One that fails is null: its block says so, the others stand. A kind
 * this build does not know is left out.
 */
export async function readBlocks(
  blocks: Block[],
  asked: Asked,
  today: string,
): Promise<{ block: Block; read: BlockData | null }[]> {
  const asks = blocks
    .filter((b) => b.shown)
    .map((block) => ({ block, ask: askFor(block, asked, today) }))
    .filter((x) => x.ask !== null);
  const reads = await Promise.allSettled(asks.map((x) => x.ask));
  return asks.map(({ block }, i) => {
    const r = reads[i]!;
    return {
      block,
      read:
        r.status === 'fulfilled'
          ? ({ kind: boardOf(block.kind) ? 'board' : block.kind, data: r.value } as unknown as BlockData)
          : null,
    };
  });
}
