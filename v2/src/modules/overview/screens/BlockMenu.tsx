'use client';
import { EyeOff, MoreHorizontal, MoveHorizontal, SlidersHorizontal } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { command } from '@/core/commands/command';
import { useCommandWords } from '@/modules/tasks/screens/words';
import { IconButton } from '@/ui/IconButton';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/ui/Menu';
import { saveLayout } from '../save';
import { changeBlock, type Block, type View } from '../types';

/** A block's own menu: hide it, change its width, or arrange them all. Each is saved for this person alone, with Undo. */
export function BlockMenu({ name, kind, view, blocks }: { name: string; kind: string; view: View; blocks: Block[] }) {
  const t = useTranslations('pages.overview');
  const words = useCommandWords();
  const [busy, setBusy] = useState(false);
  const block = blocks.find((b) => b.kind === kind);
  const save = async (change: Partial<Block>, done: string) => {
    setBusy(true);
    await command(words(done), () => saveLayout(view, 'person', null, changeBlock(blocks, kind, change)), {
      undoDirect: true,
    });
    setBusy(false);
  };
  return (
    <Menu>
      <MenuTrigger asChild>
        <IconButton
          size="sm"
          label={t('menu', { name })}
          disabled={busy}
          icon={<MoreHorizontal aria-hidden="true" />}
        />
      </MenuTrigger>
      <MenuContent>
        <MenuItem
          icon={<EyeOff aria-hidden="true" />}
          onSelect={() => void save({ shown: false }, t('hiddenDone', { name }))}
        >
          {t('hide')}
        </MenuItem>
        <MenuItem
          className="max-lg:hidden"
          icon={<MoveHorizontal aria-hidden="true" />}
          onSelect={() => void save({ width: block?.width === 'full' ? 'half' : 'full' }, t('saved'))}
        >
          {block?.width === 'full' ? t('makeHalf') : t('makeFull')}
        </MenuItem>
        <MenuItem asChild>
          <Link href={`/overview/arrange?view=${view}`}>
            <SlidersHorizontal aria-hidden="true" />
            {t('arrange')}
          </Link>
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}
