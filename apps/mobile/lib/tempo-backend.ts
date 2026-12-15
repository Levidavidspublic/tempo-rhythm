import {
  createContext,
  createElement,
  useContext,
  useEffect,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import {
  createTempoBackend,
  type TempoClient,
} from '../../../packages/utils/src/tempo-backend';
import type { TaskLike } from './v3/tasks';

/** The Expo session provider supplies its SDK client and owns PKCE storage. */
export function createMobileBackend(client: TempoClient) {
  const backend = createTempoBackend(client);
  return {
    ...backend,
    startGoogle: () => backend.startGoogle('tempo-rhythm://auth/callback'),
    async tasks(uid: string): Promise<TaskLike[]> {
      const rows = await backend.list(uid, 'tasks');
      return rows.map((row) => ({
        ...row,
        energy: row.energy ?? undefined,
        flexibility: row.flexibility ?? undefined,
        timeEstimate: row.timeEstimate ?? undefined,
        dueAt: row.dueAt ?? undefined,
        completedAt: row.completedAt ?? undefined,
        projectName: row.projectName ?? undefined,
        repeatCfgId: row.repeatCfgId ?? undefined,
      }));
    },
  };
}

type MobileSdk = TempoClient & {
  setAccessToken(value: string | null): void;
  auth: {
    refreshSession(input: {
      refreshToken: string;
    }): ReturnType<TempoClient['auth']['getCurrentUser']>;
  };
};

type PreviewOptions = {
  profile: string;
  previewOrigin: string;
  createClient(options: {
    baseUrl: string;
    isServerMode: true;
    detectOAuthCallback: false;
    retryCount: 0;
  }): MobileSdk;
  storage?: Pick<
    typeof import('expo-secure-store'),
    'getItemAsync' | 'setItemAsync' | 'deleteItemAsync'
  >;
};

type MobileBackend = ReturnType<typeof createMobileBackend>;
type Account = Awaited<ReturnType<MobileBackend['account']>>;
type Data = Pick<
  MobileBackend,
  | 'tasks'
  | 'list'
  | 'create'
  | 'update'
  | 'updateProfile'
  | 'writeTimeBlock'
  | 'markNotificationRead'
  | 'markAllNotificationsRead'
>;

export type PreviewSession =
  | { status: 'signedOut' }
  | { status: 'restricted'; account: Account }
  | { status: 'approved'; account: Account; data: Data };

const callback = 'tempo-rhythm://auth/callback';

/**
 * The Expo shell supplies the preview build profile, pinned project origin and
 * SDK factory. Never source these from a callback URL. Server mode uses mobile
 * refresh tokens instead of browser cookies. Only SecureStore survives restart.
 */
export async function createPreviewSessionProvider(options: PreviewOptions) {
  const { profile, previewOrigin, createClient } = options;
  // Production project identified in scripts/factory/hostinger-release.mjs.
  if (
    profile !== 'preview' ||
    !/^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.insforge\.app$/.test(previewOrigin) ||
    new URL(previewOrigin).hostname.split('.')[0] === '2idj6qn3'
  ) {
    throw new Error('Expected an InsForge preview project');
  }
  const storage = options.storage ?? (await import('expo-secure-store'));
  const prefix = `tempo.preview.${new URL(previewOrigin).hostname}`;
  const refreshKey = `${prefix}.refresh`;
  const verifierKey = `${prefix}.pkce`;
  const client = createClient({
    baseUrl: previewOrigin,
    isServerMode: true,
    detectOAuthCallback: false,
    retryCount: 0,
  });
  if (client.getHttpClient().baseUrl !== previewOrigin)
    throw new Error('Unexpected SDK origin');
  const backend = createMobileBackend(client);
  const {
    tasks,
    list,
    create,
    update,
    updateProfile,
    writeTimeBlock,
    markNotificationRead,
    markAllNotificationsRead,
  } = backend;
  const data = {
    tasks,
    list,
    create,
    update,
    updateProfile,
    writeTimeBlock,
    markNotificationRead,
    markAllNotificationsRead,
  };
  const listeners = new Set<() => void>();
  let snapshot: PreviewSession = { status: 'signedOut' };
  function publish(session: PreviewSession) {
    snapshot = session;
    for (const listener of listeners) listener();
    return session;
  }

  // Serialize token rotation, callback consumption and logout. A late response
  // must never restore a session after signOut has completed.
  let pending = Promise.resolve();
  function serial<T>(run: () => Promise<T>) {
    const next = pending.then(run);
    pending = next.then(
      () => {},
      () => {}
    );
    return next;
  }

  async function authenticate(
    request: TempoClient['auth']['getCurrentUser'],
    previous?: string
  ) {
    client.setAccessToken(null);
    publish({ status: 'signedOut' });
    try {
      const { data: result, error } = await request();
      if (
        error ||
        !result ||
        typeof result !== 'object' ||
        !('accessToken' in result) ||
        typeof result.accessToken !== 'string' ||
        !result.accessToken
      ) {
        throw new Error('Session unavailable');
      }
      const refresh = 'refreshToken' in result ? result.refreshToken : previous;
      if (typeof refresh !== 'string' || !refresh)
        throw new Error('Missing refresh token');
      client.setAccessToken(result.accessToken);
      const account = await backend.account();
      if (
        'user' in result &&
        (!result.user ||
          typeof result.user !== 'object' ||
          !('id' in result.user) ||
          result.user.id !== account.user.id)
      ) {
        throw new Error('Session changed');
      }
      await storage.setItemAsync(refreshKey, refresh);
      return publish(
        account.access?.status === 'approved'
          ? { status: 'approved', account, data }
          : { status: 'restricted', account }
      );
    } catch (error) {
      client.setAccessToken(null);
      await storage.deleteItemAsync(refreshKey);
      throw error;
    }
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    restore: () =>
      serial(async () => {
        const refreshToken = await storage.getItemAsync(refreshKey);
        if (!refreshToken) {
          client.setAccessToken(null);
          return publish({ status: 'signedOut' });
        }
        return authenticate(
          () => client.auth.refreshSession({ refreshToken }),
          refreshToken
        );
      }),
    requestCode: (email: string) => serial(() => backend.requestCode(email)),
    verifyCode: (address: string, otp: string) =>
      serial(async () => {
        if (
          !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(address.trim()) ||
          !/^\d{6}$/.test(otp.trim())
        )
          throw new Error('Invalid code');
        await storage.deleteItemAsync(verifierKey);
        return authenticate(() =>
          client.auth.verifyOtp({
            email: address.trim().toLowerCase(),
            otp: otp.trim(),
          })
        );
      }),
    googleIdToken: (token: string) =>
      serial(async () => {
        if (!token.trim()) throw new Error('Missing Google ID token');
        await storage.deleteItemAsync(verifierKey);
        return authenticate(() =>
          client.auth.signInWithIdToken({ provider: 'google', token })
        );
      }),
    startGoogle: () =>
      serial(async () => {
        await storage.deleteItemAsync(verifierKey);
        const { url, codeVerifier } = await backend.startGoogle();
        if (!codeVerifier) throw new Error('Missing PKCE verifier');
        await storage.setItemAsync(
          verifierKey,
          JSON.stringify({ codeVerifier, expires: Date.now() + 600000 })
        );
        return url;
      }),
    finishGoogle: (redirect: string) =>
      serial(async () => {
        const url = new URL(redirect);
        const codes = url.searchParams.getAll('insforge_code');
        if (
          redirect.split('?')[0] !== callback ||
          url.hash ||
          url.searchParams.has('error') ||
          codes.length !== 1 ||
          !codes[0]?.trim()
        )
          throw new Error('Invalid Google callback');
        const stored = await storage.getItemAsync(verifierKey);
        await storage.deleteItemAsync(verifierKey);
        const entry: unknown = stored && JSON.parse(stored);
        if (
          !entry ||
          typeof entry !== 'object' ||
          !('codeVerifier' in entry) ||
          !('expires' in entry) ||
          typeof entry.expires !== 'number' ||
          typeof entry.codeVerifier !== 'string' ||
          !entry.codeVerifier ||
          !Number.isFinite(entry.expires) ||
          entry.expires <= Date.now()
        )
          throw new Error('Expired Google login');
        const { codeVerifier } = entry;
        return authenticate(() =>
          client.auth.exchangeOAuthCode(codes[0], codeVerifier)
        );
      }),
    signOut: () =>
      serial(async () => {
        publish({ status: 'signedOut' });
        try {
          const results = await Promise.allSettled([
            storage.deleteItemAsync(refreshKey),
            storage.deleteItemAsync(verifierKey),
            backend.signOut(),
          ]);
          if (results.some((result) => result.status === 'rejected'))
            throw new Error('Sign out incomplete');
        } finally {
          client.setAccessToken(null);
        }
      }),
  };
}

type SessionController = Awaited<
  ReturnType<typeof createPreviewSessionProvider>
>;
const PreviewContext = createContext<SessionController | null>(null);

/** Mount one stable controller per Expo preview shell. */
export function PreviewSessionProvider({
  controller,
  children,
}: {
  controller: SessionController;
  children: ReactNode;
}) {
  useEffect(() => {
    // Ignore Strict Mode's discarded mount before consuming a refresh token.
    let active = true;
    void Promise.resolve().then(async () => {
      if (active && controller.getSnapshot().status === 'signedOut') {
        await controller.restore().catch(() => {
          // A failed restore leaves the gate closed and permits a fresh login.
        });
      }
    });
    return () => {
      active = false;
    };
  }, [controller]);
  return createElement(
    PreviewContext.Provider,
    { value: controller },
    children
  );
}

export function usePreviewSession() {
  const controller = useContext(PreviewContext);
  if (!controller) throw new Error('Missing PreviewSessionProvider');
  const session = useSyncExternalStore(
    controller.subscribe,
    controller.getSnapshot,
    controller.getSnapshot
  );
  return { session, controller };
}
