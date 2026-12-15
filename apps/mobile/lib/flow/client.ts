import {
  type BlockAction,
  type Creatable,
  type Data,
  type Editable,
  errorCode,
  type Fields,
  fail,
  type Insert,
  type PlanRow,
  type Profile,
  type Removable,
  type Resource,
  type Row,
  uuid,
} from './types';

export type Undo = {
  id: string;
  resource: Resource;
  expiresAt: number;
  restore: () => Promise<unknown>;
};
export class OwnerClient {
  private active = true;
  private unresolved = new Map<Resource, { id?: string; fields: unknown }>();
  constructor(
    private data: Data,
    readonly uid: string,
    private changed: (key: Resource) => void,
    private offer: (entry: Undo) => void
  ) {}
  close() {
    this.active = false;
    this.unresolved.clear();
  }
  private check() {
    if (!this.active) fail('session');
  }
  private async call<T>(op: () => Promise<T>) {
    this.check();
    try {
      return await op();
    } finally {
      this.check();
    }
  }
  list<K extends Resource>(k: K) {
    return this.call(() => this.data.list(this.uid, k));
  }
  private async write<K extends Resource, T>(k: K, op: () => Promise<T>) {
    try {
      const result = await this.call(op);
      this.changed(k);
      return result;
    } catch (error) {
      if (
        ['conflict', 'missing', 'stale', 'expired'].includes(errorCode(error))
      )
        this.changed(k);
      throw error;
    }
  }
  async create<K extends Creatable>(k: K, fields: Fields[K], id = uuid()) {
    // Generated IDs cannot be replayed safely after an ambiguous response.
    if (this.unresolved.has(k)) fail('unconfirmed');
    const generated = k === 'goals' || k === 'user_preferences';
    const input = (generated ? fields : { ...fields, id }) as Insert<K>;
    try {
      const saved = await this.write(k, () =>
        this.data.create(this.uid, k, input)
      );
      if (!generated && saved !== id) fail('unconfirmed');
      return saved;
    } catch (e) {
      if (errorCode(e) !== 'unconfirmed') throw e;
      this.unresolved.set(k, { id: generated ? undefined : id, fields });
      const rows = await this.list(k);
      const match = rows.find(
        (row) =>
          !generated &&
          row._id === id &&
          Object.entries(fields).every(
            ([key, value]) =>
              JSON.stringify(row[key as keyof typeof row]) ===
              JSON.stringify(value)
          )
      );
      this.changed(k);
      if (!match) fail('unconfirmed');
      this.unresolved.delete(k);
      return id;
    }
  }
  update<K extends Editable>(k: K, id: string, changes: Partial<Fields[K]>) {
    return this.write(k, () => this.data.update(this.uid, k, id, changes));
  }
  async archive(k: Removable, id: string) {
    const stamp = await this.write(k, () =>
      this.data.archive(this.uid, k, id, false)
    );
    this.offer({
      resource: k,
      id,
      expiresAt: stamp + 300000,
      restore: () =>
        this.write(k, () => this.data.archive(this.uid, k, id, true)),
    });
  }
  async toggle(task: Row<'tasks'>) {
    const done = task.status !== 'done';
    const next = {
      status: done ? ('done' as const) : ('todo' as const),
      completedAt: done ? Date.now() : null,
    };
    const id = task._id;
    await this.update('tasks', id, next);
    const after = (await this.list('tasks')).find((r) => r._id === id);
    if (
      !after ||
      after.status !== next.status ||
      after.completedAt !== next.completedAt
    )
      fail('stale');
    this.offer({
      resource: 'tasks',
      id,
      expiresAt: Date.now() + 300000,
      restore: async () => {
        const row = (await this.list('tasks')).find((r) => r._id === id);
        if (row?.updatedAt !== after.updatedAt) fail('stale');
        await this.update('tasks', id, {
          status: task.status,
          completedAt: task.completedAt ?? null,
        });
      },
    });
  }
  async plan(rows: PlanRow[]) {
    if (!rows.length) return [];
    const ids = await this.write('tasks', () =>
      this.data.addPlan(this.uid, rows)
    );
    if (ids.length !== rows.length || !ids.every((id, i) => id === rows[i].id))
      fail('unconfirmed');
    return ids;
  }
  block(action: BlockAction) {
    return this.write('time_blocks', () =>
      this.data.writeTimeBlock(this.uid, action)
    );
  }
  profile(changes: Partial<Profile>) {
    return this.call(() => this.data.updateProfile(this.uid, changes));
  }
  read(id?: string) {
    return this.write('notifications', () =>
      id
        ? this.data.markNotificationRead(this.uid, id)
        : this.data.markAllNotificationsRead(this.uid)
    );
  }
  connection() {
    return this.call(() => this.data.connectionStatus(this.uid));
  }
  approvals() {
    return this.call(() => this.data.approvals(this.uid));
  }
  decide(id: string, status: 'approved' | 'revoked') {
    return this.call(() => this.data.decideApproval(this.uid, id, status));
  }
}
