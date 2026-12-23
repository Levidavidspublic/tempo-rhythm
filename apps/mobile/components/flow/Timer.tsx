import { useIsFocused } from '@react-navigation/native';
import { useEffect, useState } from 'react';
import type { BreathworkPattern } from '@/lib/breathwork-timer';
import { elapsed, open } from '@/lib/flow/actions';
import { requireValid } from '@/lib/flow/types';
import type { Routine } from '@/lib/session-player';
import { useFlow } from './App';
import {
  A,
  back,
  Card,
  Empty,
  Field,
  Go,
  go,
  Page,
  Read,
  Row,
  T,
  useId,
} from './UI';

export function Tracking() {
  const { api, t, zone } = useFlow();
  const [minutes, set] = useState('');
  const [label, name] = useState('');
  const id = useId('block');
  return (
    <Page title={t('Focus history', 'היסטוריית מיקוד')}>
      <Go
        href="/session-player"
        primary
        label={t('Start focus', 'התחלת מיקוד')}
      />
      <Card>
        <Field
          label={t('Minutes', 'דקות')}
          keyboardType="number-pad"
          value={minutes}
          set={set}
          ltr
        />
        <Field
          label={t('Label', 'שם')}
          value={label}
          set={name}
          maxLength={120}
        />
        <A
          label={t('Log minutes', 'תיעוד דקות')}
          onPress={async () => {
            const durationMs = Number(minutes) * 60000;
            requireValid(
              Number.isInteger(durationMs) &&
                durationMs > 0 &&
                durationMs <= 28800000
            );
            await api.create('focus_blocks', {
              startedAtMs: Date.now() - durationMs,
              durationMs,
              label: label.trim() || null,
              taskId: null,
            });
            set('');
            name('');
          }}
        />
      </Card>
      <Read keys={['focus_blocks']}>
        {({ focus_blocks: blocks }) => (
          <>
            <T tone="heading">
              {Math.round(blocks.reduce((n, r) => n + r.durationMs, 0) / 60000)}{' '}
              {t('minutes', 'דקות')}
            </T>
            {!blocks.length ? (
              <Empty />
            ) : (
              [...blocks]
                .sort(
                  (a, b) =>
                    Number(b._id === id) - Number(a._id === id) ||
                    b.startedAtMs - a.startedAtMs
                )
                .map((b) => (
                  <Card key={b._id}>
                    <T>{b.label ?? t('Focus', 'מיקוד')}</T>
                    <T tone="meta">
                      {zone.day(b.startedAtMs)} · {zone.time(b.startedAtMs)} ·{' '}
                      {format(b.durationMs)}
                    </T>
                  </Card>
                ))
            )}
          </>
        )}
      </Read>
    </Page>
  );
}
function format(n: number) {
  return [Math.floor(n / 60000), Math.floor(n / 1000) % 60]
    .map((v) => String(v).padStart(2, '0'))
    .join(':');
}
function useTimer() {
  const [timer, set] = useState<{
    startedAt: number;
    pausedAt: number | null;
    pausedMs: number;
  }>();
  const [now, tick] = useState(Date.now);
  const focused = useIsFocused();
  const running = !!timer && timer.pausedAt === null;
  useEffect(() => {
    if (!running || !focused) return;
    const id = setInterval(() => tick(Date.now()), 250);
    return () => clearInterval(id);
  }, [running, focused]);
  function start() {
    const stamp = Date.now();
    tick(stamp);
    set({ startedAt: stamp, pausedAt: null, pausedMs: 0 });
  }
  function toggle() {
    if (!timer) return start();
    const stamp = Date.now();
    tick(stamp);
    set(
      timer.pausedAt == null
        ? { ...timer, pausedAt: stamp }
        : {
            ...timer,
            pausedMs: timer.pausedMs + stamp - timer.pausedAt,
            pausedAt: null,
          }
    );
  }
  return {
    timer,
    running,
    ms: timer ? elapsed(timer, now) : 0,
    toggle,
    start,
    stop: () => set(undefined),
  };
}
export function Focus() {
  const { t, api } = useFlow();
  const task = useId('task');
  const [taskId, link] = useState(task);
  const [label, name] = useState('');
  const [stopped, finish] = useState(false);
  const { timer, running, ms, toggle, stop } = useTimer();
  return (
    <Page title={t('Focus', 'מיקוד')}>
      <Read keys={['tasks', 'focus_blocks']}>
        {({ tasks }) => (
          <>
            {!timer ? (
              <>
                <Field
                  label={t('Label (optional)', 'שם (רשות)')}
                  value={label}
                  set={name}
                  maxLength={120}
                />
                <Row>
                  {tasks.filter(open).map((r) => (
                    <A
                      key={r._id}
                      label={r.title}
                      selected={r._id === taskId}
                      onPress={() => link(taskId === r._id ? '' : r._id)}
                    />
                  ))}
                </Row>
              </>
            ) : null}
            <Card wash>
              <T tone="display">{format(ms)}</T>
              {!stopped ? (
                <>
                  <A
                    primary
                    label={
                      !timer
                        ? t('Start', 'התחלה')
                        : running
                          ? t('Pause', 'השהיה')
                          : t('Resume', 'המשך')
                    }
                    onPress={toggle}
                  />
                  {timer ? (
                    <A
                      label={t('Stop', 'עצירה')}
                      onPress={() => {
                        if (running) toggle();
                        finish(true);
                      }}
                    />
                  ) : null}
                </>
              ) : (
                <>
                  <A
                    primary
                    label={t('Save elapsed time', 'שמירת הזמן שנמדד')}
                    onPress={async () => {
                      requireValid(timer && ms > 0 && ms <= 28800000);
                      await api.create('focus_blocks', {
                        startedAtMs: timer.startedAt,
                        durationMs: ms,
                        taskId:
                          tasks.find((x) => x._id === taskId)?._id ?? null,
                        label: label.trim() || null,
                      });
                      finish(false);
                      stop();
                      go('/tracking');
                    }}
                  />
                  <A
                    label={t('Discard', 'ויתור')}
                    onPress={() => {
                      finish(false);
                      stop();
                    }}
                  />
                </>
              )}
            </Card>
          </>
        )}
      </Read>
    </Page>
  );
}
const heSteps: Record<string, string> = {
  stand: 'שתי רגליים על הקרקע. להרפות את הכתפיים.',
  roll: 'לגלגל כתפיים לאט קדימה ואחורה.',
  reach: 'להרים יד, להחליף צד ולנשוף.',
  choose: 'לחשוב על צעד קטן הבא.',
  neck: 'להניע את הראש בחצי עיגול בעדינות.',
  wrists: 'לסובב את מפרקי הידיים ולשחרר.',
  hips: 'להעביר משקל מצד לצד בישיבה.',
  eyes: 'להביט רחוק לכמה רגעים.',
  breath: 'לשאוף בטבעיות ולנשוף לאט.',
  fold: 'לכופף ברכיים ולהרפות את הראש.',
  twist: 'להסתובב בעדינות בלי מאמץ.',
  done: 'לציין דבר אחד שעשית היום.',
};
export function Exercise({ routine }: { routine: Routine }) {
  const { t } = useFlow();
  const [index, set] = useState(0);
  const { ms, toggle, start, stop, running, timer } = useTimer();
  const item = routine.steps[index];
  const left = (item?.durationMs ?? 0) - ms;
  const next = () => {
    stop();
    set(index + 1);
  };
  return (
    <Page title={t(routine.title, 'תנועה מודרכת')}>
      {item ? (
        <Card wash>
          <T tone="heading">{t(item.guidance, heSteps[item.id])}</T>
          <T>{format(Math.max(0, left))}</T>
          <A
            primary
            label={
              !timer
                ? t('Start', 'התחלה')
                : left <= 0
                  ? t('Repeat', 'שוב')
                  : running
                    ? t('Pause', 'השהיה')
                    : t('Resume', 'המשך')
            }
            onPress={timer && left <= 0 ? start : toggle}
          />
          <A label={t('Next step', 'השלב הבא')} onPress={next} />
        </Card>
      ) : (
        <T>{t('Exercise complete', 'התרגול הושלם')}</T>
      )}
      <A
        label={t('Exit', 'יציאה')}
        onPress={() => {
          stop();
          back();
        }}
      />
    </Page>
  );
}
export function BreathworkTimer({
  pattern,
  inline = false,
}: {
  pattern: BreathworkPattern;
  inline?: boolean;
}) {
  const { t } = useFlow();
  const { timer, ms, running, stop, toggle } = useTimer();
  let position = ms % pattern.phases.reduce((sum, p) => sum + p.durationMs, 0);
  const phase = pattern.phases.find((p) => {
    if (position < p.durationMs) return true;
    position -= p.durationMs;
    return false;
  })!;
  return (
    <Card wash>
      <T tone="heading">
        {phase.id === 'inhale' ? t('Inhale', 'שאיפה') : t('Exhale', 'נשיפה')}
      </T>
      <T tone="display">{Math.ceil((phase.durationMs - position) / 1000)}</T>
      <Row>
        <A
          primary={!inline}
          label={
            !timer
              ? t('Start', 'התחלה')
              : running
                ? t('Pause', 'השהיה')
                : t('Resume', 'המשך')
          }
          onPress={toggle}
        />
        <A label={t('Stop', 'עצירה')} onPress={stop} />
      </Row>
    </Card>
  );
}
