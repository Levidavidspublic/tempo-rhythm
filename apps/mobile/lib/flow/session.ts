import {
  type Account,
  type Adapter,
  type Creatable,
  type Data,
  type Editable,
  errorCode,
  type Fields,
  fail,
  type Insert,
  isId,
  type Resource,
  type Row,
  type Session,
  type User,
} from './types';

type Tokens = {
  accessToken: string;
  refreshToken?: string;
  user?: { id: string };
};
type TokenResponse = { data: Tokens | null; error: unknown };
type Sdk = {
  setAccessToken(token: string | null): void;
  getHttpClient(): { baseUrl: string };
  auth: {
    refreshSession(input: { refreshToken: string }): Promise<TokenResponse>;
    verifyOtp(input: { email: string; otp: string }): Promise<TokenResponse>;
  };
};
// Match each resource independently. The shared client infers its generic
// projections from Zod, while the unlinked Expo branch uses plain TS fields.
type Overloads<U> = (U extends unknown ? (value: U) => void : never) extends (
  arg: infer F
) => void
  ? F
  : never;
type Facade = Omit<Data, 'list' | 'create' | 'update'> & {
  list: Overloads<
    { [K in Resource]: (uid: string, key: K) => Promise<Row<K>[]> }[Resource]
  >;
  create: Overloads<
    {
      [K in Creatable]: (
        uid: string,
        key: K,
        fields: Insert<K>
      ) => Promise<string>;
    }[Creatable]
  >;
  update: Overloads<
    {
      [K in Editable]: (
        uid: string,
        key: K,
        id: string,
        patch: Partial<Fields[K]>
      ) => Promise<string>;
    }[Editable]
  >;
  account(): Promise<Account>;
  requestCode(email: string): Promise<void>;
  current(): Promise<User>;
  signOut(): Promise<void>;
};
type Store = Pick<
  typeof import('expo-secure-store'),
  'getItemAsync' | 'setItemAsync' | 'deleteItemAsync'
>;
export function resolveAccount(account: Account, data: Data): Session {
  if (!account.user?.emailVerified || !isId(account.user.id)) fail('session');
  return account.access?.status === 'approved'
    ? { status: 'approved', account, data }
    : { status: 'restricted', account };
}
export function normalize(email: string) {
  const address = email.trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(address) || address.length > 254)
    fail('invalid-email');
  return address;
}
// Based on #2267. Inject the SDK and shared createTempoBackend when both ship.
// No credentials, callback URLs or hostnames come from navigation.
export async function previewAdapter<T extends Sdk>(options: {
  profile: 'preview';
  previewOrigin: string;
  createClient(config: {
    baseUrl: string;
    isServerMode: true;
    detectOAuthCallback: false;
    retryCount: 0;
  }): T;
  createTempoBackend(client: T): Facade;
  storage?: Store;
}): Promise<Adapter> {
  const { profile, previewOrigin, createClient, createTempoBackend } = options;
  if (
    profile !== 'preview' ||
    !/^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.insforge\.app$/.test(previewOrigin) ||
    new URL(previewOrigin).hostname.split('.')[0] === '2idj6qn3'
  )
    fail('forbidden');
  const store = options.storage ?? (await import('expo-secure-store'));
  const key = 'tempo.preview.' + new URL(previewOrigin).hostname + '.refresh';
  const client = createClient({
    baseUrl: previewOrigin,
    isServerMode: true,
    detectOAuthCallback: false,
    retryCount: 0,
  });
  if (client.getHttpClient().baseUrl !== previewOrigin) fail('forbidden');
  let backend = createTempoBackend(client);
  let pending = Promise.resolve();
  function serial<R>(action: () => Promise<R>) {
    const result = pending.then(action);
    pending = result.then(
      () => {},
      () => {}
    );
    return result;
  }
  async function authenticate(
    response: TokenResponse,
    previous?: string,
    address?: string
  ) {
    const { data, error } = response;
    if (error) {
      const code = errorCode(error);
      if (
        typeof error === 'object' &&
        'statusCode' in error &&
        error.statusCode === 401
      )
        fail(previous ? 'session' : 'invalid-code');
      fail(code);
    }
    const refresh = data?.refreshToken ?? previous;
    if (!data?.accessToken || !refresh) fail('unavailable');
    client.setAccessToken(data.accessToken);
    try {
      const user = await backend.current();
      if (
        !user.emailVerified ||
        (address !== undefined && address !== user.email) ||
        !isId(user.id) ||
        (data.user && user.id !== data.user.id)
      )
        fail('session');
      await store.setItemAsync(key, refresh);
      return user;
    } catch (e) {
      client.setAccessToken(null);
      throw e;
    }
  }
  return {
    get data() {
      return backend;
    },
    account: () => backend.account(),
    restore: () =>
      serial(async () => {
        const refreshToken = await store.getItemAsync(key);
        client.setAccessToken(null);
        if (!refreshToken) return { status: 'signedOut' } as const;
        try {
          const user = await authenticate(
            await client.auth.refreshSession({ refreshToken }),
            refreshToken
          );
          const account = await backend.account();
          if (user.id !== account.user.id) fail('session');
          return resolveAccount(account, backend);
        } catch (e) {
          client.setAccessToken(null);
          if (!['session', 'expired'].includes(errorCode(e))) throw e;
          await store.deleteItemAsync(key);
          return { status: 'signedOut' } as const;
        }
      }),
    requestCode: (email) => serial(() => backend.requestCode(normalize(email))),
    verifyCode: (email, otp) =>
      serial(async () => {
        if (!/^\d{6}$/.test(otp)) fail('invalid-code');
        return authenticate(
          await client.auth.verifyOtp({ email: normalize(email), otp }),
          undefined,
          normalize(email)
        );
      }),
    signOut: () =>
      serial(async () => {
        try {
          const results = await Promise.allSettled([
            store.deleteItemAsync(key),
            backend.signOut(),
          ]);
          if (results.some((r) => r.status === 'rejected')) fail('unconfirmed');
        } finally {
          client.setAccessToken(null);
          backend = createTempoBackend(client);
        }
      }),
  };
}
