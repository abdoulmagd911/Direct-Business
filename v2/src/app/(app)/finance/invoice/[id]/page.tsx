import { pageTitle } from '@/ui/shell/page-title';
import { EditInvoicePage } from '@/modules/finance/screens/new-page';

export const generateMetadata = pageTitle('finance.edit.pageTitle');

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return <EditInvoicePage params={params} />;
}
