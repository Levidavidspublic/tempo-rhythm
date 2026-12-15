import { getLocales } from 'expo-localization';
import { type Href, router, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  AccessibilityInfo,
  AppState,
  Platform,
  useColorScheme,
  View,
} from 'react-native';
import { OwnerClient, type Undo } from '@/lib/flow/client';
import { clock } from '@/lib/flow/dates';
import { practice } from '@/lib/flow/practice';
import { resolveAccount } from '@/lib/flow/session';
import {
  type Adapter,
  type Code,
  errorCode,
  fail,
  type Preferences,
  type Resource,
  type Row,
  type Session,
} from '@/lib/flow/types';
import { night, paper } from '@/lib/flow/zen';

type Device = {
  largeText: boolean;
  readingMode: boolean;
  reducedMotion: boolean;
  plainMode: boolean;
};
const baseDevice: Device = {
  largeText: false,
  readingMode: false,
  reducedMotion: false,
  plainMode: false,
};
type Snapshot = {
  adapter: Adapter;
  session: Exclude<Session, { status: 'signedOut' }>;
  owner?: OwnerClient;
  pref?: Row<'user_preferences'>;
};
type Gate = 'loading' | 'error' | 'signIn' | 'waiting' | 'onboarding' | 'ready';
const signedInPaths = new Set([
  '/today',
  '/tasks',
  '/notes',
  '/calendar',
  '/capture',
  '/habits',
  '/plan',
  '/journal',
  '/explore',
  '/settings',
  '/goals',
  '/projects',
  '/templates',
  '/tracking',
  '/search',
  '/study',
  '/coach',
  '/daily-note',
]);
const Context = createContext<ReturnType<typeof useController> | null>(null);
function phoneLocale() {
  return getLocales()[0]?.languageCode === 'he' ? 'he' : 'en';
}
function useController(live?: Adapter) {
  const path = usePathname();
  // Expo static HTML must match the first browser render. Apply the browser
  // locale after hydration, before restore can supply an account preference.
  const [lang, setLang] = useState<'en' | 'he'>(() =>
    Platform.OS === 'web' ? 'en' : phoneLocale()
  );
  const [device, setDevice] = useState(baseDevice);
  const [reduce, reduced] = useState(false);
  const [state, publish] = useState<Snapshot>();
  const [loading, load] = useState(Boolean(live));
  const [blocked, block] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pendingEmail, setPendingEmail] = useState('');
  const [error, setError] = useState<Code>();
  const [undo, setUndo] = useState<Undo[]>([]);
  const [revision, invalidate] = useState(0);
  const [versions, setVersions] = useState<Partial<Record<Resource, number>>>(
    {}
  );
  const [now, tick] = useState(Date.now);
  const [generation, bump] = useState(0);
  const [answers, answer] = useState<Record<string, number>>({});
  const next = useRef<string | undefined>(
    signedInPaths.has(path) ? path : undefined
  );
  const current = useRef<Snapshot | undefined>(undefined);
  const locked = useRef(false);
  const epoch = useRef(0);
  const os = useColorScheme();
  const account = state?.session.account;
  const pref = state?.pref;
  const dark =
    (pref?.theme ?? 'system') === 'system'
      ? os === 'dark'
      : pref?.theme === 'dark';
  const c = dark ? night : paper;
  const t = (en: string, he: string) => (lang === 'he' ? he : en);
  const zone = clock(pref?.timeZone);
  const gate: Gate = loading
    ? 'loading'
    : blocked
      ? 'error'
      : !state
        ? 'signIn'
        : state.session.status === 'restricted'
          ? 'waiting'
          : account?.profile?.onboardedAt == null
            ? 'onboarding'
            : 'ready';
  const local = !!state && state.adapter !== live;
  function clear() {
    epoch.current++;
    current.current?.owner?.close();
    current.current = undefined;
    publish(undefined);
    setPendingEmail('');
    setUndo([]);
    answer({});
    setError(undefined);
    setVersions({});
    setDevice(baseDevice);
    bump((n) => n + 1);
  }
  function changed(key: Resource) {
    setVersions((old) => ({ ...old, [key]: (old[key] ?? 0) + 1 }));
  }
  async function resolve(adapter: Adapter, restore = false, expected?: string) {
    const token = ++epoch.current;
    try {
      const session = restore
        ? await adapter.restore()
        : resolveAccount(await adapter.account(), adapter.data);
      if (token !== epoch.current) return;
      const prior = current.current;
      block(false);
      if (session.status === 'signedOut') {
        clear();
        return;
      }
      if (expected && session.account.user.id !== expected) fail('session');
      if (session.status === 'restricted') {
        clear();
        const entry = { session, adapter };
        current.current = entry;
        publish(entry);
        return;
      }
      const uid = session.account.user.id;
      const [pref] = await session.data.list(uid, 'user_preferences');
      if (token !== epoch.current) return;
      const reuse =
        prior?.adapter === adapter &&
        prior.session.account.user.id === uid &&
        prior.owner &&
        prior.session.account.access?.isAdmin ===
          session.account.access?.isAdmin;
      if (!reuse) clear();
      const owner = reuse
        ? prior.owner
        : new OwnerClient(session.data, uid, changed, (entry) =>
            setUndo((old) => [
              entry,
              ...old.filter((u) => u.expiresAt > Date.now()),
            ])
          );
      const entry = { adapter, session, pref, owner };
      current.current = entry;
      publish(entry);
      if (pref?.locale) setLang(pref.locale);
      if (reuse) invalidate((n) => n + 1);
      block(false);
    } catch (e) {
      if (token !== epoch.current) return;
      clear();
      if (errorCode(e) !== 'session') block(true);
      throw e;
    } finally {
      load(false);
    }
  }
  const refresh = async () => {
    const adapter = current.current?.adapter ?? live;
    if (adapter) await resolve(adapter, !current.current);
  };
  const run = async (action: () => Promise<unknown>) => {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError(undefined);
    const before = epoch.current;
    try {
      await action();
    } catch (e) {
      const code = errorCode(e);
      if (before === epoch.current) {
        if (
          ['session', 'approval', 'forbidden'].includes(code) &&
          current.current
        ) {
          const adapter = current.current.adapter;
          clear();
          load(true);
          await resolve(adapter, true).catch(() => {});
        } else setError(code);
      }
    } finally {
      locked.current = false;
      setBusy(false);
    }
  };
  const stableRun = useRef(run);
  const init = useRef({ live, resolve });
  useEffect(() => {
    let active = true;
    if (Platform.OS === 'web') setLang(phoneLocale());
    const start = init.current;
    void Promise.resolve()
      .then(() => {
        if (active && start.live) return start.resolve(start.live, true);
      })
      .catch(() => {});
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') tick(Date.now());
      const existing = current.current;
      if (s === 'active' && existing && existing.adapter === start.live) {
        void start.resolve(existing.adapter).catch(() => {});
      }
    });
    const timer = setInterval(() => tick(Date.now()), 15000);
    void AccessibilityInfo.isReduceMotionEnabled()
      .then(reduced)
      .catch(() => {});
    const motion = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      reduced
    );
    return () => {
      active = false;
      clearInterval(timer);
      motion.remove();
      sub.remove();
    };
  }, []);
  useEffect(() => {
    if (gate === 'ready' && next.current === path) next.current = undefined;
  }, [gate, path]);
  async function preferences(changes: Preferences) {
    const entry = current.current;
    if (!entry?.owner) fail('session');
    if (entry.pref)
      await entry.owner.update('user_preferences', entry.pref._id, changes);
    else await entry.owner.create('user_preferences', changes);
    const [saved] = await entry.owner.list('user_preferences');
    if (current.current?.owner !== entry.owner) fail('session');
    current.current = { ...current.current, pref: saved };
    publish(current.current);
    if (saved?.locale) setLang(saved.locale);
  }
  async function exit() {
    const adapter = current.current?.adapter ?? live;
    clear();
    next.current = undefined;
    block(false);
    router.replace('/sign-in');
    await adapter?.signOut();
  }
  const destination = () => {
    return (next.current ?? '/today') as Href;
  };
  return {
    t,
    c,
    dark,
    lang,
    setLang,
    local,
    gate,
    device,
    setDevice,
    motion: reduce || device.reducedMotion,
    zone,
    day: zone.day(now),
    now,
    answers,
    answer,
    account,
    pref,
    preferences,
    get api() {
      if (!state?.owner) return fail('session');
      return state.owner;
    },
    run: stableRun.current,
    busy,
    error,
    setError,
    versions,
    revision,
    changed,
    generation,
    exit,
    refresh,
    live,
    destination,
    start: () => resolve(practice()),
    pendingEmail,
    setPendingEmail,
    verify: async (email: string, code: string) => {
      if (!live) fail('unavailable');
      const user = await live.verifyCode(email, code);
      await resolve(live, false, user.id);
    },
    undo: undo.filter((u) => u.expiresAt > now),
    restore: async (entry: Undo) => {
      if (Date.now() >= entry.expiresAt) fail('expired');
      await entry.restore();
      setUndo((all) => all.filter((x) => x !== entry));
    },
  };
}
export function FlowProvider({
  children,
  live,
}: {
  children: ReactNode;
  live?: Adapter;
}) {
  const value = useController(live);
  return (
    <Context.Provider value={value}>
      <StatusBar style={value.dark ? 'light' : 'dark'} />
      <View
        key={value.generation}
        style={{
          flex: 1,
          direction: value.lang === 'he' ? 'rtl' : 'ltr',
          backgroundColor: value.c.ground,
        }}
      >
        {children}
      </View>
    </Context.Provider>
  );
}
export function useFlow() {
  const value = useContext(Context);
  if (!value) throw new Error('Missing FlowProvider');
  return value;
}
