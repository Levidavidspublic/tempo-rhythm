import { useState } from 'react';
import { View } from 'react-native';
import { shift } from '@/lib/flow/dates';
import {
  type Fields,
  type Row as RecordRow,
  type Rows,
  requireValid,
} from '@/lib/flow/types';
import { radius, space } from '@/lib/flow/zen';
import { useFlow } from './App';
import {
  A,
  back,
  Card,
  Empty,
  Field,
  Go,
  go,
  LinkRow,
  Missing,
  Page,
  Pick,
  Read,
  Row,
  T,
  useId,
} from './UI';
import { Progress, Tag } from './Zen';

type Habits = Rows['habits'];
type Checks = Rows['habit_check_ins'];
function Check({
  habit,
  checks,
  day,
  source,
}: {
  habit: Habits[number];
  checks: Checks;
  day: string;
  source: 'habits' | 'today';
}) {
  const { api, t } = useFlow();
  const check = checks.find(
    (c) => c.habitId === habit._id && c.localDate === day
  );
  return (
    <A
      selected={!!check}
      label={(check ? '✓ ' : '○ ') + (source === 'today' ? habit.name : day)}
      name={
        (check ? t('Undo ', 'ביטול ') : t('Check ', 'סימון ')) +
        habit.name +
        ' ' +
        day
      }
      onPress={() =>
        check
          ? api.archive('habit_check_ins', check._id)
          : api.create('habit_check_ins', {
              habitId: habit._id,
              localDate: day,
              checkedAt: Date.now(),
              source,
            })
      }
    />
  );
}
export function HabitStrip({
  habits,
  checks,
}: {
  habits: Habits;
  checks: Checks;
}) {
  const { t, day } = useFlow();
  return (
    <>
      <Go href="/habits" label={t('Habits', 'הרגלים')} />
      <Row>
        {habits.map((h) => (
          <Check
            key={h._id}
            habit={h}
            checks={checks}
            day={day}
            source="today"
          />
        ))}
      </Row>
    </>
  );
}
function HabitEdit({ habit }: { habit?: Habits[number] }) {
  const { t, api } = useFlow();
  const [name, set] = useState(habit?.name ?? '');
  const [cadence, change] = useState<'daily' | 'weekly'>(
    habit?.cadence ?? 'daily'
  );
  return (
    <Card>
      <Field label={t('Habit name', 'שם ההרגל')} value={name} set={set} />
      <Pick
        values={['daily', 'weekly'] as const}
        labels={[t('Daily', 'יומי'), t('Weekly', 'שבועי')]}
        value={cadence}
        set={change}
      />
      <A
        primary
        disabled={!name.trim()}
        label={habit ? t('Save', 'שמירה') : t('Add habit', 'הוספת הרגל')}
        onPress={async () => {
          if (habit)
            await api.update('habits', habit._id, {
              name: name.trim(),
              cadence,
            });
          else {
            await api.create('habits', { name: name.trim(), cadence });
            set('');
          }
        }}
      />
      {habit ? (
        <A
          danger
          label={t('Remove', 'הסרה')}
          onPress={async () => {
            await api.archive('habits', habit._id);
            back();
          }}
        />
      ) : null}
    </Card>
  );
}
export function Habits({ detail = false }: { detail?: boolean }) {
  const { t, day, c } = useFlow();
  const id = useId();
  return (
    <Page title={t('Habits', 'הרגלים')}>
      <Read keys={['habits', 'habit_check_ins']}>
        {({ habits, habit_check_ins: checks }) => {
          if (!detail)
            return (
              <>
                {habits.length ? (
                  <T tone="muted">
                    {
                      checks.filter(
                        (x) =>
                          x.localDate === day &&
                          habits.some((h) => h._id === x.habitId)
                      ).length
                    }{' '}
                    / {habits.length} · {t('logged today', 'סומנו היום')}
                  </T>
                ) : null}
                <HabitEdit />
                {habits.length ? (
                  habits.map((h) => (
                    <Card key={h._id}>
                      <LinkRow title={h.name} href={'/habits/' + h._id} />
                      <Tag
                        label={
                          h.cadence === 'weekly'
                            ? t('Weekly', 'שבועי')
                            : t('Daily', 'יומי')
                        }
                      />
                      <T tone="muted">
                        {t('Last seven days', 'שבעת הימים האחרונים')}
                      </T>
                      <Row>
                        {Array.from({ length: 7 }, (_, i) =>
                          shift(day, i - 6)
                        ).map((date) => {
                          const done = checks.some(
                            (x) => x.habitId === h._id && x.localDate === date
                          );
                          return (
                            <View
                              key={date}
                              accessible
                              accessibilityLabel={
                                date +
                                (done
                                  ? t(' · done', ' · בוצע')
                                  : t(' · open', ' · פתוח'))
                              }
                              style={{
                                borderRadius: radius.pill,
                                width: space[4],
                                height: space[4],
                                backgroundColor: done ? c.done : c.paper,
                                borderWidth: 1,
                                borderColor: done ? c.done : c.lineControl,
                              }}
                            />
                          );
                        })}
                      </Row>
                      <Check
                        habit={h}
                        checks={checks}
                        source="habits"
                        day={day}
                      />
                    </Card>
                  ))
                ) : (
                  <Empty />
                )}
              </>
            );
          const habit = habits.find((x) => x._id === id);
          return habit ? (
            <>
              <HabitEdit habit={habit} />
              <T tone="heading">
                {t('Last six weeks', 'ששת השבועות האחרונים')}
              </T>
              <Row>
                {Array.from({ length: 42 }, (_, i) => shift(day, -i)).map(
                  (d) => (
                    <Check
                      key={d}
                      habit={habit}
                      day={d}
                      checks={checks}
                      source="habits"
                    />
                  )
                )}
              </Row>
            </>
          ) : (
            <Missing />
          );
        }}
      </Read>
    </Page>
  );
}
type Item = RecordRow<'flow_items'>;
type Kind = Item['kind'];
function ItemForm({ item, kind }: { item?: Item; kind: Kind }) {
  const { api, t } = useFlow();
  const [title, set] = useState(item?.title ?? '');
  const [body, write] = useState(item?.body ?? '');
  const card = kind === 'card';
  const module = kind === 'module';
  return (
    <Card>
      <Field
        label={card ? t('Question', 'שאלה') : t('Title', 'כותרת')}
        maxLength={200}
        value={title}
        set={set}
      />
      <Field
        lines
        label={
          card
            ? t('Answer', 'תשובה')
            : module
              ? t('Outline', 'מתווה')
              : t('One step per line', 'שלב בכל שורה')
        }
        value={body}
        maxLength={20000}
        set={write}
      />
      <A
        primary={!item}
        label={
          item
            ? t('Save changes', 'שמירת שינויים')
            : card
              ? t('Add card', 'הוספת כרטיס')
              : module
                ? t('Save draft', 'שמירת טיוטה')
                : t('Create routine', 'יצירת שגרה')
        }
        disabled={!title.trim() || !body.trim()}
        onPress={async () => {
          const fields = { title: title.trim(), body: body.trim() };
          if (item)
            await api.update('flow_items', item._id, {
              ...fields,
              ...(module ? { enabled: false } : {}),
            });
          else {
            const id = await api.create('flow_items', {
              ...fields,
              kind,
              enabled: !module,
            });
            set('');
            write('');
            if (module) go('/modules/preview/' + id);
          }
        }}
      />
      {item ? (
        <A
          danger
          label={module ? t('Discard', 'ביטול טיוטה') : t('Remove', 'הסרה')}
          onPress={async () => {
            await api.archive('flow_items', item._id);
            if (!card) back();
          }}
        />
      ) : null}
    </Card>
  );
}
function StudyCard({ item }: { item: Item }) {
  const { t } = useFlow();
  const [show, reveal] = useState(false);
  const [edit, toggle] = useState(false);
  const [result, rate] = useState('');
  return (
    <Card>
      <T tone="heading">{item.title}</T>
      {result ? <T tone="accent">{result}</T> : null}
      {show ? (
        <>
          <T>{item.body}</T>
          <Row>
            {[t('Got it', 'ידעתי'), t('Review again', 'לחזרה')].map((label) => (
              <A
                key={label}
                label={label}
                onPress={() => {
                  rate(label);
                  reveal(false);
                }}
              />
            ))}
          </Row>
        </>
      ) : (
        <A
          label={t('Reveal answer', 'הצגת תשובה')}
          onPress={() => reveal(true)}
        />
      )}
      <A
        label={edit ? t('Close', 'סגירה') : t('Edit', 'עריכה')}
        onPress={() => toggle(!edit)}
      />
      {edit ? <ItemForm item={item} kind="card" /> : null}
    </Card>
  );
}
export function Items({
  kind,
  detail = false,
  children,
}: {
  kind: Kind;
  detail?: boolean;
  children?: React.ReactNode;
}) {
  const { t, api, device, setDevice } = useFlow();
  const module = kind === 'module';
  const id = useId(module ? 'draftId' : 'id');
  const [index, step] = useState(0);
  return (
    <Page
      title={
        module
          ? t('Modules', 'מודולים')
          : kind === 'card'
            ? t('Study', 'למידה')
            : t('Routines', 'שגרות')
      }
    >
      {children}
      <Read keys={['flow_items']}>
        {(db) => {
          const items = db.flow_items.filter((i) => i.kind === kind);
          if (!detail)
            return (
              <>
                {module ? (
                  <A
                    label={t(
                      'Plain mode · hide outlines',
                      'מצב פשוט · הסתרת מתווים'
                    )}
                    selected={device.plainMode}
                    onPress={() =>
                      setDevice({ ...device, plainMode: !device.plainMode })
                    }
                  />
                ) : null}
                {kind === 'card' ? (
                  <T tone="muted">
                    {items.length} {t('study cards', 'כרטיסיות לימוד')}
                  </T>
                ) : null}
                <ItemForm kind={kind} />
                {!items.length ? (
                  <Empty />
                ) : (
                  items.map((item) =>
                    kind === 'card' ? (
                      <StudyCard key={item._id} item={item} />
                    ) : (
                      <Card key={item._id}>
                        <LinkRow
                          title={item.title}
                          href={
                            (module ? '/modules/preview/' : '/routines/') +
                            item._id
                          }
                        />
                        {module && item.enabled ? (
                          <A
                            label={t('Turn off', 'כיבוי')}
                            onPress={() =>
                              api.update('flow_items', item._id, {
                                enabled: false,
                              })
                            }
                          />
                        ) : null}
                      </Card>
                    )
                  )
                )}
              </>
            );
          const item = items.find((i) => i._id === id);
          if (!item) return <Missing />;
          const steps = item.body.split('\n').filter((s) => s.trim());
          return (
            <>
              <T tone="heading">{item.title}</T>
              {module ? (
                <Card>
                  <T>{item.body}</T>
                  <A
                    primary={!item.enabled}
                    label={
                      item.enabled
                        ? t('Enabled', 'פעיל')
                        : t('Approve outline', 'אישור המתווה')
                    }
                    disabled={item.enabled}
                    onPress={() =>
                      api.update('flow_items', id, { enabled: true })
                    }
                  />
                </Card>
              ) : (
                <Card>
                  <Row>
                    <Tag
                      pink
                      label={
                        Math.min(index + 1, steps.length) + ' / ' + steps.length
                      }
                    />
                  </Row>
                  <Progress value={(100 * index) / Math.max(steps.length, 1)} />
                  <T>{steps[index] ?? t('Routine complete', 'השגרה הושלמה')}</T>
                  <Row>
                    {index < steps.length ? (
                      <A
                        primary
                        label={t('Next step', 'השלב הבא')}
                        onPress={() => step(index + 1)}
                      />
                    ) : null}
                    <A
                      label={t('Restart', 'התחלה מחדש')}
                      onPress={() => step(0)}
                    />
                  </Row>
                </Card>
              )}
              <ItemForm kind={kind} item={item} />
            </>
          );
        }}
      </Read>
    </Page>
  );
}
function GoalForm({ goal }: { goal?: RecordRow<'goals'> }) {
  const { t, api, zone } = useFlow();
  const [title, set] = useState(goal?.title ?? '');
  const [description, describe] = useState(goal?.description ?? '');
  const [percent, progress] = useState(String(goal?.progressPercent ?? 0));
  const [target, when] = useState(
    goal?.targetDate ? zone.day(goal.targetDate) : ''
  );
  const [status, change] = useState<Fields['goals']['status']>(
    goal?.status ?? 'active'
  );
  return (
    <Card>
      <Field label={t('Goal', 'מטרה')} value={title} set={set} />
      {goal ? (
        <>
          <Field
            label={t('Description', 'תיאור')}
            value={description}
            set={describe}
            lines
          />
          <Field
            label={t('Target · YYYY-MM-DD', 'יעד · YYYY-MM-DD')}
            value={target}
            set={when}
            ltr
          />
          <Field
            label={t('Progress · %', 'התקדמות · %')}
            keyboardType="number-pad"
            value={percent}
            set={progress}
            ltr
          />
          <Pick
            values={['active', 'completed', 'archived'] as const}
            labels={[
              t('Active', 'פעילה'),
              t('Complete', 'הושלמה'),
              t('Archived', 'בארכיון'),
            ]}
            value={status}
            set={change}
          />
        </>
      ) : null}
      <A
        primary
        disabled={!title.trim()}
        label={goal ? t('Save', 'שמירה') : t('Add goal', 'הוספת מטרה')}
        onPress={async () => {
          requireValid(percent.trim() && +percent >= 0 && +percent <= 100);
          if (goal)
            await api.update('goals', goal._id, {
              title: title.trim(),
              description: description || null,
              targetDate: target ? zone.at(target) : null,
              progressPercent: +percent,
              status,
            });
          else {
            await api.create('goals', {
              title: title.trim(),
              progressPercent: 0,
              status: 'active',
            });
            set('');
          }
        }}
      />
      {goal ? (
        <A
          danger
          label={t('Remove', 'הסרה')}
          onPress={async () => {
            await api.archive('goals', goal._id);
            back();
          }}
        />
      ) : null}
    </Card>
  );
}
export function Goals({ mode }: { mode: 'goals' | 'goal' | 'progress' }) {
  const { t } = useFlow();
  const id = useId();
  return (
    <Page
      title={
        mode === 'progress'
          ? t('Goal progress', 'התקדמות במטרות')
          : t('Goals', 'מטרות')
      }
    >
      <Read keys={['goals']}>
        {({ goals }) => {
          if (mode === 'goal') {
            const row = goals.find((r) => r._id === id);
            return row ? <GoalForm goal={row} /> : <Missing />;
          }
          return (
            <>
              {mode === 'goals' ? (
                <>
                  <GoalForm />
                  <Go
                    href="/goals/progress"
                    label={t('Show progress', 'הצגת התקדמות')}
                  />
                </>
              ) : (
                <T>
                  {goals.filter((g) => g.status === 'completed').length} /{' '}
                  {goals.length} {t('complete', 'הושלמו')}
                </T>
              )}
              {!goals.length ? (
                <Empty />
              ) : (
                goals.map((g) => (
                  <Card key={g._id}>
                    <LinkRow
                      title={g.title}
                      detail={(g.progressPercent ?? 0) + '%'}
                      href={'/goals/' + g._id}
                    />
                    <Progress value={g.progressPercent ?? 0} />
                  </Card>
                ))
              )}
            </>
          );
        }}
      </Read>
    </Page>
  );
}
