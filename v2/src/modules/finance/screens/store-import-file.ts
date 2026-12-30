import { browserDb } from '@/core/db/client';
import { rpc } from '@/core/db/rpc';
import { sha256HexFile } from '@/ui/record/FilesSection';

/** Store an import's source file against its batch (kind import_file, restricted): register, store, finish. Answers the
 * stored file's id; throws when any of the three fails, and the screen says so. */
export async function storeImportFile(batch: string, file: File): Promise<string> {
  const begun = (await rpc('file_begin', {
    p_entity: 'import_batch',
    p_id: batch,
    p_kind: 'import_file',
    p_purpose: 'attachment',
    p_original_name: file.name,
    p_size: file.size,
    p_mime: file.type || 'text/csv',
    p_sensitivity: 'restricted',
  })) as unknown as { id: string; bucket: string; path: string };
  const stored = await browserDb().storage.from(begun.bucket).upload(begun.path, file);
  if (stored.error) throw stored.error;
  await rpc('file_finish', { p_id: begun.id, p_sha256: await sha256HexFile(file) });
  return begun.id;
}
