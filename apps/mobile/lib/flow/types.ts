// Mobile projection of docs/contract/CONTRACT.md until the shared facade lands.
export type Level = 'low' | 'medium' | 'high';
export type Period = 'none' | 'daily' | 'weekly' | 'monthly';
export type Status = 'todo' | 'in_progress' | 'done' | 'cancelled';
export type Step = { id: string; text: string; completed: boolean };
export type Task = {
  title: string;
  description?: string | null;
  status: Status;
  priority: Level;
  energy?: Level | null;
  timeEstimate?: number | null;
  flexibility?: 'fixed' | 'elastic' | null;
  dueAt?: number | null;
  completedAt?: number | null;
  projectId?: string | null;
  projectName?: string | null;
  parentTaskId?: string | null;
  checklist?: Step[] | null;
};
export type Note = {
  title: string;
  body: string;
  pinned?: boolean;
  periodType?: Period;
  date?: string | null;
  pageType?:
    | 'daily'
    | 'weekly'
    | 'plain'
    | 'project'
    | 'template'
    | 'journal'
    | 'brain-dump'
    | null;
};
export type Preferences = {
  theme?: 'light' | 'dark' | 'system';
  locale?: 'en' | 'he';
  timeZone?: string;
  weekStartsOn?: 0 | 1 | 6;
  emailReminders?: boolean;
  inAppNotifications?: boolean;
  coachWebSearch?: boolean;
};
export type Details = {
  title: string;
  startMinute: number;
  durationMinutes: number;
  startsAtMs: number;
  endsAtMs: number;
  kind: 'focus' | 'task' | 'habit' | 'break' | 'other';
};
export type BlockStatus = 'planned' | 'done' | 'skipped';
export type BlockAction = { id: string } & (
  | ({
      action: 'create';
      localDate: string;
      taskId?: string;
      habitId?: string;
    } & Details)
  | ({ action: 'edit'; version: number } & Details)
  | { action: 'status'; status: BlockStatus; version: number }
  | { action: 'remove'; version: number }
);
export type Source = 'chatgpt' | 'claude' | 'grok' | 'other';
export type Phrase = {
  id: string;
  text: string;
  source: 'user' | 'derived';
  status: 'accepted' | 'proposed' | 'rejected';
};
export type Fields = {
  tasks: Task;
  notes: Note;
  templates: {
    name: string;
    description?: string | null;
    periodType: Period;
    body: string;
  };
  habits: { name: string; cadence: 'daily' | 'weekly' };
  habit_check_ins: {
    habitId: string;
    localDate: string;
    checkedAt: number;
    source: 'habits' | 'today' | 'suggestion' | 'legacy';
    note?: string | null;
  };
  goals: {
    title: string;
    description?: string | null;
    targetDate?: number | null;
    progressPercent?: number;
    status?: 'active' | 'completed' | 'archived';
  };
  calendar_events: {
    title: string;
    startsAtMs?: number | null;
    endsAtMs?: number | null;
    startDate?: string | null;
    endDate?: string | null;
  };
  day_plans: {
    localDate: string;
    timezone?: string | null;
    intention?: string | null;
    topTaskIds?: string[] | null;
    energy?: Level | null;
    status: 'draft' | 'committed';
    committedAt?: number | null;
    reflection?: string | null;
  };
  time_blocks: Details & {
    localDate: string;
    dayPlanId?: string | null;
    taskId?: string | null;
    habitId?: string | null;
    status: BlockStatus;
    source: 'user' | 'coach';
  };
  focus_blocks: {
    startedAtMs: number;
    durationMs: number;
    label: string | null;
    taskId: string | null;
  };
  user_preferences: Preferences;
  coach_settings: { dial?: number; panicUntil?: number | null };
  conversations: { title?: string; technique?: string | null };
  messages: {
    conversationId: string;
    role: 'user' | 'assistant' | 'system';
    content: string | null;
  };
  notifications: {
    title: string;
    body: string;
    kind: 'system' | 'reminder' | 'billing';
    readAt: number | null;
  };
  memories: {
    content: string;
    sector: 'general' | 'semantic' | 'episodic' | 'procedural' | 'emotional';
    salience: number;
    decayRate: number;
    lastAccessed: number;
    accessCount: number;
    source: Source | null;
    importedAt: number | null;
  };
  nags: { label: string; enabled?: boolean; phrases?: Phrase[] };
  flow_items: {
    kind: 'routine' | 'module' | 'card';
    title: string;
    body: string;
    enabled: boolean;
  };
};
export type Resource = keyof Fields;
export type Editable = Exclude<
  Resource,
  | 'focus_blocks'
  | 'conversations'
  | 'messages'
  | 'notifications'
  | 'time_blocks'
