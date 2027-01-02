import { createClient } from "@insforge/sdk";
import { signIn, tasksFor, todayThree, type Task } from "../../packages/core";
import { createTempoBackend, type Session } from "../../packages/utils/src/tempo-backend";
import type { Phone } from "./session";

// The device supplies a local address, never an account ID or a service credential.
export function connect(baseUrl: string): Phone {
  const sdk = createClient({
    // Server mode skips the SDK’s in-memory user, so restore would lose a valid login.
    baseUrl, retryCount: 0,
    auth: { detectOAuthCallback: false },
    fetch: Object.assign((url: Parameters<typeof fetch>[0], init?: RequestInit) =>
      fetch(url, { ...init, credentials: "omit" }), fetch),
  });
  const backend = createTempoBackend({
    database: sdk.database,
    getHttpClient: () => sdk.getHttpClient(),
    auth: {
      async getCurrentUser() {
        const cached = await sdk.auth.getCurrentUser();
        if (cached.data?.user) await sdk.getHttpClient().getValidAccessToken();
        return cached;
      },
      signInWithOtp: input => sdk.auth.signInWithOtp(input),
      verifyOtp: input => sdk.auth.verifyOtp(input),
      signOut: () => sdk.auth.signOut(),
    },
  });
  const auth = signIn({
    async requestInsforgeOtp(email) {
      await backend.requestCode(email);
      return { status: "requested" };
    },
    async verifyInsforgeOtp(email, code) {
      await backend.verifyCode(email, code);
      return { status: "verified" };
    },
  });
  let active: Session = { status: "signedOut" };
  let shown: Task[] = [];
  let previousDay = "";
  return {
    async request(email) {
      await auth.requestCode(email);
    },
    async verify(email, code) {
      await auth.verifyCode(email, code);
      active = await backend.restore();
      if (active.status === "signedOut") throw Error();
      if (active.status === "restricted") return false;
      const profile = active.account.profile;
      return profile?.onboardedAt ? true : { name: profile?.name ?? "" };
    },
    async start(name) {
      if (active.status !== "approved" || !name.trim()) throw Error();
      const { client, account } = active;
      const profile = await client.updateProfile(account.user.id, {
        name: name.trim(), onboardedAt: Date.now(),
      });
      if (!profile.onboardedAt) throw Error();
      active = { ...active, account: { ...account, profile } };
    },
    async today() {
      if (active.status !== "approved" || !active.account.profile?.onboardedAt) throw Error();
      const { client, account: { user: { id } } } = active;
      const [prefs, plans, tasks] = await Promise.all([
        client.list(id, "user_preferences"), client.list(id, "day_plans"), tasksFor(active).list(),
      ]);
      const formatter = new Intl.DateTimeFormat("sv-SE", {
        timeZone: prefs[0]?.timeZone, year: "numeric", month: "2-digit", day: "2-digit",
      });
      const date = (ms: number) => formatter.format(ms);
      const day = date(Date.now());
      const plan = plans.find((item) => item.localDate === day);
      shown = todayThree({ tasks, day, date, top: plan?.topTaskIds ?? [],
        kept: day === previousDay ? shown.map((item) => item._id) : [] });
      previousDay = day;
      return shown.map(({ _id, title, status }) => ({ id: _id, title, done: status === "done" }));
    },
    async tick(id, done) {
      const row = shown.find((task) => task._id === id);
      if (!row || (row.status === "done") === done) throw Error();
      await tasksFor(active).tick(row, Date.now());
    },
    async signOut() {
      active = { status: "signedOut" };
      shown = [];
      await backend.signOut();
    },
  };
}
