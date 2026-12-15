import { useFlow } from '@/components/flow/App';
import { LinkRow, Page } from '@/components/flow/UI';
import {
  guidedMovementRoutines,
  movementRoutineSections,
} from '@/lib/movement-routines';
export default function Screen() {
  const { t } = useFlow();
  const guided = movementRoutineSections.length ? guidedMovementRoutines : [];
  return (
    <Page title={t('Movement', 'תנועה')}>
      {guided.map((routine, i) => (
        <LinkRow
          key={routine.id}
          title={t(
            routine.title,
            ['פתיחת בוקר', 'שחרור בישיבה', 'מתיחות לסיום'][i]
          )}
          detail={routine.durationMinutes + t(' minutes', ' דקות')}
          href={'/session-player?routine=' + routine.id}
        />
      ))}
    </Page>
  );
}
