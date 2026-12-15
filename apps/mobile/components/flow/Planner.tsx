import { Plus, Square, SquareCheck } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { accepted, linked, open, proposal, sorted } from '@/lib/flow/actions';
import {
  type Level,
  type Row as RecordRow,
  requireValid,
  type Status,
  uuid,
} from '@/lib/flow/types';
import { space } from '@/lib/flow/zen';
import { useFlow } from './App';
import { Agenda } from './Calendar';
import { Nudge } from './Coach';
import { HabitStrip } from './Life';
import { BodyEditor } from './Pages';
import {
  A,
  Card,
  Confirm,
  Empty,
  Field,
  Go,
  go,
  Levels,
  LinkRow,
  Missing,
  Page,
  Pick,
  Read,
  Row,
  T,
  useId,
} from './UI';
import { Tag } from './Zen';

type Task = RecordRow<'tasks'>;
type Note = RecordRow<'notes'>;
export function Capture() {
  const { t, api, day, zone } = useFlow();
  const [body, set] = useState('');
  const [draft, edit] = useState<ReturnType<typeof proposal>>();
  const [keep, toggle] = useState(false);
  const [date, when] = useState(day);
  const [noteId] = useState(uuid);
  const [planned, mark] = useState(false);
  async function saveNote() {
    await api.create(
      'notes',
      {
        title: t('Capture', 'איסוף'),
        body,
        pageType: 'brain-dump',
        date,
      },
      noteId
    );
    go('/tasks');
  }
  if (planned)
    return (
      <Page title={t('Tasks saved', 'המשימות נשמרו')}>
        <Card>
          <T>
            {t(
              'Your tasks are in the planner. The original note still needs to be saved.',
              'המשימות בתכנון. נותר לשמור את הדף המקורי.'
            )}
          </T>
          <A
            primary
            label={t('Retry note', 'שמירת הדף שוב')}
            onPress={saveNote}
          />
          <Go href="/tasks" label={t('View tasks', 'צפייה במשימות')} />
        </Card>
      </Page>
    );
  const count = draft?.filter((r) => r.decision === 'keep').length ?? 0;
  return (
    <Page
      title={
        draft
          ? t('Review your plan', 'בדיקת התוכנית')
          : t('Brain dump', 'כל מה שבראש')
      }
    >
      {!draft ? (
        <Card>
          <T>
            {t(
              'One thought per line. Choose what becomes a task next.',
              'מחשבה בכל שורה. בשלב הבא נבחר מה יהפוך למשימה.'
            )}
          </T>
          <Field
            lines
            label={t('What’s on your mind?', 'מה עובר לך בראש?')}
            value={body}
            set={set}
          />
          <A
            primary
            label={t('Review tasks', 'בדיקת משימות')}
            disabled={!body.trim()}
            onPress={() => edit(proposal(body))}
          />
        </Card>
      ) : (
        <>
          <Field
            label={t('Day · YYYY-MM-DD', 'יום · YYYY-MM-DD')}
            value={date}
            set={when}
            ltr
          />
          {draft.map((r, i) => (
            <Card key={r.id}>
              <Field
                label={t('Task ', 'משימה ') + (i + 1)}
                value={r.title}
                set={(title) =>
                  edit(draft.map((x) => (x === r ? { ...x, title } : x)))
                }
                maxLength={500}
              />
              <A
                label={
                  r.decision === 'keep'
                    ? t('Drop', 'הסרה')
                    : t('Restore', 'החזרה')
                }
                selected={r.decision === 'drop'}
                onPress={() =>
                  edit(
                    draft.map((x) =>
                      x === r
                        ? {
                            ...x,
                            decision: r.decision === 'keep' ? 'drop' : 'keep',
                          }
                        : x
                    )
                  )
                }
              />
            </Card>
          ))}
          <A
            label={t('Keep the original as a note', 'שמירת המקור כדף')}
            selected={keep}
            disabled={!count}
            onPress={() => toggle(!keep)}
          />
          <A
            primary
            label={t('Confirm ', 'אישור ') + count}
            disabled={!count}
            onPress={async () => {
              const rows = accepted(draft, zone.at(date));
              await api.plan(rows);
              if (keep) {
                mark(true);
                await saveNote();
                return;
              }
              go('/tasks');
            }}
          />
          <A
            label={t('Start over', 'התחלה מחדש')}
            onPress={() => {
              edit(undefined);

              mark(false);
              toggle(false);
            }}
          />
        </>
      )}
    </Page>
  );
}
function QuickAdd({
  project,
  main = false,
}: {
  project?: Note;
  main?: boolean;
}) {
  const { api, t, c, day, zone } = useFlow();
  const [title, set] = useState('');
  return (
    <Card>
      <Field
        label={t('Quick add', 'הוספה מהירה')}
        value={title}
        set={set}
        maxLength={500}
        placeholder={t('A small next step', 'צעד קטן הבא')}
      />
      <A
        primary={main}
        icon={
          <Plus
            color={main && title.trim() ? c.onAccent : c.inkMuted}
            size={18}
          />
        }
        label={t('Add task', 'הוספת משימה')}
        disabled={!title.trim()}
        onPress={async () => {
          await api.create('tasks', {
            title: title.trim(),
            status: 'todo',
            priority: 'medium',
            dueAt: zone.at(day),
            ...(project
              ? { projectId: project._id, projectName: project.title }
              : {}),
          });
          set('');
        }}
      />
    </Card>
  );
}
function TaskLine({ task, edit }: { task: Task; edit?: () => void }) {
  const { t, c, api, zone } = useFlow();
  const done = task.status === 'done';
  const Box = done ? SquareCheck : Square;
  return (
    <View
      style={{
        gap: space[1],
        borderBottomWidth: 1,
        borderColor: c.line,
        paddingBottom: space[2],
      }}
    >
      <Row>
        <A
          iconOnly={!done}
          quiet
          icon={
            <Box
              size={22}
              color={done ? c.done : c.lineControl}
              strokeWidth={1.5}
            />
          }
          label={
            task.status === 'done'
              ? t('Reopen', 'פתיחה מחדש')
              : t('Done', 'סיום')
          }
          name={t('Toggle ', 'שינוי מצב ') + task.title}
          selected={task.status === 'done'}
          onPress={() => api.toggle(task)}
        />
        <View style={{ flex: 1, gap: space[1] }}>
          <T tone={done ? 'done' : 'body'}>{task.title}</T>
          {task.projectName ? <Tag label={task.projectName} pink /> : null}
          {task.dueAt != null ? (
            <T tone="meta">{zone.day(task.dueAt)}</T>
          ) : null}
        </View>
      </Row>
      {edit ? (
        <Row>
          <A quiet label={t('Edit', 'עריכה')} onPress={edit} />
          <A
            danger
            label={t('Remove', 'הסרה')}
            onPress={() => api.archive('tasks', task._id)}
          />
        </Row>
      ) : null}
    </View>
  );
}
export function Today() {
  const { t, day, zone, lang, api, now, run, account } = useFlow();
  const hour = Number(zone.time(now).slice(0, 2));
  const greet =
    hour < 12
      ? t('Good morning', 'בוקר טוב')
      : hour < 18
        ? t('Good afternoon', 'צהריים טובים')
        : t('Good evening', 'ערב טוב');
  const name = account?.profile?.name;
  const date = new Intl.DateTimeFormat(lang === 'he' ? 'he-IL' : 'en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: zone.timeZone,
  }).format(now);
  return (
    <Page tab eyebrow={name ? greet + ', ' + name : greet} title={date}>
      <Read
        keys={[
          'tasks',
          'habits',
          'habit_check_ins',
          'day_plans',
          'calendar_events',
          'time_blocks',
          'nags',
        ]}
      >
        {(db) => {
          const plan = db.day_plans.find((r) => r.localDate === day);
          const tasks = sorted(db.tasks.filter(open));
          const earlier = tasks.filter(
            (r) => r.dueAt != null && zone.day(r.dueAt) < day
          );
          const list = tasks.filter(
            (r) =>
              r.dueAt == null ||
              zone.day(r.dueAt) === day ||
              plan?.topTaskIds?.includes(r._id)
          );
          const next =
            list.find((x) => x._id === plan?.topTaskIds?.[0]) ?? list[0];
          return (
            <>
              <Card wash>
                <T tone="eyebrow">{t('Next up', 'הבא בתור')}</T>
                <T tone="heading">
                  {next?.title ??
                    t('Room for a fresh start', 'מקום להתחלה חדשה')}
                </T>
                {plan?.intention ? (
                  <T>{plan.intention}</T>
                ) : !next ? (
                  <T tone="muted">
                    {t(
                      'Capture a thought or add one small task to begin.',
                      'אפשר להתחיל במחשבה או במשימה קטנה אחת.'
                    )}
                  </T>
                ) : null}
                {next ? (
                  <Row>
                    {next.projectName ? (
                      <Tag label={next.projectName} pink />
                    ) : null}
                    {next.timeEstimate ? (
                      <Tag label={next.timeEstimate + t(' min', ' דק׳')} />
                    ) : null}
                    {next.energy ? (
                      <Tag
                        label={
                          next.energy === 'low'
                            ? t('Low energy', 'אנרגיה נמוכה')
                            : next.energy === 'medium'
                              ? t('Steady', 'קצב רגיל')
                              : t('High energy', 'אנרגיה גבוהה')
                        }
                      />
                    ) : null}
                  </Row>
                ) : null}
                <Row>
                  {next ? (
                    <A
                      primary
                      label={t('Done', 'סיום')}
                      onPress={() => api.toggle(next)}
                    />
                  ) : null}
                  <Go
                    primary={!next}
                    href="/capture"
                    label={t('Capture', 'איסוף')}
                  />
                  <Go href="/plan" label={t('Plan', 'תכנון')} />
                  <Go
                    href={
                      next
                        ? '/session-player?task=' + next._id
                        : '/session-player'
                    }
                    label={t('Focus', 'מיקוד')}
                  />
                </Row>
              </Card>
              <QuickAdd />
              {earlier.map((task) => (
                <LinkRow
                  key={task._id}
                  title={task.title}
                  detail={t('Bring to today', 'העברה להיום')}
                  onPress={() => void actions(task)}
                />
              ))}
              {list
                .filter((r) => r !== next)
                .map((task) => (
                  <TaskLine key={task._id} task={task} />
                ))}
              <Row>
                <Go href="/daily-note" label={t('Daily note', 'דף יומי')} />
                <Go href="/calendar" label={t('Calendar', 'לוח שנה')} />
              </Row>
              <Agenda
                day={day}
                events={db.calendar_events}
                blocks={db.time_blocks}
              />
              <HabitStrip habits={db.habits} checks={db.habit_check_ins} />
              <Nudge nags={db.nags} />
            </>
          );
        }}
      </Read>
    </Page>
  );
  function actions(task: Task) {
    return run(() => api.update('tasks', task._id, { dueAt: zone.at(day) }));
  }
}
const statuses = ['todo', 'in_progress', 'done', 'cancelled'] as const;
function StatusPick({
  status,
  set,
}: {
  status: Status;
  set: (s: Status) => void;
}) {
  const { t } = useFlow();
  return (
    <Pick values={statuses} labels={statusLabels(t)} value={status} set={set} />
  );
}
function statusLabels(t: ReturnType<typeof useFlow>['t']) {
  return [
    t('To do', 'לביצוע'),
    t('In progress', 'בביצוע'),
    t('Done', 'הושלם'),
    t('Cancelled', 'בוטל'),
  ];
}
function Details({
  task,
  projects,
  close,
}: {
  task: Task;
  projects: Note[];
  close: () => void;
}) {
  const { t, api, zone } = useFlow();
  const [title, setTitle] = useState(task.title);
  const [description, describe] = useState(task.description ?? '');
  const [priority, rank] = useState(task.priority);
  const [energy, level] = useState(task.energy);
  const [date, when] = useState(task.dueAt == null ? '' : zone.day(task.dueAt));
  const [duration, estimate] = useState(String(task.timeEstimate ?? ''));
  const [flex, change] = useState(task.flexibility);
  const [status, move] = useState(task.status);
  const [project, assign] = useState(task.projectId);
  return (
    <Card>
      <Field
        label={t('Title', 'כותרת')}
        value={title}
        set={setTitle}
        maxLength={500}
      />
      <Field
        lines
        label={t('Description', 'תיאור')}
        value={description}
        set={describe}
      />
      <T>{t('Project', 'פרויקט')}</T>
      <Row>
        <A
          label={t('None', 'ללא')}
          selected={!project}
          onPress={() => assign(null)}
        />
        {projects.map((p) => (
          <A
            key={p._id}
            label={p.title}
            selected={project === p._id}
            onPress={() => assign(p._id)}
          />
        ))}
      </Row>
      <T>{t('Priority', 'עדיפות')}</T>
      <Levels value={priority} set={rank} />
      <T>{t('Energy', 'אנרגיה')}</T>
      <Levels value={energy} set={level} />
      <Field
        label={t('Due day · YYYY-MM-DD', 'תאריך יעד · YYYY-MM-DD')}
        value={date}
        set={when}
        ltr
      />
      <Field
        label={t('Minutes', 'דקות')}
        keyboardType="number-pad"
        ltr
        value={duration}
        set={estimate}
      />
      <Pick
        values={['fixed', 'elastic'] as const}
        labels={[t('Fixed', 'קבועה'), t('Flexible', 'גמישה')]}
        value={flex}
        set={change}
      />
      <StatusPick status={status} set={move} />
      <Row>
        <A
          primary
          label={t('Save', 'שמירה')}
          onPress={async () => {
            requireValid(
              title.trim() &&
                (!duration || (Number.isInteger(+duration) && +duration > 0))
            );
            await api.update('tasks', task._id, {
              title: title.trim(),
              description: description || null,
              priority,
              energy: energy ?? null,
              dueAt: date ? zone.at(date) : null,
              timeEstimate: duration ? +duration : null,
              flexibility: flex ?? null,
              status,
              completedAt:
                status === 'done' ? (task.completedAt ?? Date.now()) : null,
              ...(project === task.projectId
                ? {}
                : {
                    projectId: project ?? null,
                    projectName:
                      projects.find((p) => p._id === project)?.title ?? null,
                  }),
            });
            close();
          }}
        />
        <A label={t('Cancel', 'ביטול')} onPress={close} />
      </Row>
      <Steps task={task} />
    </Card>
  );
}
export function Tasks() {
  const { t } = useFlow();
  const target = useId('task');
  const [selected, choose] = useState<string | null>(null);
  const id = selected ?? target;
  return (
    <Page tab title={t('Tasks', 'משימות')}>
      <Read keys={['tasks', 'notes']}>
        {(db) => {
          const task = db.tasks.find((r) => r._id === id);
          if (id)
            return task ? (
              <Details
                key={id}
                task={task}
                projects={db.notes.filter((n) => n.pageType === 'project')}
                close={() => choose('')}
              />
            ) : (
              <Missing />
            );
          return (
            <>
              <T tone="muted">
                {db.tasks.filter(open).length} {t('open', 'פתוחות')} ·{' '}
                {db.tasks.filter((task) => task.status === 'done').length}{' '}
                {t('done', 'הושלמו')}
              </T>
              <QuickAdd main />
              <Row>
                <Go href="/tasks/priority" label={t('Priority', 'עדיפות')} />
                <Go href="/tasks/energy" label={t('Energy', 'אנרגיה')} />
                <Go
                  href="/tasks/checklists"
                  label={t('Checklists', 'רשימות')}
                />
                <Go href="/projects" label={t('Projects', 'פרויקטים')} />
              </Row>
              {[true, false].map((active) => {
                const rows = sorted(db.tasks.filter((r) => open(r) === active));
                return (
                  <View key={String(active)} style={{ gap: space[2] }}>
                    <T tone="heading">
                      {active
                        ? t('Open', 'פתוחות')
                        : t('Completed and cancelled', 'הושלמו ובוטלו')}
                    </T>
                    {rows.length ? (
                      rows.map((r) => (
                        <TaskLine
                          key={r._id}
                          task={r}
                          edit={() => choose(r._id)}
                        />
                      ))
                    ) : (
                      <Empty />
                    )}
                  </View>
                );
              })}
            </>
          );
        }}
      </Read>
    </Page>
  );
}
function Steps({ task }: { task: Task }) {
  const { t, api } = useFlow();
  const [text, set] = useState('');
  const steps = task.checklist ?? [];
  const save = (checklist: typeof steps) =>
    api.update('tasks', task._id, { checklist });
  return (
    <>
      {steps.map((step) => (
        <Row key={step.id}>
          <A
            label={step.text}
            selected={step.completed}
            onPress={() =>
              save(
                steps.map((s) =>
                  s.id === step.id ? { ...s, completed: !s.completed } : s
                )
              )
            }
          />
          <Confirm
            label={t('Remove step', 'הסרת שלב')}
            action={() => save(steps.filter((s) => s.id !== step.id))}
          />
        </Row>
      ))}
      <Field label={t('New step', 'שלב חדש')} value={text} set={set} />
      <A
        label={t('Add step', 'הוספת שלב')}
        disabled={!text.trim()}
        onPress={async () => {
          await save([
            ...steps,
            { id: uuid(), text: text.trim(), completed: false },
          ]);
          set('');
        }}
      />
    </>
  );
}
export function TaskView({
  mode,
}: {
  mode: 'priority' | 'energy' | 'checklists';
}) {
  const { t, api } = useFlow();
  const [filter, set] = useState<Level>();
  const list = mode === 'checklists';
  return (
    <Page
      title={
        list
          ? t('Checklists', 'רשימות')
          : mode === 'priority'
            ? t('Priority', 'עדיפות')
            : t('Energy', 'אנרגיה')
      }
    >
      {!list ? (
        <>
          <Levels value={filter} set={set} />
          <A label={t('All', 'הכול')} onPress={() => set(undefined)} />
        </>
      ) : null}
      <Read keys={['tasks']}>
        {({ tasks }) => {
          const rows = sorted(
            tasks.filter((r) => list || !filter || r[mode] === filter)
          );
          return rows.length ? (
            rows.map((task) => (
              <Card key={task._id}>
                <T tone="heading">{task.title}</T>
                {task.flexibility === 'fixed' ? (
                  <T tone="accent">{t('Fixed', 'קבועה')}</T>
                ) : null}
                {mode === 'checklists' ? (
                  <Steps task={task} />
                ) : (
                  <Levels
                    value={task[mode]}
                    set={(v) => api.update('tasks', task._id, { [mode]: v })}
                  />
                )}
              </Card>
            ))
          ) : (
            <Empty />
          );
        }}
      </Read>
    </Page>
  );
}
export function Projects({ mode }: { mode: 'projects' | 'project' | 'board' }) {
  const { t, api } = useFlow();
  const id = useId();
  const [title, set] = useState('');
  return (
    <Page
      title={
        mode === 'board'
          ? t('Project board', 'לוח הפרויקט')
          : t('Projects', 'פרויקטים')
      }
    >
      <Read keys={['notes', 'tasks']}>
        {(db) => {
          const projects = db.notes.filter((n) => n.pageType === 'project');
          if (mode === 'projects')
            return (
              <>
                <Field
                  label={t('Project name', 'שם הפרויקט')}
                  value={title}
                  set={set}
                />
                <A
                  primary
                  label={t('Create project', 'יצירת פרויקט')}
                  disabled={!title.trim()}
                  onPress={async () => {
                    const key = await api.create('notes', {
                      title: title.trim(),
                      pageType: 'project',
                      body: '',
                    });
                    set('');
                    go('/projects/' + key);
                  }}
                />
                {!projects.length ? (
                  <Empty />
                ) : (
                  projects.map((p) => (
                    <LinkRow
                      key={p._id}
                      title={p.title}
                      detail={
                        String(db.tasks.filter((x) => linked(x, p)).length) +
                        ' ' +
                        t('tasks', 'משימות')
                      }
                      href={'/projects/' + p._id}
                    />
                  ))
                )}
              </>
            );
          const project = projects.find((p) => p._id === id);
          if (!project) return <Missing />;
          const tasks = sorted(db.tasks.filter((x) => linked(x, project)));
          if (mode === 'board')
            return statuses.map((s, i) => (
              <Card key={s}>
                <T tone="heading">{statusLabels(t)[i]}</T>
                {!tasks.some((task) => task.status === s) ? <Empty /> : null}
                {tasks
                  .filter((task) => task.status === s)
                  .map((r) => (
                    <View key={r._id}>
                      <T>{r.title}</T>
                      <StatusPick
                        status={s}
                        set={(status) =>
                          api.update('tasks', r._id, {
                            status,
                            completedAt: status === 'done' ? Date.now() : null,
                          })
                        }
                      />
                    </View>
                  ))}
              </Card>
            ));
          return (
            <>
              <T tone="heading">{project.title}</T>
              <BodyEditor
                body={project.body}
                save={(body) => api.update('notes', id, { body })}
              />
              <Go
                href={'/projects/' + id + '/kanban'}
                label={t('Open board', 'פתיחת לוח')}
              />
              <QuickAdd project={project} />
              {tasks.map((task) => (
                <TaskLine
                  key={task._id}
                  task={task}
                  edit={() => go('/tasks?task=' + task._id)}
                />
              ))}
            </>
          );
        }}
      </Read>
    </Page>
  );
}
