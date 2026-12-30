import { LoadPage } from '@/modules/partners/screens/load-page';
import { pageTitle } from '@/ui/shell/page-title';

export const generateMetadata = pageTitle('partners.load.title');

export default function LoadFromFilePage() {
  return <LoadPage side="supplier_partner" />;
}