>;
export type Creatable = Editable | 'focus_blocks';
export type Removable = Exclude<
  Editable,
  'coach_settings' | 'day_plans' | 'user_preferences'
>;
export type Row<K extends Resource> = Fields[K] & {
  _id: string;
  createdAt: number;
  updatedAt: number;
} & (K extends 'tasks' ? { repeatCfgId?: string | null } : unknown);
export type Rows = { [K in Resource]: Row<K>[] };
export type Insert<K extends Creatable> = Fields[K] &
  (K extends 'goals' | 'user_preferences' ? { id?: never } : { id: string });
export type PlanRow = { id: string; title: string; dueAt: number };
export type User = { id: string; email: string; emailVerified: true };
export type Approval = {
  id: string;
  email: string | null;
  status: 'pending' | 'approved' | 'revoked';
};
export type Profile = {
  name: string | null;
  fullName: string | null;
  onboardedAt: number | null;
};
export type Account = {
  user: User;
  profile: Profile | null;
  access: {
    status: Approval['status'];
    email: string;
    isAdmin: boolean;
    paid: boolean;
  } | null;
  premium: boolean;
};
export type Connection =
  | 'pending_confirm'
  | 'connected'
  | 'needs_reauth'
  | 'unavailable'
  | 'revoking'
  | 'disconnected';
export interface Data {
  list<K extends Resource>(uid: string, key: K): Promise<Row<K>[]>;
  create<K extends Creatable>(
    uid: string,
    key: K,
    input: Insert<K>
  ): Promise<string>;
  update<K extends Editable>(
    uid: string,
    key: K,
    id: string,
    input: Partial<Fields[K]>
  ): Promise<string>;
  archive(
    uid: string,
    key: Removable,
    id: string,
    restore: boolean
  ): Promise<number>;
  addPlan(uid: string, rows: PlanRow[]): Promise<string[]>;
  writeTimeBlock(uid: string, action: BlockAction): Promise<string>;
  updateProfile(uid: string, changes: Partial<Profile>): Promise<Profile>;
  markNotificationRead(uid: string, id: string): Promise<number>;
  markAllNotificationsRead(uid: string): Promise<number>;
  connectionStatus(uid: string): Promise<Connection | null>;
  approvals(uid: string): Promise<Approval[]>;
  decideApproval(
    uid: string,
    id: string,
    status: 'approved' | 'revoked'
  ): Promise<string>;
}
export type Session =
  | { status: 'signedOut' }
  | { status: 'restricted'; account: Account }
  | { status: 'approved'; account: Account; data: Data };
export interface Adapter {
  restore(): Promise<Session>;
  requestCode(email: string): Promise<void>;
  verifyCode(email: string, code: string): Promise<User>;
  account(): Promise<Account>;
  signOut(): Promise<void>;
  data: Data;
}
export type Code =
  | 'validation'
  | 'invalid-email'
  | 'invalid-code'
  | 'session'
  | 'approval'
  | 'forbidden'
  | 'missing'
  | 'conflict'
  | 'stale'
  | 'expired'
  | 'rate-limit'
  | 'unavailable'
  | 'unconfirmed';
export function fail(code: Code = 'validation'): never {
  throw { code, retryable: code === 'unavailable' || code === 'rate-limit' };
}
export function errorCode(error: unknown): Code {
  return typeof error === 'object' &&
    error &&
    'code' in error &&
    typeof error.code === 'string'
    ? (error.code as Code)
    : 'unavailable';
}
export function requireValid(condition: unknown): asserts condition {
  if (!condition) fail();
}
export const isId = (s: string) =>
  /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(s);
// Client-side row identifiers carry no authority. Some Expo Go runtimes lack Web Crypto.
export function uuid() {
  return (
    globalThis.crypto?.randomUUID?.() ??
    'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const n = Math.floor(Math.random() * 16);
      return (c === 'x' ? n : (n & 3) | 8).toString(16);
    })
  );
}
