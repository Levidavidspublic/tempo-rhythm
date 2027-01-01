import { betaSignOutPath } from "../../surface";
import getInsforgeClient, { makeInsforgeSessionSource, SESSION_REQUEST_HEADER } from "../client";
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
  restore(expectedId?: string): Promise<
    | Exclude<Session, { status: "approved" }>
    | { status: "approved"; account: Account; client: Driver }
  >;
  signOut(): Promise<void>;
};
type Factory = (client: NonNullable<ReturnType<typeof getInsforgeClient>>) => Facade;

export async function restoreAccount(facade: Facade, verifiedId: string): Promise<Session> {
  const restored = await facade.restore(verifiedId);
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

export function browserAdapter(createTempoBackend: Factory) {
  const source = makeInsforgeSessionSource();
  const sdk = getInsforgeClient();
  const client = sdk && createTempoBackend(sdk);
  async function current() {
    if (!source || !client) return fail("unavailable");
    const { data } = await source.getCurrentUser();
    if (!data.user) return null;
    const user = await client.current();
    if (!user.emailVerified || data.user.id !== user.id) return fail("session");
    return user;
  }
  /** `seen` hears who is signed in before that person's data has loaded. */
  async function restore(seen?: (id: string) => void): Promise<Session> {
    if (!source || !client) return fail("unavailable");
    const { data } = await source.getCurrentUser();
    if (!data.user) return { status: "signedOut" };
    if (!data.user.id) return fail("session");
    seen?.(data.user.id);
    const restored = await restoreAccount(client, data.user.id);
    // The facade also returns signedOut for stale data requests. Only the
    // session endpoint can confirm that the browser session has ended.
    if (restored.status === "signedOut") return fail("unavailable");
    return restored;
  }
  return {
    ready: !!(client && source),
    async verify(owner: string) {
      if (!source) return fail("unavailable");
      const { data } = await source.getCurrentUser();
      return data.user?.id === owner;
    },
    current,
    restore,
    subscribe: (fn: () => void) => source?.subscribe(fn),
    async signOut() {
      // The server revokes the session and clears both cookies even if revocation fails.
      const response = await fetch(betaSignOutPath, {
        method: "POST",
        headers: { [SESSION_REQUEST_HEADER]: "1" },
        mode: "same-origin",
        redirect: "error",
      });
      if (response.status !== 204) fail("unconfirmed");
    },
  };
}
