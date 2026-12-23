import { requireMe } from '@/core/auth/require-me';
import { effectiveLook } from '@/core/prefs/effective';
import { START_LOOK } from '@/core/prefs/look';
import { getAppSettings } from '@/core/settings/app';
import { MyLook } from '@/modules/org/screens/MyLook';
import { Page } from '@/ui/shell/Page';
import { pageTitle } from '@/ui/shell/page-title';

// My profile → Look (Landing 80): everyone's own, like the profile it belongs to.
export const generateMetadata = pageTitle('look.title');

export default async function LookPage() {
  const [me, app] = await Promise.all([requireMe(), getAppSettings()]);
  return (
    <Page>
      <MyLook me={me} look={app.look ?? START_LOOK} inUse={effectiveLook(me, app)} />
    </Page>
  );
}
