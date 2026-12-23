import { Lock } from 'lucide-react';
import { StatusChip } from '@/ui/Chip';
import { useReportWords } from './words';

/** Draft, or Issued with its lock: an issued report is never changed. Replaced: a later version was issued (V770). */
export function StatusPill({ status, replaced = false }: { status: 'draft' | 'issued'; replaced?: boolean }) {
  const { t } = useReportWords();
  if (replaced) return <StatusChip tone="warning">{t('replaced')}</StatusChip>;
  return status === 'issued' ? (
    <StatusChip tone="neutral" className="bg-sel text-on-sel">
      <Lock aria-hidden="true" />
      {t('issued')}
    </StatusChip>
  ) : (
    <StatusChip tone="neutral">{t('draft')}</StatusChip>
  );
}
