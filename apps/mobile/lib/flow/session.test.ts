import { expect, test } from 'bun:test';
import { practice } from './practice';
import { normalize, previewAdapter, resolveAccount } from './session';
import { fail, uuid } from './types';

async function fixture() {
  const memory = practice();
  const account = await memory.account();
  const cache = new Map<string, string>();
  const calls: string[] = [];
  const state = {
    error: null as unknown,
    unavailable: false,
    changed: false,
    revoke: false,
    active: false,
  };
  const provider = await previewAdapter({
    profile: 'preview',
    previewOrigin: 'https://example.us.insforge.app',
    storage: {
      getItemAsync: async (key) => cache.get(key) ?? null,
      setItemAsync: async (key, value) => {
        cache.set(key, value);
      },
      deleteItemAsync: async (key) => {
        cache.delete(key);
      },
    },
    createClient: ({ baseUrl }) => ({
      getHttpClient: () => ({ baseUrl }),
      setAccessToken(value: string | null) {
        state.active = !!value;
      },
      auth: {
        async verifyOtp({ email }) {
          calls.push(email);
          return {
            data: {
              accessToken: uuid(),
              refreshToken: uuid(),
              user: { id: account.user.id },
            },
            error: state.error,
          };
        },
        async refreshSession() {
          if (state.unavailable) fail('unavailable');
          return {
            data: { accessToken: uuid(), refreshToken: uuid() },
            error: state.error,
          };
        },
      },
    }),
    createTempoBackend: () => ({
      ...memory.data,
      async current() {
        if (!state.active) fail('session');
        return account.user;
      },
      async requestCode(email) {
        calls.push(email);
      },
      async signOut() {
        if (state.revoke) fail('unconfirmed');
      },
      async account() {
        return state.changed
          ? { ...account, user: { ...account.user, id: uuid() } }
          : account;
      },
    }),
  });
  return { provider, state, calls, cache, account };
}
test('OTP validation and normalization, origin-scoped storage, rotation and local logout', async () => {
  const { provider, state, cache, calls } = await fixture();
  const email = ' Practice@EXAMPLE.INVALID ';
  expect(normalize(email)).toBe('practice@example.invalid');
  expect(await provider.restore()).toEqual({ status: 'signedOut' });
  await provider.requestCode(email);
  await expect(provider.verifyCode(email, 'abcdef')).rejects.toMatchObject({
    code: 'invalid-code',
  });
  await provider.verifyCode(email, '123456');
  expect(calls).toEqual([
    'practice@example.invalid',
    'practice@example.invalid',
  ]);
  const key = 'tempo.preview.example.us.insforge.app.refresh';
  expect([...cache.keys()]).toEqual([key]);
  const first = cache.get(key);
  expect((await provider.restore()).status).toBe('approved');
  expect(cache.get(key)).not.toBe(first);
  state.revoke = true;
  await expect(provider.signOut()).rejects.toMatchObject({
    code: 'unconfirmed',
  });
  expect(state.active).toBe(false);
  expect(cache.size).toBe(0);
});
test('offline restore retains refresh material, expired restore clears it', async () => {
  const { provider, state, cache, account } = await fixture();
  await provider.verifyCode(account.user.email, '123456');
  state.unavailable = true;
  await expect(provider.restore()).rejects.toMatchObject({
    code: 'unavailable',
  });
  expect(cache.size).toBe(1);
  state.unavailable = false;
  state.error = { statusCode: 401 };
  expect((await provider.restore()).status).toBe('signedOut');
  expect(cache.size).toBe(0);
});
test('pending, revoked, missing and changed account never publish data', async () => {
  const { provider, state, account } = await fixture();
  await provider.verifyCode(account.user.email, '123456');
  for (const access of [
    null,
    { ...account.access!, status: 'pending' as const },
    { ...account.access!, status: 'revoked' as const },
  ]) {
    account.access = access;
    const session = await provider.restore();
    expect(session.status).toBe('restricted');
    expect('data' in session).toBe(false);
  }
  state.changed = true;
  expect((await provider.restore()).status).toBe('signedOut');
  expect(() =>
    resolveAccount(
      { ...account, user: { ...account.user, id: 'bad' } },
      provider.data
    )
  ).toThrow();
});
test('a verified address has to match the requested address', async () => {
  const { provider, cache } = await fixture();
  await expect(
    provider.verifyCode('other@example.invalid', '123456')
  ).rejects.toMatchObject({ code: 'session' });
  expect(cache.size).toBe(0);
});
