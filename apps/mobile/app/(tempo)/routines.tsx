// docs/design/v3/screens/mobile/routines.html

import { useState } from 'react';
import { useFlow } from '@/components/flow/App';
import { Items } from '@/components/flow/Life';
import { BreathworkTimer } from '@/components/flow/Timer';
import { A, Go, Row } from '@/components/flow/UI';
import { namedBreathPatterns } from '@/lib/breathwork-patterns';
export default function Screen() {
  const { t } = useFlow();
  const [show, set] = useState(false);
  return (
    <Items kind="routine">
      <Row>
        <Go href="/movement" label={t('Movement', 'תנועה')} />
        <Go href="/breathwork" label={t('Breathwork', 'נשימה')} />
        <Go href="/session-player" label={t('Focus', 'מיקוד')} />
        <A
          label={t('Quick breath', 'נשימה קצרה')}
          selected={show}
          onPress={() => set(!show)}
        />
      </Row>
      {show ? (
        <BreathworkTimer
          inline
          pattern={namedBreathPatterns.coherence.pattern}
        />
      ) : null}
    </Items>
  );
}
