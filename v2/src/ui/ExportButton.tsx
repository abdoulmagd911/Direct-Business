'use client';
import { Download } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { csvText, saveCsv, type Sheet } from '@/core/export/sheet';
import { Button } from './Button';
import { Menu, MenuContent, MenuItem, MenuTrigger } from './Menu';
import { toast } from './Toast';

/**
 * Export on a list (V780, V83, V391): every column the list holds, also the ones not on screen, and every row to the
 * last page. A list with a filter on asks which rows — the view's, or everything this person may open; without one,
 * one press saves the file. A read that fails saves nothing and says so.
 */
export function ExportButton({
  name,
  filtered,
  read,
}: {
  /** The file's name: `tasks` is saved as tasks.csv. */
  name: string;
  /** Whether the list on screen is narrowed: only then is there a choice to make. */
  filtered: boolean;
  read: (everything: boolean) => Promise<Sheet>;
}) {
  const t = useTranslations('export');
  const [busy, setBusy] = useState(false);
  const save = async (everything: boolean) => {
    setBusy(true);
    try {
      const sheet = await read(everything);
      saveCsv(name, csvText([sheet.heads, ...sheet.rows]));
      toast.done(t('done', { count: sheet.rows.length }));
    } catch {
      toast.failed(t('failed'));
    }
    setBusy(false);
  };
  const button = (
    <Button
      size="sm"
      variant="ghost"
      className="max-sm:h-11"
      icon={<Download aria-hidden="true" />}
      loading={busy}
      onClick={filtered ? undefined : () => void save(true)}
      data-export={name}
    >
      {t('button')}
    </Button>
  );
  if (!filtered) return button;
  return (
    <Menu>
      <MenuTrigger asChild>{button}</MenuTrigger>
      <MenuContent>
        <MenuItem onSelect={() => void save(false)} data-export-view>
          {t('view')}
        </MenuItem>
        <MenuItem onSelect={() => void save(true)} data-export-all>
          {t('all')}
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}
