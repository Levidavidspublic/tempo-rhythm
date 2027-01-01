import { stopPartners } from "../../../parts/rooms/partners";
import type { EarlierPort } from "../../../parts/rooms/earlier";
import type { NextRequest } from "next/server";
import { isAgent, readBetaIdentity } from "../../../access/session";
import { betaAccess } from "../../../insforge/beta-admission";
import { type Book, example, RoomNotice } from "../../../parts/rooms/policy";
import { session, type Store } from "../../../parts/rooms/session";
import { readWords, takesWords } from "../../help-door";
import { reply, rpc } from "../connect";
import { liveJobs, needsYouList } from "../rooms";

type Profile = {
  id: string;
  provider: string;
  name: string;
  tested: boolean;
  paused: boolean;
  daily: number;
  monthly: number;
  today: number;
  month: number;
};
export async function accounts(u: string, db = rpc): Promise<Book | null> {
  if (process.env.NEXT_PUBLIC_TEMPO_PART_ACCOUNTS !== "1") return null;
  const data = await db("part_accounts", { u, op: "read", a: {} });
  if (data.error || ![0, 20, 50].includes(data.plan as number) || !Array.isArray(data.accounts))
    throw Error("Account information unavailable");
  const profiles = data.accounts as Profile[];
  return {
    plan: data.plan === 50 ? 50 : 0,
    accounts: [
      ...example.accounts,
      ...profiles.map((a) => ({
        id: a.id,
        provider: a.provider,
        name: a.name,
        ready: a.tested && !a.paused,
        last: null,
        remaining: Math.min(a.daily - a.today, a.monthly - a.month),
      })),
    ],
  };
}
const store: Store = async (u, expected, next_body) =>
  (await rpc("life_rooms_state", { u, expected, next_body })) as Awaited<ReturnType<Store>>;
async function answerRooms(request: NextRequest) {
  const h = request.headers;
  if (
    h.get("x-tempo-session") !== "1" ||
    h.get("sec-fetch-site") === "cross-site" ||
    !h.get("content-type")?.startsWith("application/json") ||
    h.has("authorization")
  )
    return reply({}, 403);
  try {
    const identity = await readBetaIdentity(request);
    if (!identity || isAgent(identity) || betaAccess(identity) !== "approved")
      return reply({}, 403);
    const u = identity.user.id;
    const raw = await readWords(request, 32000);
    if (!raw) return reply({}, 413);
    const c = JSON.parse(raw);
    if (
      !c ||
      typeof c.op !== "string" ||
      ["user", "person", "owner", "u", "role", "sender"].some((k) => k in c)
    )
      return reply({}, 400);
    const stopping = c.op === "stop" || c.op === "stopAll";
    // Only a confirmed plan may trigger the downgrade path in session().
    // A failed lookup exits through the 503 handler before any state is touched.
    const book = stopping ? { plan: 0, accounts: [] } : await accounts(u);
    const port: EarlierPort = {
      async list() {
        const [jobs, talk] = await Promise.all([
          rpc("flow_jobs", { u, op: "list", a: {} }),
          rpc("chat_thread", { u, op: "list", a: {} }),
        ]);
        return [
          ...(jobs.runs as { id: string; goal: string }[]).map((x) => ({
            kind: "Tasks" as const,
            id: x.id,
            text: x.goal,
          })),
          ...(talk.chats as { id: string; title: string }[]).map((x) => ({
            kind: "Talk" as const,
            id: x.id,
            text: x.title,
          })),
        ];
      },
    };
    if (c.op === "earlier")
      return book?.plan === 50 ? reply({ rows: await port.list() }) : reply({}, 403);
    const view = await session(store, u, book, c, Date.now(), port);
    if (c.op === "stopAll") {
      const stopped = await stopPartners({
        async accounts() {
          if (process.env.NEXT_PUBLIC_TEMPO_PART_ACCOUNTS !== "1") return false;
          const out = await rpc("part_accounts", { u, op: "stop", a: {} });
          return !out.error && Array.isArray(out.jobs) && out.jobs.length === 0;
        },
        async crew() {
          if (process.env.NEXT_PUBLIC_TEMPO_CREW !== "1") return false;
          await rpc("crew", { u, h: null, op: "stopAll", a: { op: "stopAll" } });
          // A receipt cannot prove a program on another computer has stopped.
          return false;
        },
      });
      return reply({ ...view, existing: [], stopped });
    }
    const list = stopping
      ? { items: [], jobsError: false }
      : await needsYouList(u, { db: rpc, jobs: liveJobs(rpc) }).catch(() => ({
          items: [],
          jobsError: true,
        }));
    return reply({
      ...view,
      existing: list.items,
      unavailable: list.jobsError,
    });
  } catch (error) {
    if (error instanceof RoomNotice) return reply({ error: error.message }, 409);
    return reply({}, 503);
  }
}
export const rooms = takesWords(answerRooms);
