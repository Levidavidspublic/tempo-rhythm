import {
  requestInsforgeOtp,
  signOutInsforge,
  verifyInsforgeOtp,
} from "@/app/sign-in/insforge-actions";
import getInsforgeClient, { makeInsforgeSessionSource } from "../client";
import {
  type Account,
  type Backend,
  type Creatable,
  type Fields,
  fail,
  type Input,
  type Resource,
  type Row,
  type Session,
  type Writable,
} from "./contract";

// Check the facade against each concrete resource. Its generic return type
// comes from schema inference, while this standalone web branch uses Fields[K].
type Overloads<T> = (T extends unknown ? (op: T) => void : never) extends (op: infer U) => void
  ? U
  : never;
type Driver = Omit<Backend, "list" | "create" | "update" | "account" | "current"> & {
  list: Overloads<{ [K in Resource]: (uid: string, key: K) => Promise<Row<K>[]> }[Resource]>;
  create: Overloads<
    { [K in Creatable]: (uid: string, key: K, input: Input<K>) => Promise<string> }[Creatable]
  >;
  update: Overloads<
    {
      [K in Writable]: (
        uid: string,
        key: K,
        id: string,
        patch: Partial<Fields[K]>
      ) => Promise<string>;
    }[Writable]
  >;
};
type Facade = Pick<Backend, "current" | "account"> & {
  restore(): Promise<
    | Exclude<Session, { status: "approved" }>
    | { status: "approved"; account: Account; client: Driver }
  >;
  signOut(): Promise<void>;
};
type Factory = (client: NonNullable<ReturnType<typeof getInsforgeClient>>) => Facade;

export async function restoreAccount(facade: Facade, verifiedId: string): Promise<Session> {
  const restored = await facade.restore();
  if (restored.status === "signedOut") return restored;
  const { account } = restored;
  if (account.user.id !== verifiedId || account.user.emailVerified !== true) fail("session");
  if (restored.status === "restricted" || account.access?.status !== "approved")
    return { status: "restricted", account: { ...account, premium: false, profile: null } };
  return {
    status: "approved",
    account,
    client: {
      ...(restored.client as Omit<Backend, "account" | "current">),
      current: facade.current,
      account: facade.account,
    },
  };
}

// Supply createTempoBackend from @tempo/utils/src/tempo-backend here when published.
// An unwired live session must never open a practice account automatically.
export function browserAdapter(createTempoBackend?: Factory) {
  const source = makeInsforgeSessionSource();
  const sdk = getInsforgeClient();
  let client = sdk && createTempoBackend?.(sdk);
  async function current() {
    if (!source || !client) return fail("unavailable");
    const { data } = await source.getCurrentUser();
    if (!data.user) return null;
    const user = await client.current();
    if (!user.emailVerified || data.user.id !== user.id) return fail("session");
    return user;
  }
  async function restore(): Promise<Session> {
    const user = await current();
    if (!user) return { status: "signedOut" };
    if (!client) return fail("unavailable");
    return restoreAccount(client, user.id);
  }
  return {
    ready: !!(client && source),
    current,
    restore,
    subscribe: (fn: () => void) => source?.subscribe(fn),
    async requestCode(email: string) {
      if (!client) return fail("unavailable");
      const result = await requestInsforgeOtp(email.trim().toLowerCase());
      if (result.status !== "requested") fail(result.status);
    },
    async verifyCode(email: string, code: string) {
      if (!client) return fail("unavailable");
      const result = await verifyInsforgeOtp(email.trim().toLowerCase(), code);
      if (result.status !== "verified") fail(result.status);
      return (await current()) ?? fail("session");
    },
    async signOut() {
      const departing = client;
      client = undefined;
      try {
        await departing?.signOut();
      } finally {
        await signOutInsforge();
        client = sdk && createTempoBackend?.(sdk);
      }
    },
  };
}
