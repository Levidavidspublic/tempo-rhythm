import {
  requestInsforgeOtp,
  signOutInsforge,
  verifyInsforgeOtp,
} from "@/app/sign-in/insforge-actions";
import getInsforgeClient, { makeInsforgeSessionSource } from "../client";
import { type Backend, fail, type Session } from "./contract";

type Factory = (client: NonNullable<ReturnType<typeof getInsforgeClient>>) => Backend;

// Supply createTempoBackend from @tempo/utils/src/tempo-backend here when published.
// An unwired live session must never open a practice account automatically.
export function browserAdapter(createTempoBackend?: Factory) {
  const source = makeInsforgeSessionSource();
  const sdk = getInsforgeClient();
  const client = sdk && createTempoBackend?.(sdk);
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
    const account = await client.account();
    if (account.user.id !== user.id || !account.user.emailVerified) return fail("session");
    if (account.access?.status !== "approved") return { status: "restricted", account };
    return { status: "approved", account, client };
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
    signOut: signOutInsforge,
  };
}
