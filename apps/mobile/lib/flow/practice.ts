import { validPhrase } from './actions';
import { clock, hhmm, validDay, validZone, weekStart } from './dates';
import {
  type Account,
  type Adapter,
  type Creatable,
  type Data,
  type Editable,
  type Fields,
  fail,
  isId,
  type Resource,
  type Row,
  requireValid,
  uuid,
} from './types';

const allowed = {
  tasks:
    'title description status priority energy timeEstimate flexibility dueAt completedAt projectId projectName parentTaskId checklist',
  notes: 'title body pinned periodType date pageType',
  templates: 'name description periodType body',
  habits: 'name cadence',
  habit_check_ins: 'habitId localDate checkedAt source note',
  goals: 'title description targetDate progressPercent status',
  calendar_events: 'title startsAtMs endsAtMs startDate endDate',
  day_plans:
    'localDate timezone intention topTaskIds energy status committedAt reflection',
  focus_blocks: 'startedAtMs durationMs label taskId',
  user_preferences:
    'theme locale weekStartsOn timeZone emailReminders inAppNotifications coachWebSearch',
  coach_settings: 'dial panicUntil',
  memories:
    'content sector salience decayRate lastAccessed accessCount source importedAt',
  nags: 'label enabled phrases',
  flow_items: 'kind title body enabled',
} satisfies Record<Creatable, string>;
const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value));
const between = (v: number, min: number, max: number) =>
  Number.isInteger(v) && v >= min && v <= max;
