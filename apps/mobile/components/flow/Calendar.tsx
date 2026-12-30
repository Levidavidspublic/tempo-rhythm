import { useState } from 'react';
import { open, sorted } from '@/lib/flow/actions';
import {
  clock,
  hhmm,
  intersects,
  minutes,
  month,
  shift,
  validDay,
  weekStart,
} from '@/lib/flow/dates';
import {
  type Details,
  type Level,
  type Row as RecordRow,
  type Rows,
  requireValid,
  uuid,
} from '@/lib/flow/types';
import { useFlow } from './App';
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
  Page,
  Pick,
  Read,
  Row,
  T,
  useId,
} from './UI';

type Event = RecordRow<'calendar_events'>;
type Block = RecordRow<'time_blocks'>;
export function Agenda({
  day,
  events,
  blocks,
  edit,
}: {
  day: string;
  events: Event[];
  blocks: Block[];
  edit?: (event: Event) => void;
}) {
  const { t, zone, lang } = useFlow();
  const filter = (e: Event | Block) => intersects(e, day, shift(day, 1), zone);
  const fixed = events
    .filter(filter)
    .sort((a, b) => (a.startsAtMs ?? 0) - (b.startsAtMs ?? 0));
  const work = blocks
    .filter(filter)
    .sort((a, b) => a.startsAtMs - b.startsAtMs);
  return (
    <Card>
      <T tone="heading">
        {new Intl.DateTimeFormat(lang === 'he' ? 'he-IL' : 'en-GB', {
          weekday: 'long',
          day: 'numeric',
          month: 'long',
          year: 'numeric',
          timeZone: 'UTC',
        }).format(new Date(day + 'T12:00:00Z'))}
      </T>
      {!fixed.length && !work.length ? (
        <Empty>
          {t('No events or time blocks.', 'אין אירועים או מקטעי זמן.')}
        </Empty>
      ) : null}
      {fixed.map((e) => (
        <LinkRow
          key={e._id}
          title={e.title}
          detail={
            e.startDate
              ? t('All day', 'כל היום')
              : zone.time(e.startsAtMs!) +
                (e.endsAtMs ? ' – ' + zone.time(e.endsAtMs) : '')
          }
          onPress={edit ? () => edit(e) : () => go('/calendar?day=' + day)}
        />
      ))}
      {work.map((b) => (
        <LinkRow
          key={b._id}
          title={b.title}
          detail={zone.time(b.startsAtMs) + ' – ' + zone.time(b.endsAtMs)}
          href={'/plan?day=' + b.localDate}
        />
      ))}
    </Card>
  );
}
function EventForm({
  event,
  day,
  close,
}: {
  event?: Event;
  day: string;
  close: () => void;
}) {
  const { t, api, zone } = useFlow();
  const [title, set] = useState(event?.title ?? '');
  const [all, toggle] = useState(!!event?.startDate);
  const [start, setStart] = useState(
    event?.startDate ?? (event?.startsAtMs ? zone.day(event.startsAtMs) : day)
  );
  const [end, setEnd] = useState(
    event?.endDate ?? (event?.endsAtMs ? zone.day(event.endsAtMs) : day)
  );
  const [time, from] = useState(
    event?.startsAtMs ? zone.time(event.startsAtMs) : '09:00'
  );
  const [until, to] = useState(
    event?.endsAtMs ? zone.time(event.endsAtMs) : ''
  );
  return (
    <Card>
      <Field label={t('Event title', 'שם האירוע')} value={title} set={set} />
      <A
        label={t('All day', 'כל היום')}
        selected={all}
        onPress={() => {
          toggle(!all);
          if (validDay(start)) setEnd(all ? start : shift(start, 1));
        }}
      />
      <Field
        label={t('Start · YYYY-MM-DD', 'התחלה · YYYY-MM-DD')}
        value={start}
        set={setStart}
        ltr
      />
      {!all ? (
        <Field
          label={t('Start time · HH:MM', 'שעת התחלה · HH:MM')}
          value={time}
          set={from}
          ltr
        />
      ) : null}
      <Field
        label={t('End day (exclusive)', 'יום סיום (לא כולל)')}
        value={end}
        set={setEnd}
        ltr
      />
      {!all ? (
        <Field
          label={t('End time (optional)', 'שעת סיום (רשות)')}
          value={until}
          set={to}
          ltr
        />
      ) : null}
      <Row>
        <A
          label={t('Save event', 'שמירת אירוע')}
          primary
          onPress={async () => {
            const startsAtMs = all ? null : zone.at(start, time);
            const endsAtMs = all || !until ? null : zone.at(end, until);
            requireValid(
              title.trim() &&
                (all
                  ? validDay(start) && validDay(end) && start < end
                  : endsAtMs == null || endsAtMs > startsAtMs!)
            );
            const fields = {
              title: title.trim(),
              startsAtMs,
              endsAtMs,
              startDate: all ? start : null,
              endDate: all ? end : null,
            };
            if (event) await api.update('calendar_events', event._id, fields);
            else await api.create('calendar_events', fields);
            close();
          }}
        />
        {event ? (
          <A
            danger
            label={t('Remove', 'הסרה')}
            onPress={async () => {
              await api.archive('calendar_events', event._id);
              close();
            }}
          />
        ) : null}
        <A label={t('Cancel', 'ביטול')} onPress={close} />
      </Row>
    </Card>
  );
}
export function Calendar() {
  const { t, day, pref } = useFlow();
  const requested = useId('day');
  const [date, set] = useState(validDay(requested) ? requested : day);
  const [mode, choose] = useState<'day' | 'week' | 'month'>('day');
  const [edit, select] = useState<Event | 'new'>();
  const start =
    mode === 'day'
      ? date
      : mode === 'week'
        ? weekStart(date, pref?.weekStartsOn)
        : month(date);
  const count =
    mode === 'day'
      ? 1
      : mode === 'week'
        ? 7
        : Number(shift(month(start, 1), -1).slice(-2));
  const move = (n: number) =>
    set(mode === 'month' ? month(start, n) : shift(start, n * count));
  return (
    <Page title={t('Calendar', 'לוח שנה')}>
      {edit ? (
        <EventForm
          event={edit === 'new' ? undefined : edit}
          day={date}
          close={() => select(undefined)}
        />
      ) : (
        <>
          <Pick
            values={['day', 'week', 'month'] as const}
            labels={[t('Day', 'יום'), t('Week', 'שבוע'), t('Month', 'חודש')]}
            value={mode}
            set={choose}
          />
          <Row>
            <A label={t('Previous', 'הקודם')} onPress={() => move(-1)} />
            <A label={t('Today', 'היום')} onPress={() => set(day)} />
            <A label={t('Next', 'הבא')} onPress={() => move(1)} />
          </Row>
          <Row>
            <A
              primary
              label={t('New event', 'אירוע חדש')}
              onPress={() => select('new')}
            />
            <Go
              href={'/plan?day=' + date}
              label={t('Plan day', 'תכנון היום')}
            />
          </Row>
          <Read keys={['calendar_events', 'time_blocks']}>
            {(db) =>
              Array.from({ length: count }, (_, i) => shift(start, i)).map(
                (d) => (
                  <Agenda
                    day={d}
                    key={d}
                    events={db.calendar_events}
                    blocks={db.time_blocks}
                    edit={select}
                  />
                )
              )
            }
          </Read>
        </>
      )}
    </Page>
  );
}
type PlanData = Pick<
  Rows,
  'tasks' | 'calendar_events' | 'habits' | 'day_plans' | 'time_blocks'
