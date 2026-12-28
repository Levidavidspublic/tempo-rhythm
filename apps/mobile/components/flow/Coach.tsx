import { MicOff } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { candidates, crisis, validPhrase } from '@/lib/flow/actions';
import { shift } from '@/lib/flow/dates';
import {
  type Fields,
  type Row as RecordRow,
  type Rows,
  requireValid,
  type Source,
  uuid,
} from '@/lib/flow/types';
import { newBlockId } from '@/lib/v3/daily-page';
import { useFlow } from './App';
import {
  A,
  Card,
  Confirm,
  Empty,
  Field,
  Go,
  go,
  Page,
  Pick,
  Read,
  Row,
  T,
} from './UI';
import { Progress } from './Zen';

function Ground() {
  const { t } = useFlow();
  const [left, set] = useState(10);
  useEffect(() => {
    const start = Date.now();
    const timer = setInterval(
      () => set(Math.max(0, 10 - Math.floor((Date.now() - start) / 1000))),
      500
    );
    return () => clearInterval(timer);
  }, []);
  return (
    <Card wash>
      <T tone="heading">
        {t(
          'Feet on the floor. Let your shoulders soften.',
          'רגליים על הרצפה. אפשר להרפות את הכתפיים.'
        )}
      </T>
      <T>
        {t(
          'For ten seconds, name one color you see.',
          'במשך עשר שניות, ציינו צבע אחד שרואים.'
        )}
      </T>
      <T tone="display">{left}</T>
    </Card>
  );
}
export function Coach() {
  const { t, api, zone, day } = useFlow();
  const [text, set] = useState('');
  const [panic, ground] = useState(false);
  const [review, propose] = useState<'task' | 'note' | 'template'>();
  const [id, renew] = useState(uuid);
  const stop = crisis(text);
  return (
    <Page tab title={t('Coach', 'מאמן')}>
      {stop ? (
        <Card wash>
          <T tone="heading">
            {t('You are not alone. Help is available.', 'אתם לא לבד. יש עזרה.')}
          </T>
          <T>
            {t(
              'If you might act on these thoughts or are in immediate danger, call your local emergency number now.',
              'אם יש סכנה מיידית או חשש שתפעלו לפי המחשבות האלה, פנו עכשיו למוקד החירום המקומי.'
            )}
          </T>
          <T>
            {t(
              'Contact a local crisis line or someone you trust. In Israel, ERAN is available at 1201. In the US or Canada, call or text 988.',
              'פנו לקו סיוע או לאדם קרוב. בישראל אפשר להתקשר לער״ן 1201. בארה״ב ובקנדה אפשר להתקשר או לשלוח הודעה ל־988.'
            )}
          </T>
          <A
            label={t('Clear and close', 'ניקוי וסגירה')}
            onPress={() => {
              set('');
              propose(undefined);
              ground(false);
            }}
          />
        </Card>
      ) : (
        <>
          <T tone="muted">
            {t(
              'Live replies need provider setup. These tools work locally.',
              'תשובות בזמן אמת דורשות חיבור לספק. הכלים האלה פועלים מקומית.'
            )}
          </T>
          <A
            primary={!review}
            label={
              panic
                ? t('Finish grounding', 'סיום תרגול')
                : t('Panic · ground me', 'לחץ · רגע להירגע')
            }
            onPress={() => ground(!panic)}
          />
          {panic ? <Ground /> : null}
          <Field
            label={t('What would help?', 'מה יכול לעזור?')}
            lines
            value={text}
            set={(v) => {
              set(v);
              propose(undefined);
              renew(uuid());
            }}
          />
          <Read keys={['coach_settings']}>
            {({ coach_settings: [settings] }) => {
              const dial = settings?.dial ?? 5;
              async function change(next: number) {
                if (crisis(text)) return;
                if (settings)
                  await api.update('coach_settings', settings._id, {
                    dial: next,
                  });
                else await api.create('coach_settings', { dial: next });
              }
              return (
                <Card>
                  <T tone="heading">
                    {t('Coach dial', 'עוצמת הליווי')} · {dial}/10
                  </T>
                  <Progress value={dial * 10} />
                  <Row>
                    <A
                      label={t('Softer', 'עדין יותר')}
                      disabled={!dial}
                      onPress={() => change(dial - 1)}
                    />
                    <A
                      label={t('Stronger', 'חזק יותר')}
                      disabled={dial === 10}
                      onPress={() => change(dial + 1)}
                    />
                  </Row>
                  {/bad day|rough day|hard day|יום (רע|קשה|גרוע)/i.test(
                    text
                  ) ? (
                    <A
                      label={
                        t('Take it down to ', 'הורדת עוצמה ל־') +
                        Math.max(0, dial - 2)
                      }
                      onPress={() => change(Math.max(0, dial - 2))}
                    />
                  ) : null}
                </Card>
              );
            }}
          </Read>
          {text.trim() ? (
            <>
              <T>{t('Review before saving', 'בדיקה לפני שמירה')}</T>
              <Pick
                values={['task', 'note', 'template'] as const}
                value={review}
                labels={[
                  t('Task', 'משימה'),
                  t('Note', 'דף'),
                  t('Template', 'תבנית'),
                ]}
                set={propose}
              />
              {review ? (
                <Card>
                  <T>{text}</T>
                  <A
                    primary
                    label={t('Confirm and save', 'אישור ושמירה')}
                    onPress={async () => {
                      if (crisis(text)) return;
                      const body = text.trim();
                      const title = body.split('\n')[0].slice(0, 120);
                      if (review === 'task') {
                        requireValid(body.length <= 500);
                        await api.plan([
                          { title: body, id, dueAt: zone.at(day) },
                        ]);
                      } else if (review === 'note')
                        await api.create(
                          'notes',
                          { title, body, pageType: 'plain' },
                          id
                        );
                      else
                        await api.create(
                          'templates',
                          { name: title, body, periodType: 'none' },
                          id
                        );
                      set('');
                      renew(uuid());
                      propose(undefined);
                    }}
                  />
                </Card>
              ) : null}
            </>
          ) : null}
          <Row>
            <Go href="/voice-call" label={t('Voice', 'קול')} />
            <Go href="/history" label={t('History', 'היסטוריה')} />
            <Go href="/settings/memory" label={t('Memory', 'זיכרון')} />
          </Row>
        </>
      )}
    </Page>
  );
}
export function History() {
  const { t } = useFlow();
  const [id, set] = useState('');
  return (
    <Page title={t('Coach history', 'היסטוריית שיחות')}>
      <Read keys={['conversations', 'messages']}>
        {(db) => {
          const messages = db.messages
            .filter((m) => m.conversationId === id)
            .sort((a, b) => a.createdAt - b.createdAt);
          return (
            <>
              {db.conversations.length ? (
                db.conversations.map((r) => (
                  <A
                    key={r._id}
                    label={r.title ?? t('Conversation', 'שיחה')}
                    selected={id === r._id}
                    onPress={() => set(r._id)}
                  />
                ))
              ) : (
                <Empty />
              )}
              {id && !messages.length ? (
                <Empty />
              ) : (
                messages.map((m) => (
                  <Card key={m._id} bubble={m.role === 'user'}>
                    <T tone="accent">
                      {m.role === 'user'
                        ? t('You', 'אני')
                        : m.role === 'assistant'
                          ? t('Coach', 'מאמן')
                          : t('System', 'מערכת')}
                    </T>
                    <T>{m.content ?? '—'}</T>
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
export function Voice() {
  const { t, c } = useFlow();
  return (
    <Page title={t('Voice', 'קול')}>
      <Card wash>
        <Row>
          <MicOff size={24} color={c.accent} />
          <T tone="eyebrow">{t('Microphone off', 'המיקרופון כבוי')}</T>
        </Row>
        <T>
          {t(
            'Voice needs provider and privacy setup. The microphone is off.',
            'שיחה קולית דורשת הגדרות ספק ופרטיות. המיקרופון כבוי.'
          )}
        </T>
        <Go primary href="/coach" label={t('Use text', 'מעבר לטקסט')} />
        <Go href="/session-player" label={t('Focus', 'מיקוד')} />
      </Card>
    </Page>
  );
}
function memory(
  content: string,
  source: Source | null = null
): Fields['memories'] {
  requireValid(content.trim() && content.length <= 2000);
  return {
    content: content.trim(),
    source,
    importedAt: source ? Date.now() : null,
    sector: 'general',
    salience: 1,
    decayRate: 0,
    lastAccessed: Date.now(),
    accessCount: 0,
  };
}
function MemoryRow({ item }: { item: RecordRow<'memories'> }) {
  const { api, t } = useFlow();
  const [text, set] = useState(item.content);
  return (
    <Card>
      <Field
        label={t('Memory', 'זיכרון')}
        value={text}
        set={set}
        maxLength={2000}
        lines
      />
      <Row>
        <A
          label={t('Save', 'שמירה')}
          disabled={!text.trim()}
          onPress={() =>
            api.update('memories', item._id, { content: text.trim() })
          }
        />
        <Confirm
          label={t('Forget', 'שכחה')}
          action={() => api.archive('memories', item._id)}
        />
      </Row>
    </Card>
  );
}
export function Memory({ importing = false }: { importing?: boolean }) {
  const { t, api } = useFlow();
  const [text, set] = useState('');
  const [query, search] = useState('');
  const [source, pick] = useState<Source>('other');
  const [rows, review] = useState<ReturnType<typeof candidates>>([]);
  const [result, report] = useState('');
  const [show, toggle] = useState(false);
  async function batch<T>(list: T[], op: (r: T) => Promise<unknown>) {
    let count = 0;
    try {
      for (const r of list) {
        await op(r);
        count++;
      }
    } finally {
      report(t('Completed ', 'הושלמו ') + count + ' / ' + list.length);
    }
  }
  return (
    <Page
      title={
        importing ? t('Import memory', 'ייבוא זיכרונות') : t('Memory', 'זיכרון')
      }
    >
      {result ? <T tone="accent">{result}</T> : null}
      <Read keys={['memories']}>
        {({ memories }) => {
          const found = memories.filter((m) =>
            m.content.toLowerCase().includes(query.toLowerCase())
          );
          if (!importing)
            return (
              <>
                <Go
                  href="/settings/memory/import"
                  label={t('Import', 'ייבוא')}
                />
                <Field
                  label={t('New memory', 'זיכרון חדש')}
                  value={text}
                  set={set}
                  maxLength={2000}
                />
                <A
                  primary
                  disabled={!text.trim()}
                  label={t('Remember', 'שמירת זיכרון')}
                  onPress={async () => {
                    await api.create('memories', memory(text));
                    set('');
                  }}
                />
                <Field
                  label={t('Search', 'חיפוש')}
                  value={query}
                  set={search}
                />
                {!found.length ? (
                  <Empty />
                ) : (
                  found.map((m) => <MemoryRow key={m._id} item={m} />)
                )}
                {memories.length ? (
                  <>
                    <A
                      label={t('Export Markdown', 'ייצוא Markdown')}
                      onPress={() => toggle(!show)}
                    />
                    {show ? (
                      <Card>
                        <T tone="muted">
                          {t(
                            'Select and copy locally.',
                            'סמנו והעתיקו מקומית.'
                          )}
                        </T>
                        <T>
                          {memories.map((m) => '- ' + m.content).join('\n')}
                        </T>
                      </Card>
                    ) : null}
                    <Confirm
                      label={t('Forget all', 'שכחת הכול')}
                      action={() =>
                        batch(memories, (m) => api.archive('memories', m._id))
                      }
                    />
                  </>
                ) : null}
              </>
            );
          return rows.length ? (
            <>
              <T>
                {t('Source', 'מקור')} · {source}
              </T>
              {rows.map((r) => (
                <A
                  key={r.id}
                  disabled={r.duplicate || r.content.length > 2000}
                  label={
                    (r.duplicate ? t('Duplicate · ', 'כפילות · ') : '') +
                    r.content
                  }
                  selected={r.selected}
                  onPress={() =>
                    review(
                      rows.map((x) =>
                        x === r ? { ...x, selected: !x.selected } : x
                      )
                    )
                  }
                />
              ))}
              <A
                primary
                label={t('Keep selected', 'שמירת הנבחרים')}
                onPress={async () => {
                  const selected = rows.filter(
                    (r) => r.selected && !r.duplicate
                  );
                  review(selected);
                  await batch(selected, async (r) => {
                    await api.create(
                      'memories',
                      memory(r.content, r.source),
                      r.id
                    );
                    review((old) => old.filter((x) => x.id !== r.id));
                  });
                }}
              />
              <A label={t('Discard', 'ביטול')} onPress={() => review([])} />
            </>
          ) : (
            <>
              <Pick
                values={['chatgpt', 'claude', 'grok', 'other'] as const}
                labels={['ChatGPT', 'Claude', 'Grok', t('Other', 'אחר')]}
                value={source}
                set={pick}
              />
              <Field
                label={t('One memory per line', 'זיכרון בכל שורה')}
                lines
                value={text}
                set={set}
              />
              <A
                primary
                label={t('Review', 'בדיקה')}
                disabled={!text.trim()}
                onPress={() => {
                  review(candidates(text, source, memories));
                  set('');
                }}
              />
            </>
          );
        }}
      </Read>
    </Page>
  );
}
type Nag = RecordRow<'nags'>;
export function Nudge({ nags }: { nags: Rows['nags'] }) {
  const { answers, answer, day, zone, t, now } = useFlow();
  return nags
    .filter((n) => n.enabled && !(answers[n._id] > now))
    .map((n) => {
      const phrase = n.phrases?.find((p) => p.status === 'accepted');
      if (!phrase) return null;
      const snooze = (until: number) => answer({ ...answers, [n._id]: until });
      return (
        <Card key={n._id}>
          <T>{phrase.text}</T>
          <Row>
            <A
              label={t('Do now', 'עכשיו')}
              onPress={() => {
                snooze(zone.at(shift(day, 1)));
                go('/session-player');
              }}
            />
            <A
              label={t('Snooze 10 min', 'עוד 10 דקות')}
              onPress={() => snooze(Date.now() + 600000)}
            />
            <A
              label={t('Not today', 'לא היום')}
              onPress={() => snooze(zone.at(shift(day, 1)))}
            />
          </Row>
        </Card>
      );
    });
}
function Reminder({ item }: { item?: Nag }) {
  const { api, t } = useFlow();
  const [label, set] = useState(item?.label ?? '');
  const [text, write] = useState('');
  const [accepted, allow] = useState(false);
  const valid = validPhrase(text);
  return (
    <Card>
      <Field
        label={t('Reminder name', 'שם התזכורת')}
        value={label}
        set={set}
        maxLength={60}
      />
      {item?.phrases?.map((p) => (
        <T key={p.id}>{p.text}</T>
      ))}
      <Field
        label={t('Your wording, without emoji', 'ניסוח אישי ללא אימוג׳י')}
        value={text}
        set={(v) => {
          write(v);
          allow(false);
        }}
      />
      <A
        label={t('Accept this phrase', 'אישור הניסוח')}
        selected={accepted}
        disabled={!valid}
        onPress={() => allow(!accepted)}
      />
      <A
        primary={!item}
        label={t('Save', 'שמירה')}
        disabled={
          !label.trim() || (!item && !accepted) || (!!text && !accepted)
        }
        onPress={async () => {
          const phrases = accepted
            ? [
                {
                  id: newBlockId().replace('blk_', 'phr_'),
                  text: text.trim(),
                  source: 'user' as const,
                  status: 'accepted' as const,
                },
              ]
            : item?.phrases;
          if (item) await api.update('nags', item._id, { label, phrases });
          else {
            await api.create('nags', { label, phrases, enabled: false });
            set('');
          }
          write('');
          allow(false);
        }}
      />
      {item ? (
        <Row>
          <A
            label={item.enabled ? t('Pause', 'השהיה') : t('Enable', 'הפעלה')}
            disabled={!item.phrases?.some((p) => p.status === 'accepted')}
            onPress={() =>
              api.update('nags', item._id, { enabled: !item.enabled })
            }
          />
          <A
            danger
            label={t('Remove', 'הסרה')}
            onPress={() => api.archive('nags', item._id)}
          />
        </Row>
      ) : null}
    </Card>
  );
}
export function Nags() {
  const { t } = useFlow();
  return (
    <Page title={t('Reminders', 'תזכורות')}>
      <Reminder />
      <Read keys={['nags']}>
        {({ nags }) => (
          <>
            <Nudge nags={nags} />
            {nags.length ? (
              nags.map((n) => <Reminder key={n._id} item={n} />)
            ) : (
              <Empty />
            )}
          </>
        )}
      </Read>
    </Page>
  );
}