export function practice(now = Date.now): Adapter {
  const uid = uuid();
  let active = true;
  const account: Account = {
    user: { id: uid, email: 'practice@example.invalid', emailVerified: true },
    access: {
      email: 'practice@example.invalid',
      paid: false,
      status: 'approved',
      isAdmin: false,
    },
    profile: { name: null, fullName: null, onboardedAt: now() },
    premium: false,
  };
  const tables = new Map<Resource, Map<string, Row<Resource>>>();
  const deleted = new Map<string, number>();
  const accepted = new Map<string, string>();
  function table(k: Resource) {
    let rows = tables.get(k);
    if (!rows) {
      rows = new Map();
      tables.set(k, rows);
    }
    return rows;
  }
  function check(owner: string) {
    if (!active) fail('session');
    if (uid !== owner) fail('forbidden');
  }
  function visible<K extends Resource>(k: K) {
    return [...table(k).values()].filter(
      (r) => !deleted.has(k + '/' + r._id)
    ) as Row<K>[];
  }
  function get<K extends Resource>(k: K, id: string) {
    const row = visible(k).find((r) => r._id === id);
    if (!row) fail('missing');
    return row;
  }
  function put<K extends Resource>(
    k: K,
    id: string,
    fields: Fields[K],
    createdAt = now()
  ) {
    const prior = table(k).get(id);
    const row = {
      ...copy(fields),
      _id: id,
      createdAt: prior?.createdAt ?? createdAt,
      updatedAt: Math.max(createdAt, (prior?.updatedAt ?? 0) + 1),
    };
    table(k).set(id, row as Row<Resource>);
    return id;
  }
  function validate(k: Creatable, id: string, f: Fields[Creatable]) {
    requireValid(isId(id) && Object.keys(f).length > 0);
    for (const [key, v] of Object.entries(f)) {
      requireValid(allowed[k].split(' ').includes(key));
      if (typeof v === 'number') requireValid(Number.isFinite(v));
      if (['title', 'name', 'content', 'localDate'].includes(key))
        requireValid(typeof v === 'string' && v.trim());
      if (
        ['localDate', 'date', 'startDate', 'endDate'].includes(key) &&
        v != null
      )
        requireValid(validDay(v));
    }
    for (const r of visible(k)) {
      if (r._id === id) continue;
      if (k === 'coach_settings' || k === 'user_preferences') fail('conflict');
      if (
        'localDate' in f &&
        'localDate' in r &&
        r.localDate === f.localDate &&
        (k === 'day_plans' ||
          ('habitId' in f && 'habitId' in r && f.habitId === r.habitId))
      )
        fail('conflict');
      if (
        'pageType' in f &&
        'pageType' in r &&
        (f.pageType === 'daily' || f.pageType === 'weekly') &&
        f.pageType === r.pageType &&
        f.date === r.date
      )
        fail('conflict');
    }
    if ('pageType' in f && (f.pageType === 'daily' || f.pageType === 'weekly'))
      requireValid(
        f.date && (f.pageType === 'daily' || weekStart(f.date) === f.date)
      );
    if ('habitId' in f) get('habits', f.habitId);
    if ('taskId' in f && f.taskId) get('tasks', f.taskId);
    if ('timeZone' in f && f.timeZone != null)
      requireValid(validZone(f.timeZone));
    if ('topTaskIds' in f && f.topTaskIds) {
      requireValid(
        f.topTaskIds.length <= 3 &&
          new Set(f.topTaskIds).size === f.topTaskIds.length
      );
      for (const task of f.topTaskIds) get('tasks', task);
    }
    if (k === 'calendar_events') {
      const e = f as Fields['calendar_events'];
      requireValid(
        e.startsAtMs != null
          ? !e.startDate &&
              !e.endDate &&
              (e.endsAtMs == null || e.endsAtMs > e.startsAtMs)
          : e.endsAtMs == null &&
              e.startDate &&
              e.endDate &&
              e.endDate > e.startDate
      );
    }
    if ('durationMs' in f)
      requireValid(
        between(f.durationMs, 1, 28800000) && (f.label?.length ?? 0) <= 120
      );
    if ('progressPercent' in f && f.progressPercent != null)
      requireValid(f.progressPercent >= 0 && f.progressPercent <= 100);
    if ('dial' in f && f.dial != null) requireValid(between(f.dial, 0, 10));
    if ('content' in f)
      requireValid(
        f.content.length <= 2000 && f.salience >= 0 && f.decayRate >= 0
      );
    if ('kind' in f)
      requireValid(
        f.title.length <= 200 && f.body.trim() && f.body.length <= 20000
      );
    if (k === 'nags') {
      const n = f as Fields['nags'];
      const phrases = n.phrases ?? [];
      const acceptedPhrases = phrases.filter((p) => p.status === 'accepted');
      requireValid(
        n.label.trim() &&
          n.label.length <= 60 &&
          (!n.enabled || acceptedPhrases.length) &&
          acceptedPhrases.every((p) => validPhrase(p.text)) &&
          new Set(phrases.map((p) => p.id)).size === phrases.length
      );
    }
  }
  const data: Data = {
    async list(owner, k) {
      check(owner);
      return copy(visible(k).sort((a, b) => a._id.localeCompare(b._id)));
    },
    async create(owner, k, input) {
      check(owner);
      const { id, ...fields } = input;
      requireValid(
        Object.hasOwn(allowed, k) &&
          (k === 'goals' || k === 'user_preferences' ? id === undefined : !!id)
      );
      const identifier = id ?? uuid();
      validate(k, identifier, fields as unknown as Fields[typeof k]);
      if (table(k).has(identifier)) fail('conflict');
      return put(k, identifier, fields as unknown as Fields[typeof k]);
    },
    async update<K extends Editable>(
      owner: string,
      k: K,
      id: string,
      changes: Partial<Fields[K]>
    ) {
      check(owner);
      requireValid(
        Object.keys(changes).length &&
          Object.hasOwn(allowed, k) &&
          String(k) !== 'focus_blocks'
      );
      const {
        _id,
        createdAt: _createdAt,
        updatedAt: _updatedAt,
        ...old
      } = get(k, id);
      if ('kind' in old && 'kind' in changes && old.kind !== changes.kind)
        fail();
      const fields = { ...old, ...changes } as unknown as Fields[K];
      validate(k, id, fields);
      return put(k, id, fields);
    },
    async archive(owner, k, id, restore) {
      check(owner);
      requireValid(
        [
          'tasks',
          'notes',
          'templates',
          'habits',
          'habit_check_ins',
          'goals',
          'calendar_events',
          'memories',
          'nags',
          'flow_items',
        ].includes(k)
      );
      const key = k + '/' + id;
      if (restore) {
        const stamp = deleted.get(key);
        const row = table(k).get(id);
        if (stamp === undefined || !row) fail('missing');
        if (now() - stamp >= 300000) fail('expired');
        const {
          _id,
          createdAt: _createdAt,
          updatedAt: _updatedAt,
          ...fields
        } = row;
        validate(k, id, fields as Fields[typeof k]);
        put(k, id, fields as Fields[typeof k]);
        deleted.delete(key);
      } else {
        get(k, id);
        if (k === 'nags')
          put('nags', id, { ...get('nags', id), enabled: false });
        deleted.set(key, now());
      }
      return now();
    },
    async addPlan(owner, rows) {
      check(owner);
      requireValid(
        between(rows.length, 1, 100) &&
          new Set(rows.map((r) => r.id)).size === rows.length
      );
      for (const r of rows) {
        requireValid(
          isId(r.id) &&
            r.title.trim() &&
            r.title.length <= 500 &&
            Number.isSafeInteger(r.dueAt)
        );
        if (
          table('tasks').has(r.id) &&
          (deleted.has('tasks/' + r.id) ||
            accepted.get(r.id) !== JSON.stringify([r.title, r.dueAt]))
        )
          fail('conflict');
      }
      const start = now();
      return rows.map(({ id, title, dueAt }, i) => {
        if (!accepted.has(id)) {
          put(
            'tasks',
            id,
            { title, dueAt, status: 'todo', priority: 'medium' },
            start + i
          );
          accepted.set(id, JSON.stringify([title, dueAt]));
        }
        return id;
      });
    },
    async writeTimeBlock(owner, input) {
      check(owner);
      const { id } = input;
      requireValid(isId(id));
      if (input.action !== 'create') {
        const old = get('time_blocks', id);
        if (old.updatedAt !== input.version) fail('stale');
        if (input.action === 'remove') {
          deleted.set('time_blocks/' + id, now());
          return id;
        }
        if (input.action === 'status')
          return put('time_blocks', id, { ...old, status: input.status });
      } else {
        if (table('time_blocks').has(id)) fail('conflict');
        if (input.taskId) get('tasks', input.taskId);
        if (input.habitId) get('habits', input.habitId);
        requireValid(validDay(input.localDate));
      }
      const {
        title,
        kind,
        startMinute,
        durationMinutes,
        startsAtMs,
        endsAtMs,
      } = input;
      requireValid(
        title.trim() &&
          between(startMinute, 0, 1439) &&
          between(durationMinutes, 5, 720) &&
          endsAtMs - startsAtMs === durationMinutes * 60000
      );
      const base =
        input.action === 'create'
          ? {
              localDate: input.localDate,
              taskId: input.taskId,
              habitId: input.habitId,
              source: 'user' as const,
              status: 'planned' as const,
            }
          : get('time_blocks', id);
      const plan = visible('day_plans').find(
        (p) => p.localDate === base.localDate
      );
      const zone = clock(
        plan?.timezone ?? visible('user_preferences')[0]?.timeZone
      );
      requireValid(
        startsAtMs % 60000 === 0 &&
          zone.day(startsAtMs) === base.localDate &&
          zone.time(startsAtMs) === hhmm(startMinute)
      );
      return put('time_blocks', id, {
        ...base,
        dayPlanId: plan?._id ?? null,
        title,
        kind,
        startMinute,
        durationMinutes,
        startsAtMs,
        endsAtMs,
      });
    },
    async updateProfile(owner, changes) {
      check(owner);
      requireValid(
        Object.keys(changes).length &&
          Object.keys(changes).every((k) =>
            ['name', 'fullName', 'onboardedAt'].includes(k)
          )
      );
      account.profile = { ...account.profile!, ...changes };
      return copy(account.profile);
    },
    async markNotificationRead(owner) {
      check(owner);
      return fail('missing');
    },
    async markAllNotificationsRead(owner) {
      check(owner);
      return 0;
    },
    async approvals() {
      return fail('forbidden');
    },
    async decideApproval() {
      return fail('forbidden');
    },
    async connectionStatus(owner) {
      check(owner);
      return null;
    },
  };
  return {
    data,
    async account() {
      check(uid);
      return copy(account);
    },
    async restore() {
      check(uid);
      return { status: 'approved', account: copy(account), data };
    },
    async requestCode() {
      fail('unavailable');
    },
    async verifyCode() {
      return fail('unavailable');
    },
    async signOut() {
      active = false;
      tables.clear();
      accepted.clear();
      deleted.clear();
      account.profile = null;
    },
  };
}
