import { useState } from 'react';
import { catalog, categories, listings } from '@/lib/flow/catalog';
import { visible } from '@/lib/flow/content';
import { isoWeek, month, shift, weekStart } from '@/lib/flow/dates';
import { useFlow } from './App';
import {
  A,
  Card,
  Empty,
  Field,
  Go,
  LinkRow,
  Missing,
  Page,
  Pick,
  Read,
  Row,
  T,
  useId,
} from './UI';
export const destinations = [
  ['/today', 'Today', 'היום'],
  ['/tasks', 'Tasks', 'משימות'],
  ['/coach', 'Coach', 'מאמן'],
  ['/notes', 'Notes', 'דפים'],
  ['/settings', 'Settings', 'הגדרות'],
  ['/search', 'Search pages and tasks', 'חיפוש בדפים ובמשימות'],
  ['/calendar', 'Calendar', 'לוח שנה'],
  ['/plan', 'Plan my day', 'תכנון היום'],
  ['/capture', 'Brain dump', 'כל מה שבראש'],
  ['/projects', 'Projects', 'פרויקטים'],
  ['/daily-note', 'Daily note', 'דף יומי'],
  ['/week', 'Weekly page', 'דף שבועי'],
  ['/journal', 'Journal', 'יומן'],
  ['/habits', 'Habits', 'הרגלים'],
  ['/routines', 'Routines', 'שגרות'],
  ['/goals', 'Goals', 'מטרות'],
  ['/tracking', 'Tracking', 'מעקב'],
  ['/session-player', 'Focus', 'מיקוד'],
  ['/movement', 'Movement', 'תנועה'],
  ['/breathwork', 'Breathwork', 'נשימה'],
  ['/templates', 'Templates', 'תבניות'],
  ['/study', 'Study', 'למידה'],
  ['/insights', 'Insights', 'תובנות'],
  ['/activity', 'Activity', 'פעילות'],
  ['/history', 'Coach history', 'היסטוריית שיחות'],
  ['/voice-call', 'Voice', 'קול'],
  ['/notifications', 'Notifications', 'התראות'],
  ['/modules', 'Modules', 'מודולים'],
  ['/marketplace', 'Marketplace', 'קטלוג תוספים'],
  ['/settings/memory', 'Memory', 'זיכרון'],
  ['/settings/nags', 'Reminders', 'תזכורות'],
  ['/settings/preferences', 'Preferences', 'העדפות'],
  ['/settings/profile', 'Profile', 'פרופיל'],
  ['/accessibility', 'Accessibility', 'נגישות'],
  ['/settings/privacy', 'Privacy', 'פרטיות'],
  ['/settings/integrations', 'Integrations', 'חיבורים'],
  ['/ask-founder', 'Ask the founder', 'שאלה למייסד'],
  ['/paywall', 'Plan and billing', 'מסלול וחיוב'],
  ['/empty-states', 'Getting started', 'תחילת העבודה'],
  ['/admin/approvals', 'Approvals', 'אישורי גישה'],
  ['/tasks/priority', 'Priority', 'עדיפות'],
  ['/tasks/energy', 'Energy', 'אנרגיה'],
  ['/tasks/checklists', 'Checklists', 'רשימות'],
  ['/goals/progress', 'Goal progress', 'התקדמות'],
  ['/notes/new', 'New page', 'דף חדש'],
  ['/templates/builder', 'Template builder', 'בניית תבנית'],
  ['/templates/sketch', 'Sketch', 'טיוטה'],
  ['/settings/memory/import', 'Import memory', 'ייבוא זיכרונות'],
] as const;
export function Explore() {
  const { t, account, day, local } = useFlow();
  const [query, set] = useState('');
  const matches = destinations.filter(
    ([path, en, he]) =>
      (!path.startsWith('/admin') || (!local && account?.access?.isAdmin)) &&
      (en + ' ' + he).toLowerCase().includes(query.trim().toLowerCase())
  );
  return (
    <Page title={t('Explore', 'גילוי')}>
      <Field label={t('Find a screen', 'חיפוש מסך')} value={query} set={set} />
      <Card>
        {matches.length ? (
          matches.map(([path, en, he]) => (
            <LinkRow
              title={t(en, he)}
              key={path}
              href={path === '/week' ? '/week/' + isoWeek(day) : path}
            />
          ))
        ) : (
          <Empty />
        )}
      </Card>
    </Page>
  );
}
export function Search() {
  const { t } = useFlow();
  const [query, set] = useState('');
  return (
    <Page title={t('Search', 'חיפוש')}>
      <Field
        label={t('Tasks and pages', 'משימות ודפים')}
        value={query}
        set={set}
      />
      <Read keys={['notes', 'tasks']}>
        {(db) => {
          const q = query.trim().toLowerCase();
          const results = [
            ...db.notes.map((r) => ({
              title: r.title,
              text: visible(r.body),
              href: '/page/' + r._id,
            })),
            ...db.tasks.map((r) => ({
              title: r.title,
              text: r.description ?? '',
              href: '/tasks?task=' + r._id,
            })),
          ].filter((r) => (r.title + ' ' + r.text).toLowerCase().includes(q));
          return results.length ? (
            results.map((r) => (
              <LinkRow
                key={r.href}
                title={r.title}
                detail={r.text.slice(0, 120)}
                href={r.href}
              />
            ))
          ) : (
            <Empty />
          );
        }}
      </Read>
    </Page>
  );
}
export function EmptyStates() {
  const { t } = useFlow();
  return (
    <Page title={t('Getting started', 'תחילת העבודה')}>
      <LinkRow
        title={t(
          'No tasks yet? Capture a few thoughts.',
          'אין עדיין משימות? אפשר לאסוף מחשבות.'
        )}
        href="/capture"
      />
      <LinkRow
        title={t(
          'An empty notebook starts with a page.',
          'מחברת ריקה מתחילה בדף אחד.'
        )}
        href="/notes/new"
      />
      <LinkRow
        title={t(
          'Start a focus session to see your history.',
          'התחילו מיקוד כדי לבנות היסטוריה.'
        )}
        href="/session-player"
      />
    </Page>
  );
}
export function Market({ detail = false }: { detail?: boolean }) {
  const { lang, t } = useFlow();
  const index = lang === 'he' ? 1 : 0;
  const slug = useId('slug');
  const [filter, choose] = useState(0);
  const [sort, order] = useState<'recent' | 'popular'>('popular');
  const plugin = catalog.find((x) => x.slug === slug);
  const list = listings(filter, sort);
  return (
    <Page title={t('Marketplace', 'קטלוג תוספים')}>
      <T tone="muted">
        {t(
          'Examples only. Installation and permissions are off.',
          'דוגמאות בלבד. התקנה והרשאות כבויות.'
        )}
      </T>
      {detail ? (
        plugin ? (
          <Card>
            <T tone="heading">{plugin.name[index]}</T>
            <T>{plugin.description[index]}</T>
            <T tone="accent">{t('Requested permissions', 'הרשאות מבוקשות')}</T>
            {plugin.permissions.length ? (
              plugin.permissions.map((p) => <T key={p[0]}>{p[index]}</T>)
            ) : (
              <T>{t('None', 'אין')}</T>
            )}
          </Card>
        ) : (
          <Missing />
        )
      ) : (
        <>
          <Row>
            {categories.map((c, i) => (
              <A
                key={c[0]}
                label={c[index]}
                selected={filter === i}
                onPress={() => choose(i)}
              />
            ))}
          </Row>
          <Pick
            values={['popular', 'recent'] as const}
            labels={[t('Popular', 'פופולרי'), t('Recent', 'חדש')]}
            value={sort}
            set={order}
          />
          {list.length ? (
            list.map((p) => (
              <LinkRow
                key={p.slug}
                title={p.name[index]}
                detail={p.description[index]}
                href={'/marketplace/' + p.slug}
              />
            ))
          ) : (
            <Empty />
          )}
        </>
      )}
    </Page>
  );
}
export function Report({ activity = false }: { activity?: boolean }) {
  const { t, day, zone, pref } = useFlow();
  const [period, set] = useState<'day' | 'week' | 'month'>('week');
  const start =
    period === 'day'
      ? day
      : period === 'week'
        ? weekStart(day, pref?.weekStartsOn)
        : month(day);
  const end =
    period === 'month'
      ? month(start, 1)
      : shift(start, period === 'day' ? 1 : 7);
  return (
    <Page title={activity ? t('Activity', 'פעילות') : t('Insights', 'תובנות')}>
      {!activity ? (
        <Pick
          values={['day', 'week', 'month'] as const}
          labels={[t('Day', 'יום'), t('Week', 'שבוע'), t('Month', 'חודש')]}
          value={period}
          set={set}
        />
      ) : null}
      <Read
        keys={[
          'tasks',
          'habits',
          'habit_check_ins',
          'notes',
          'focus_blocks',
          'goals',
        ]}
      >
        {(db) => {
          if (activity) {
            const events = [
              ...db.tasks.map((r) => ({ ...r, href: '/tasks?task=' + r._id })),
              ...db.notes.map((r) => ({ ...r, href: '/page/' + r._id })),
              ...db.habits.map((r) => ({
                ...r,
                title: r.name,
                href: '/habits/' + r._id,
              })),
              ...db.habit_check_ins.map((r) => ({
                ...r,
                title:
                  db.habits.find((h) => h._id === r.habitId)?.name ??
                  t('Check-in', 'סימון'),
                href: '/habits/' + r.habitId,
              })),
              ...db.goals.map((r) => ({ ...r, href: '/goals/' + r._id })),
              ...db.focus_blocks.map((r) => ({
                ...r,
                title: r.label ?? t('Focus', 'מיקוד'),
                href: '/tracking?block=' + r._id,
              })),
            ].sort((a, b) => b.updatedAt - a.updatedAt);
            return events.length ? (
              events.map((e) => (
                <LinkRow
                  key={e.href + e._id}
                  href={e.href}
                  title={e.title}
                  detail={
                    zone.day(e.updatedAt) + ' · ' + zone.time(e.updatedAt)
                  }
                />
              ))
            ) : (
              <Empty />
            );
          }
          const inside = (date: string) => date >= start && date < end;
          const updated = (r: { updatedAt: number }) =>
            inside(zone.day(r.updatedAt));
          const tasks = db.tasks.filter(updated);
          const goals = db.goals.filter(updated);
          const stats = [
            [
              t('Tasks completed', 'משימות שהושלמו'),
              tasks.filter((x) => x.status === 'done').length,
              tasks.length,
            ],
            [
              t('Check-ins', 'סימוני הרגל'),
              db.habit_check_ins.filter((r) => inside(r.localDate)).length,
            ],
            [
              t('Habits changed', 'הרגלים שהשתנו'),
              db.habits.filter(updated).length,
            ],
            [t('Pages edited', 'דפים שנערכו'), db.notes.filter(updated).length],
            [
              t('Focus minutes', 'דקות מיקוד'),
              Math.round(
                db.focus_blocks
                  .filter((r) => inside(zone.day(r.startedAtMs)))
                  .reduce((n, r) => n + r.durationMs, 0) / 60000
              ),
            ],
            [
              t('Goals completed', 'מטרות שהושלמו'),
              goals.filter((x) => x.status === 'completed').length,
              goals.length,
            ],
          ] as const;
          return stats.some(([, n, total]) => n || total) ? (
            <>
              <T>
                {start} – {shift(end, -1)}
              </T>
              {stats.map(([label, n, total]) => (
                <Card key={label}>
                  <T>{label}</T>
                  <T tone="heading">
                    {total
                      ? n +
                        ' / ' +
                        total +
                        ' · ' +
                        Math.round((n / total) * 100) +
                        '%'
                      : n}
                  </T>
                </Card>
              ))}
            </>
          ) : (
            <>
              <Empty />
              <Go href="/capture" label={t('Capture', 'איסוף')} />
            </>
          );
        }}
      </Read>
    </Page>
  );
}
