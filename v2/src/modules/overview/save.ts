import type { Written } from '@/core/commands/command';
import { rpc } from '@/core/db/rpc';
import { inOrder, type Block, type Scope, type View } from './types';

/** Saves an arrangement: every block, shown ones first, each with the version it was read at. */
export async function saveLayout(view: View, scope: Scope, role: string | null, blocks: Block[]): Promise<Written> {
  return (await rpc('overview_layout_save', {
    p_view: view,
    p_scope: scope,
    p_role: role as string,
    p_blocks: inOrder(blocks),
  })) as Written;
}

export async function resetLayout(view: View, scope: Scope, role: string | null): Promise<Written> {
  return (await rpc('overview_layout_reset', {
    p_view: view,
    p_scope: scope,
    ...(role ? { p_role: role } : {}),
  })) as Written;
}
