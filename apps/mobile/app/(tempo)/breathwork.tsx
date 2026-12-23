import { useFlow } from '@/components/flow/App';
import { BreathworkTimer } from '@/components/flow/Timer';
import { Page } from '@/components/flow/UI';
import { namedBreathPatterns } from '@/lib/breathwork-patterns';
export default function Screen() {
  const { t } = useFlow();
  return (
    <Page title={t('Breathwork', 'נשימה')}>
      <BreathworkTimer pattern={namedBreathPatterns.coherence.pattern} />
    </Page>
  );
}
