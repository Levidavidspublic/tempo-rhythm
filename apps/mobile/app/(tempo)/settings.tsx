// docs/design/v3/screens/mobile/settings.html

import { useFlow } from '@/components/flow/App';
import { Settings } from '@/components/flow/Settings';
import { LinkRow } from '@/components/flow/UI';
export default function Screen() {
  const { t } = useFlow();
  return (
    <Settings>
      <LinkRow href="/accessibility" title={t('Accessibility', 'נגישות')} />
    </Settings>
  );
}
