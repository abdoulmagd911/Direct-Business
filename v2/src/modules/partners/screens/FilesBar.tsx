'use client';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useMe } from '@/core/auth/me-context';
import { useSheetWords } from '@/core/export/use-sheet-words';
import { ExportButton } from '@/ui/ExportButton';
import { SavedViewsBar } from '@/ui/SavedViewsBar';
import { filesSheet, type FilesAsked } from '../files-export';

/** The saved views of All files and its Export (V781, V780): a view keeps the filters of the address, never the page of it. */
export function FilesBar({
  query,
  view,
  asked,
  filtered,
}: {
  query: Record<string, string>;
  view: string;
  asked: FilesAsked;
  filtered: boolean;
}) {
  const t = useTranslations();
  const router = useRouter();
  const w = useSheetWords();
  const full = useMe().levels.files === 'full';
  const open = (v: { key: string; query?: Record<string, unknown> }) => {
    const saved = Object.entries(v.query ?? {}).filter((e): e is [string, string] => typeof e[1] === 'string');
    const q = new URLSearchParams(v.query ? [...saved, ['view', v.key]] : []).toString();
    router.push(q ? `/files?${q}` : '/files');
  };
  return (
    <SavedViewsBar
      page="files"
      fixed={[{ key: 'all', label: t('common.all') }]}
      current={view || (Object.keys(query).length ? '' : 'all')}
      query={query}
      onOpen={open}
      canShare={full}
      onDefault={(v) => {
        // a view set as the default opens on the bare page only: an address that says more is kept
        if (window.location.search === '') open(v);
      }}
      className="mb-4"
    >
      <ExportButton
        name="files"
        filtered={filtered}
        read={(everything) => filesSheet(w, everything ? { p_sort: asked.p_sort } : asked)}
      />
    </SavedViewsBar>
  );
}