>;
function BlockForm({
  day,
  db,
  old,
  close,
}: {
  day: string;
  db: PlanData;
  old?: Block;
  close: () => void;
}) {
  const { api, t, zone } = useFlow();
  const schedule = clock(
    db.day_plans.find((p) => p.localDate === day)?.timezone ?? zone.timeZone
  );
  const [blockId] = useState(uuid);
  const stale =
    old &&
    db.time_blocks.find((b) => b._id === old._id)?.updatedAt !== old.updatedAt;
  const [title, set] = useState(old?.title ?? '');
  const [time, at] = useState(hhmm(old?.startMinute ?? 540));
  const [duration, estimate] = useState(String(old?.durationMinutes ?? 30));
  const [kind, pick] = useState<Details['kind']>(old?.kind ?? 'focus');
  const [link, choose] = useState<string>();
  return (
    <Card>
      <Field label={t('Block title', 'שם המקטע')} value={title} set={set} />
      <Field
        label={t('Time · HH:MM', 'שעה · HH:MM')}
        value={time}
        set={at}
        ltr
      />
      <Field
        label={t('Minutes · 5–720', 'דקות · 5–720')}
        value={duration}
        set={estimate}
        keyboardType="number-pad"
        ltr
      />
      {!old ? (
        <>
          <Pick
            values={['focus', 'task', 'habit', 'break', 'other'] as const}
            labels={[
              t('Focus', 'מיקוד'),
              t('Task', 'משימה'),
              t('Habit', 'הרגל'),
              t('Break', 'הפסקה'),
              t('Other', 'אחר'),
            ]}
            value={kind}
            set={(v) => {
              pick(v);
              choose(undefined);
            }}
          />
          {(kind === 'task'
            ? db.tasks.filter(open)
            : kind === 'habit'
              ? db.habits
              : []
          ).map((item) => {
            const name = 'title' in item ? item.title : item.name;
            return (
              <A
                key={item._id}
                label={name}
                selected={link === item._id}
                onPress={() => {
                  choose(item._id);
                  set(name);
                }}
              />
            );
          })}
        </>
      ) : null}
      <Row>
        <A
          primary
          disabled={stale}
          label={
            stale
              ? t('Reopen this block', 'יש לפתוח את המקטע מחדש')
              : t('Save block', 'שמירת מקטע')
          }
          onPress={async () => {
            requireValid(
              title.trim() &&
                Number.isInteger(+duration) &&
                +duration >= 5 &&
                +duration <= 720
            );
            const startsAtMs = schedule.at(day, time);
            const details = {
              title: title.trim(),
              startMinute: minutes(time),
              kind,
              durationMinutes: +duration,
              startsAtMs,
              endsAtMs: startsAtMs + Number(duration) * 60000,
            };
            await api.block(
              old
                ? {
                    action: 'edit',
                    id: old._id,
                    version: old.updatedAt,
                    ...details,
                  }
                : {
                    action: 'create',
                    id: blockId,
                    localDate: day,
                    ...details,
                    ...(kind === 'task' && link
                      ? { taskId: link }
                      : kind === 'habit' && link
                        ? { habitId: link }
                        : {}),
                  }
            );
            close();
          }}
        />
        <A label={t('Cancel', 'ביטול')} onPress={close} />
      </Row>
    </Card>
  );
}
function DayPlan({ db, day }: { db: PlanData; day: string }) {
  const { api, t, zone } = useFlow();
  const plan = db.day_plans.find((p) => p.localDate === day);
  const [intention, set] = useState(plan?.intention ?? '');
  const [energy, choose] = useState<Level>(plan?.energy ?? 'medium');
  const [top, select] = useState(plan?.topTaskIds ?? []);
  const [editing, edit] = useState<Block | 'new'>();
  return (
    <>
      <T tone="meta">{day}</T>
      <Field label={t('Intention', 'כוונה')} value={intention} set={set} />
      <T>{t('Energy', 'אנרגיה')}</T>
      <Levels value={energy} set={choose} />
      <T tone="heading">{t('Top three', 'שלוש המשימות שלי')}</T>
      {db.tasks.length ? (
        sorted(db.tasks).map((r) => (
          <A
            key={r._id}
            selected={top.includes(r._id)}
            disabled={!top.includes(r._id) && top.length >= 3}
            label={r.title}
            onPress={() =>
              select(
                top.includes(r._id)
                  ? top.filter((x) => x !== r._id)
                  : [...top, r._id]
              )
            }
          />
        ))
      ) : (
        <Go href="/tasks" label={t('Add tasks', 'הוספת משימות')} />
      )}
      <A
        primary={!editing}
        label={
          plan
            ? t('Update plan', 'עדכון התוכנית')
            : t('Commit plan', 'שמירת התוכנית')
        }
        onPress={async () => {
          const fields = {
            intention,
            energy,
            localDate: day,
            timezone: zone.timeZone,
            topTaskIds: top.filter((id) =>
              db.tasks.some((task) => task._id === id)
            ),
            status: 'committed' as const,
            committedAt: Date.now(),
          };
          if (plan) await api.update('day_plans', plan._id, fields);
          else await api.create('day_plans', fields);
        }}
      />
      <Agenda day={day} events={db.calendar_events} blocks={[]} />
      {editing ? (
        <BlockForm
          day={day}
          db={db}
          old={editing === 'new' ? undefined : editing}
          close={() => edit(undefined)}
        />
      ) : (
        <A
          label={t('Schedule a block', 'תזמון מקטע')}
          onPress={() => edit('new')}
        />
      )}
      {db.time_blocks
        .filter((b) => b.localDate === day)
        .sort((a, b) => a.startMinute - b.startMinute)
        .map((b) => (
          <Card key={b._id}>
            <T tone="heading">{b.title}</T>
            <T tone="meta">
              {hhmm(b.startMinute)} – {zone.time(b.endsAtMs)}
            </T>
            <Pick
              values={['planned', 'done', 'skipped'] as const}
              value={b.status}
              labels={[
                t('Planned', 'מתוכנן'),
                t('Done', 'הושלם'),
                t('Skip', 'דילוג'),
              ]}
              set={(status) =>
                api.block({
                  action: 'status',
                  id: b._id,
                  status,
                  version: b.updatedAt,
                })
              }
            />
            <Row>
              <A label={t('Edit', 'עריכה')} onPress={() => edit(b)} />
              <Confirm
                label={t('Remove', 'הסרה')}
                action={() =>
                  api.block({
                    action: 'remove',
                    id: b._id,
                    version: b.updatedAt,
                  })
                }
              />
            </Row>
          </Card>
        ))}
    </>
  );
}
export function Plan() {
  const { day, t } = useFlow();
  const requested = useId('day');
  const date = validDay(requested) ? requested : day;
  return (
    <Page title={t('Plan my day', 'תכנון היום')}>
      <Read
        keys={[
          'tasks',
          'calendar_events',
          'habits',
          'time_blocks',
          'day_plans',
        ]}
      >
        {(db) => <DayPlan key={date} day={date} db={db} />}
      </Read>
    </Page>
  );
}
