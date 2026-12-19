import { useState } from 'react';
import { useFlow } from '@/components/flow/App';
import { A, Card, LinkRow, Page, Row, T } from '@/components/flow/UI';
import {
  guidedMovementRoutines,
  type MovementRoutine,
  movementRoutineSections,
} from '@/lib/movement-routines';

const copy: Record<string, [string, ...string[]]> = {
  'animal-flow-primer': [
    'תנועה על הקרקע',
    'תנועות עדינות של כפות הידיים',
    'נשימות בעמידת שש',
    'הושטת יד מצד לצד',
    'צעדים על הידיים והרגליים',
  ],
  'fighter-yoga-hips': [
    'תנועתיות אגן',
    'קפיצות קלות עם נשימה דרך האף',
    'מעבר ממכרע למתיחת ירך',
    'החלפת צד בישיבה',
    'נשימה בכריעה נמוכה',
  ],
  'joint-prep-morning-cars': [
    'שחרור מפרקים בבוקר',
    'סיבובי צוואר וכתפיים',
    'סיבובי מרפקים, פרקי ידיים ואצבעות',
    'סיבובי אגן וברכיים',
    'סיבובי קרסוליים תוך שמירה על שיווי משקל',
  ],
  'bodyweight-engine': [
    'אימון משקל גוף',
    'כריעות בקצב קבוע',
    'שכיבות סמיכה בשיפוע או על הרצפה',
    'זחילה קדימה ואחורה',
    'הליכה איטית ונשימה',
  ],
  'recovery-downshift': [
    'הרפיה והתאוששות',
    'נשימה בשכיבה וברגליים מוגבהות',
    'פתיחה וסגירה של בית החזה בשכיבה על הצד',
    'מתיחה בתמיכה',
    'מנוחה עם נשיפה ארוכה',
  ],
};
export default function Screen() {
  const { t } = useFlow();
  const [item, select] = useState<MovementRoutine>();
  const [index, set] = useState(0);
  const [paused, pause] = useState(false);
  if (item)
    return (
      <Page title={t(item.title, copy[item.id][0])}>
        <Card wash>
          <T tone="accent">
            {index + 1} / {item.steps.length}
          </T>
          <T tone="heading">
            {paused
              ? t('Paused', 'בהשהיה')
              : t(item.steps[index], copy[item.id][index + 1])}
          </T>
          <Row>
            <A
              label={paused ? t('Resume', 'המשך') : t('Pause', 'השהיה')}
              onPress={() => pause(!paused)}
            />
            <A
              primary
              disabled={paused}
              label={
                index + 1 < item.steps.length
                  ? t('Next step', 'השלב הבא')
                  : t('Finish', 'סיום')
              }
              onPress={() =>
                index + 1 < item.steps.length
                  ? set(index + 1)
                  : select(undefined)
              }
            />
          </Row>
        </Card>
        <A label={t('Exit', 'יציאה')} onPress={() => select(undefined)} />
      </Page>
    );
  return (
    <Page title={t('Movement', 'תנועה')}>
      <T tone="heading">{t('Timed guides', 'תרגול עם טיימר')}</T>
      {guidedMovementRoutines.map((routine, i) => (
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
      <T tone="heading">{t('At your pace', 'בקצב שלך')}</T>
      {movementRoutineSections
        .flatMap((section) => section.data)
        .map((r) => (
          <LinkRow
            key={r.id}
            title={t(r.title, copy[r.id][0])}
            detail={r.durationMinutes + t(' minutes', ' דקות')}
            onPress={() => {
              select(r);
              set(0);
              pause(false);
            }}
          />
        ))}
    </Page>
  );
}
