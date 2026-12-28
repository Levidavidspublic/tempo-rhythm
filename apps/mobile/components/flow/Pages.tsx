import { useState } from 'react';
import { View } from 'react-native';
import {
  addInline,
  expand,
  parseTempoBlocks,
  toggleInline,
  visible,
} from '@/lib/flow/content';
import { isoWeek, mondayOf, shift } from '@/lib/flow/dates';
import {
  errorCode,
  type Period,
  type Row as RecordRow,
  type Rows,
  requireValid,
} from '@/lib/flow/types';
import { space } from '@/lib/flow/zen';
import { parseMarkdownView } from '@/lib/v3/markdown';
import { useFlow } from './App';
import {
  A,
  back,
  Card,
  Confirm,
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
import { Tag } from './Zen';

type Note = RecordRow<'notes'>;
function Preview({
  body,
  toggle,
}: {
  body: string;
  toggle?: (id: string) => void;
}) {
  const { t } = useFlow();
  return parseTempoBlocks(body).map((s, i) => {
    if (s.kind === 'broken')
      return (
        <T key={i} tone="danger">
          {t(
            'A block needs repair. Its source is preserved.',
            'מקטע דורש תיקון. המקור נשמר.'
          )}
        </T>
      );
    if (s.kind === 'valid') {
      const b = s.block;
      if (b.type === 'page-meta') return null;
      if (b.type === 'template')
        return (
          <T key={b.id} tone="accent">
            {b.data.name}
          </T>
        );
      return (
        <A
          key={b.id}
          label={(b.data.status === 'done' ? '✓ ' : '○ ') + b.data.title}
          selected={b.data.status === 'done'}
          disabled={!toggle}
          onPress={() => toggle?.(b.id)}
        />
      );
    }
    return (
      <View key={i} style={{ gap: space[2] }}>
        {parseMarkdownView(s.source).map((b, j) => {
          if (b.kind === 'tempo' || b.kind === 'rule') return null;
          const prefix =
            b.kind === 'bullet'
              ? '• '
              : b.kind === 'check'
                ? b.checked
                  ? '✓ '
                  : '○ '
                : b.kind === 'quote'
                  ? '“ '
                  : '';
          return (
            <T key={j} tone={b.kind === 'heading' ? 'heading' : 'body'}>
              {prefix +
                (b.kind === 'code'
                  ? b.text
                  : b.inlines.map((x) => x.text).join(''))}
            </T>
          );
        })}
      </View>
    );
  });
}
// A phone-sized alternative to dragging. Leave the prose and damaged
// segments in place, including the newline convention of each slot.
function BlockMenu({
  body,
  set,
}: {
  body: string;
  set: (value: string) => void;
}) {
  const { t } = useFlow();
  const parts = parseTempoBlocks(body);
  const blocks = parts.flatMap((s, i) =>
    s.kind === 'valid' && s.block.type === 'task'
      ? [{ i, id: s.block.id, title: s.block.data.title }]
      : []
  );
  function change(index: number, delta: number) {
    const current = blocks[index],
      other = blocks[index + delta];
    const swap = (slot: string, value: string) =>
      value.replace(/(\r?\n)$/, '') + (slot.match(/\r?\n$/)?.[0] ?? '');
    set(
      parts
        .map((s, i) => {
          if (i === current.i)
            return delta ? swap(s.source, parts[other.i].source) : '';
          if (i === other.i) return swap(s.source, parts[current.i].source);
          return s.source;
        })
        .join('')
    );
  }
  return blocks.map((block, index) => (
    <Card key={block.id}>
      <T tone="label">{block.title}</T>
      <Row>
        <A
          label={t('Move up', 'העברה למעלה')}
          disabled={!index}
          onPress={() => change(index, -1)}
        />
        <A
          label={t('Move down', 'העברה למטה')}
          disabled={index === blocks.length - 1}
          onPress={() => change(index, 1)}
        />
        <Confirm
          label={t('Remove block', 'הסרת מקטע')}
          action={async () => change(index, 0)}
        />
      </Row>
    </Card>
  ));
}
function Composer({
  body,
  set,
  menu = false,
}: {
  menu?: boolean;
  body: string;
  set: (body: string) => void;
}) {
  const { t } = useFlow();
  const [line, write] = useState('');
  const parts = parseTempoBlocks(body);
  const prose = parts.filter((s) => s.kind === 'markdown');
  return (
    <>
      {prose.map((s, i) => (
        <Field
          key={i}
          label={
            t('Markdown', 'תוכן') + (prose.length > 1 ? ' ' + (i + 1) : '')
          }
          lines
          value={s.source}
          set={(text) =>
            set(
              body.slice(0, s.start) +
                text +
                (s.end < body.length && text && !text.endsWith('\n')
                  ? '\n'
                  : '') +
                body.slice(s.end)
            )
          }
        />
      ))}
      {!prose.length ? (
        <Field
          label={t('Markdown', 'תוכן')}
          lines
          value=""
          set={(value) => set(value + '\n' + body)}
        />
      ) : null}
      <Field
        label={t('Inline task', 'משימה בדף')}
        value={line}
        set={write}
        maxLength={500}
      />
      <A
        label={t('Add to page', 'הוספה לדף')}
        disabled={!line.trim()}
        onPress={() => {
          set(addInline(body, line));
          write('');
        }}
      />
      {menu ? <BlockMenu body={body} set={set} /> : null}
      <T tone="eyebrow">{t('Preview', 'תצוגה מקדימה')}</T>
      <Preview body={body} toggle={(id) => set(toggleInline(body, id))} />
    </>
  );
}
export function BodyEditor({
  body,
  save,
}: {
  body: string;
  save: (value: string) => Promise<unknown>;
}) {
  const { t } = useFlow();
  const [draft, edit] = useState<string>();
  if (draft === undefined)
    return (
      <Card>
        <Preview body={body} toggle={(id) => save(toggleInline(body, id))} />
        <A label={t('Edit page', 'עריכת דף')} onPress={() => edit(body)} />
      </Card>
    );
  return (
    <Card>
      <Composer body={draft} set={edit} />
      <Row>
        <A
          primary
          label={t('Save', 'שמירה')}
          onPress={async () => {
            await save(draft);
            edit(undefined);
          }}
        />
        <A label={t('Cancel', 'ביטול')} onPress={() => edit(undefined)} />
      </Row>
    </Card>
  );
}
export function Library({ journal = false }: { journal?: boolean }) {
  const { t, day, api } = useFlow();
  const [text, set] = useState('');
  const [query, search] = useState('');
  return (
    <Page
      eyebrow={journal ? day : undefined}
      tab={!journal}
      title={journal ? t('Journal', 'יומן') : t('Notes', 'דפים')}
    >
      {journal ? (
        <Card>
          <T tone="heading">{t('Today’s entry', 'הרשומה של היום')}</T>
          <Field
            label={t('Reflection · ', 'מחשבה · ') + day}
            value={text}
            set={set}
            lines
          />
          <A
            primary
            label={t('Save reflection', 'שמירת מחשבה')}
            disabled={!text.trim()}
            onPress={async () => {
              const id = await api.create('notes', {
                title: day,
                date: day,
                body: text,
                pageType: 'journal',
              });
              set('');
              go('/page/' + id);
            }}
          />
        </Card>
      ) : (
        <>
          <Row>
            <Go primary label={t('New page', 'דף חדש')} href="/notes/new" />
            <Go label={t('Daily', 'יומי')} href="/daily-note" />
            <Go label={t('Weekly', 'שבועי')} href={'/week/' + isoWeek(day)} />
          </Row>
          <Row>
            <Go label={t('Templates', 'תבניות')} href="/templates" />
            <Go label={t('Journal', 'יומן')} href="/journal" />
          </Row>
          <Field
            label={t('Search notes', 'חיפוש בדפים')}
            value={query}
            set={search}
          />
        </>
      )}
      <Read keys={['notes']}>
        {({ notes }) => {
          const rows = notes
            .filter((n) =>
              journal
                ? n.pageType === 'journal'
                : (n.title + ' ' + visible(n.body))
                    .toLowerCase()
                    .includes(query.trim().toLowerCase())
            )
            .sort(
              (a, b) =>
                Number(!!b.pinned) - Number(!!a.pinned) ||
                b.updatedAt - a.updatedAt
            );
          return !rows.length ? (
            <Empty />
          ) : (
            rows.map((n) => (
              <Card key={n._id}>
                {n.pinned ? <Tag label={t('Pinned', 'נעוץ')} pink /> : null}
                <LinkRow
                  title={n.title}
                  detail={visible(n.body).slice(0, 100)}
                  href={'/page/' + n._id}
                />
                {!journal ? (
                  <Row>
                    <A
                      label={
                        n.pinned ? t('Unpin', 'ביטול נעיצה') : t('Pin', 'נעיצה')
                      }
                      selected={!!n.pinned}
                      onPress={() =>
                        api.update('notes', n._id, { pinned: !n.pinned })
                      }
                    />
                    <A
                      danger
                      label={t('Remove', 'הסרה')}
                      onPress={() => api.archive('notes', n._id)}
                    />
                  </Row>
                ) : null}
              </Card>
            ))
          );
        }}
      </Read>
    </Page>
  );
}
function PageDetail({ note }: { note: Note }) {
  const { api, t } = useFlow();
  const [title, set] = useState(note.title);
  const [saved, mark] = useState(false);
  return (
    <>
      <Field label={t('Page title', 'כותרת הדף')} value={title} set={set} />
      {title !== note.title ? (
        <A
          label={t('Rename', 'שינוי שם')}
          disabled={!title.trim()}
          onPress={() => api.update('notes', note._id, { title: title.trim() })}
        />
      ) : null}
      <BodyEditor
        body={note.body}
        save={(body) => api.update('notes', note._id, { body })}
      />
      <A
        label={
          saved
            ? t('Template saved', 'התבנית נשמרה')
            : t('Save as template', 'שמירה כתבנית')
        }
        disabled={saved || !note.body.trim()}
        onPress={async () => {
          await api.create('templates', {
            name: note.title,
            body: note.body,
            periodType: note.periodType ?? 'none',
          });
          mark(true);
        }}
      />
      <A
        danger
        label={t('Remove page', 'הסרת דף')}
        onPress={async () => {
          await api.archive('notes', note._id);
          back();
        }}
      />
    </>
  );
}
export function NotePage() {
  const { t } = useFlow();
  const id = useId();
  return (
    <Page title={t('Page', 'דף')}>
      <Read keys={['notes']}>
        {({ notes }) => {
          const note = notes.find((n) => n._id === id);
          return note ? <PageDetail note={note} key={id} /> : <Missing />;
        }}
      </Read>
    </Page>
  );
}
function PeriodDraft({
  date,
  period,
  note,
}: {
  date: string;
  period: 'daily' | 'weekly';
  note?: Note;
}) {
  const { t, api } = useFlow();
  const [body, set] = useState('');
  if (note)
    return (
      <BodyEditor
        body={note.body}
        save={(body) => api.update('notes', note._id, { body })}
      />
    );
  return (
    <Card>
      <Composer body={body} set={set} />
      <A
        primary
        label={t('Save page', 'שמירת דף')}
        onPress={async () => {
          try {
            await api.create('notes', {
              title: period === 'weekly' ? isoWeek(date) : date,
              pageType: period,
              periodType: period,
              date,
              body,
            });
          } catch (e) {
            if (errorCode(e) !== 'conflict') throw e;
            const winner = (await api.list('notes')).find(
              (n) => n.pageType === period && n.date === date
            );
            if (!winner) throw e;
            go('/page/' + winner._id);
          }
        }}
      />
    </Card>
  );
}
export function PeriodPage({ weekly = false }: { weekly?: boolean }) {
  const { day, t } = useFlow();
  const week = useId('week');
  const [offset, change] = useState(0);
  const start = weekly ? mondayOf(week) : day;
  const date = start ? shift(start, offset * (weekly ? 7 : 1)) : undefined;
  const period = weekly ? 'weekly' : 'daily';
  return (
    <Page
      title={weekly ? t('Weekly page', 'דף שבועי') : t('Daily note', 'דף יומי')}
    >
      {!date ? (
        <Missing />
      ) : (
        <>
          <Row>
            <A
              label={t('Previous', 'הקודם')}
              onPress={() => change(offset - 1)}
            />
            <A label={t('Next', 'הבא')} onPress={() => change(offset + 1)} />
          </Row>
          <T tone="heading">{weekly ? isoWeek(date) + ' · ' + date : date}</T>
          <Read keys={['notes']}>
            {({ notes }) => (
              <PeriodDraft
                key={date}
                date={date}
                period={period}
                note={notes.find(
                  (n) => n.pageType === period && n.date === date
                )}
              />
            )}
          </Read>
        </>
      )}
    </Page>
  );
}
function choices(
  db: Pick<Rows, 'templates' | 'flow_items'>,
  t: ReturnType<typeof useFlow>['t'],
  plain: boolean
) {
  return [
    {
      _id: 'morning',
      name: t('Morning check-in', 'פתיחת בוקר'),
      body: t(
        '## {{weekday}} · {{date}}\n\nWhat would help today?',
        '## {{weekday}} · {{date}}\n\nמה יעזור היום?'
      ),
    },
    {
      _id: 'review',
      name: t('Weekly review', 'סיכום השבוע'),
      body: t(
        '## {{title}}\n\nWhat worked?\n\nWhat comes next?',
        '## {{title}}\n\nמה עבד?\n\nמה הלאה?'
      ),
    },
    ...db.templates,
    ...db.flow_items
      .filter((x) => !plain && x.kind === 'module' && x.enabled)
      .map((x) => ({ ...x, name: x.title })),
  ];
}
export function Templates({ mode }: { mode: 'templates' | 'newPage' | 'run' }) {
  const { t, device } = useFlow();
  const id = useId();
  const [selected, pick] = useState('');
  const library = mode === 'templates';
  return (
    <Page
      subtitle={
        library
          ? t(
              'Start with a ready-made page or build your own.',
              'אפשר להתחיל בדף מוכן או לבנות תבנית משלך.'
            )
          : undefined
      }
      title={library ? t('Templates', 'תבניות') : t('New page', 'דף חדש')}
    >
      {library ? (
        <Row>
          <Go
            href="/templates/builder"
            primary
            label={t('Build template', 'יצירת תבנית')}
          />
          <Go href="/templates/sketch" label={t('Sketch', 'טיוטה')} />
        </Row>
      ) : null}
      <Read keys={['templates', 'flow_items']}>
        {(db) => {
          const items = choices(db, t, device.plainMode);
          const chosen = items.find(
            (x) => x._id === (mode === 'run' ? id : selected)
          );
          if (mode === 'run' && !chosen) return <Missing />;
          return (
            <>
              {mode === 'newPage' ? (
                <A
                  label={t('Blank page', 'דף ריק')}
                  selected={!selected}
                  onPress={() => pick('')}
                />
              ) : null}
              {mode !== 'run'
                ? items.map((item) => (
                    <Row key={item._id}>
                      <A
                        label={item.name}
                        selected={selected === item._id}
                        onPress={() =>
                          library
                            ? go('/templates/run/' + item._id)
                            : pick(item._id)
                        }
                      />
                      {library &&
                      db.templates.some((x) => x._id === item._id) ? (
                        <Go
                          label={t('Edit', 'עריכה')}
                          href={'/templates/editor/' + item._id}
                        />
                      ) : null}
                    </Row>
                  ))
                : null}
              {!library ? (
                <NewPage
                  key={chosen?._id ?? 'blank'}
                  name={chosen?.name ?? ''}
                  source={chosen?.body ?? ''}
                />
              ) : null}
            </>
          );
        }}
      </Read>
    </Page>
  );
}
function NewPage({ name, source }: { name: string; source: string }) {
  const { t, api, day, lang } = useFlow();
  const [title, set] = useState(name);
  const [body, write] = useState(() => expand(source, day, lang));
  return (
    <Card>
      <Field label={t('Title', 'כותרת')} value={title} set={set} />
      <Composer body={body} set={write} />
      <A
        primary
        label={t('Create page', 'יצירת דף')}
        disabled={!title.trim()}
        onPress={async () => {
          const id = await api.create('notes', {
            title: title.trim(),
            body: expand(body, day, lang, true),
            pageType: 'plain',
          });
          go('/page/' + id);
        }}
      />
    </Card>
  );
}
function Builder({
  template,
  initial = '',
}: {
  template?: RecordRow<'templates'>;
  initial?: string;
}) {
  const { t, api } = useFlow();
  const [name, set] = useState(template?.name ?? '');
  const [periodType, period] = useState<Period>(template?.periodType ?? 'none');
  const [body, write] = useState(template?.body ?? initial);
  return (
    <>
      <Field label={t('Name', 'שם')} value={name} set={set} />
      <Pick
        values={['none', 'daily', 'weekly', 'monthly'] as const}
        value={periodType}
        set={period}
        labels={[
          t('None', 'ללא'),
          t('Daily', 'יומי'),
          t('Weekly', 'שבועי'),
          t('Monthly', 'חודשי'),
        ]}
      />
      <Composer menu body={body} set={write} />
      <A
        primary
        label={t('Save template', 'שמירת תבנית')}
        onPress={async () => {
          requireValid(name.trim() && body.trim());
          const input = { name: name.trim(), body, periodType };
          if (template) await api.update('templates', template._id, input);
          else await api.create('templates', input);
          go('/templates');
        }}
      />
      {template ? (
        <A
          danger
          label={t('Remove', 'הסרה')}
          onPress={async () => {
            await api.archive('templates', template._id);
            back();
          }}
        />
      ) : null}
    </>
  );
}
export function TemplateEdit({
  mode,
}: {
  mode: 'sketch' | 'builder' | 'editor';
}) {
  const { t } = useFlow();
  const id = useId();
  const [outline, set] = useState('');
  const [draft, write] = useState<string>();
  return (
    <Page title={t('Template builder', 'בניית תבנית')}>
      {mode === 'editor' ? (
        <Read keys={['templates']}>
          {({ templates }) => {
            const row = templates.find((r) => r._id === id);
            return row ? <Builder template={row} /> : <Missing />;
          }}
        </Read>
      ) : mode === 'sketch' && draft === undefined ? (
        <>
          <Field
            label={t('One heading per line', 'כותרת בכל שורה')}
            lines
            value={outline}
            set={set}
          />
          <A
            primary
            label={t('Edit draft', 'עריכת טיוטה')}
            disabled={!outline.trim()}
            onPress={() =>
              write(
                outline
                  .split('\n')
                  .filter((x) => x.trim())
                  .map((x) => '## ' + x.trim())
                  .join('\n\n')
              )
            }
          />
        </>
      ) : (
        <Builder initial={draft} />
      )}
    </Page>
  );
}
