import { Lock } from 'lucide-react';
import { StatusChip } from '@/ui/Chip';
import { useReportWords } from './words';

/** Draft, or Issued with its lock: an issued report is never changed. */
export function StatusPill({ status }: { status: 'draft' | 'issued' }) {
  const { t } = useReportWords();
  return status === 'issued' ? (
    <StatusChip tone="neutral" className="bg-sel text-on-sel">
      <Lock aria-hidden="true" />
      {t('issued')}
    </StatusChip>
  ) : (
    <StatusChip tone="neutral">{t('draft')}</StatusChip>
  );
}
