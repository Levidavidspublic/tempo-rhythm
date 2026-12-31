import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import { seal, open, serverKey } from "../../../ai/byok";
import { validDay } from "../../../insforge/flow/dates";
import { download } from "../../../parts/calendars/download";
import { publish, importCalendar } from "../../../parts/calendars/ical";
import {
  colours,
  initial,
  type Change,
  type Feed,
  type Rest,
  type Label,
} from "../../../parts/calendars/model";
import { readWords, takesWords } from "../../help-door";
import type { Rpc } from "../connect";

type Stored = Feed & { cipher: string };
type Settings = { feeds: Stored[]; rest: Rest[]; travel: number; pause: number };
// Keep only the previous edit. Never roll back later refreshes or a revoked share.
type State = Settings & { undo?: Settings };
type Input = { owner: string; revision: number; zone: string; change: Change };
const digest = (token: string) => createHash("sha256").update(token).digest("hex");
const headers = {
  "cache-control": "private, no-store",
  "referrer-policy": "no-referrer",
  "x-content-type-options": "nosniff",
};
const answer = (data: unknown, status = 200) => Response.json(data, { headers, status });
function name(value: string) {
  if (typeof value !== "string" || !value.trim() || value.length > 100) throw Error("Name");
  return value;
}
function label(value: Label) {
  if (!colours.includes(value.colour)) throw Error("Colour");
  return { name: name(value.name), colour: value.colour };
}
function minutes(n: number) {
  if (!Number.isInteger(n) || n < 0 || n > 240) throw Error("Minutes");
  return n;
}
async function answerCalendar(
  request: Request,
  db: Rpc,
  identify: () => Promise<string | null>,
  load = download,
  key = () => serverKey(process.env)
) {
  try {
    if (request.method === "GET") {
      const token = new URL(request.url).searchParams.get("key");
      if (!token || !/^[a-f0-9]{64}$/.test(token)) return answer({}, 404);
      const result = await db("part_calendars_op", {
        op: "publish",
        u: null,
        a: { hash: digest(token) },
      });
      if (!Array.isArray(result.events)) return answer({}, 404);
      return new Response(publish(result.events), {
        headers: { ...headers, "content-type": "text/calendar; charset=utf-8" },
      });
    }
    if (
      request.method !== "POST" ||
      request.headers.get("x-tempo-session") !== "1" ||
      request.headers.get("sec-fetch-site") === "cross-site" ||
      !request.headers.get("content-type")?.startsWith("application/json")
    )
      return answer({}, 403);
    const u = await identify();
    if (!u) return answer({}, 403);
    const raw = await readWords(request, 8192);
    if (!raw) return answer({}, 413);
    const { owner, zone, revision, change: c } = JSON.parse(raw) as Input;
    if (u !== owner) return answer({}, 403);
    if (typeof zone !== "string" || zone.length > 100) return answer({}, 400);
    new Intl.DateTimeFormat("en", { timeZone: zone });
    const result = await db("part_calendars_op", { u, op: "read", a: {} });
    if (result.denied) return answer({}, 403);
    if (c.op !== "read" && result.revision !== revision) return answer({}, 409);
    let hash = result.hash,
      token: string | undefined;
    const { undo, ...before } = (result.settings ?? {
      feeds: [],
      rest: [],
      travel: 0,
      pause: 0,
    }) as State;
    let state: State = { ...structuredClone(before), undo };
    if (["add", "remove", "rename", "rest", "padding"].includes(c.op)) state.undo = before;
    switch (c.op) {
      case "add": {
        if (state.feeds.length >= 6 || typeof c.address !== "string" || c.address.length > 2048)
          return answer({}, 400);
        const id = randomUUID(),
          fields = label(c.label);
        const cipher = await seal(await key(), u, id, c.address);
        const refreshed = Date.now();
        const result = importCalendar(await load(c.address), zone, refreshed);
        state.feeds.push({ ...fields, cipher, id, ...result, zone, refreshed, broken: false });
        break;
      }
      case "refresh": {
        const secret = await key();
        await Promise.all(
          state.feeds.map(async (f) => {
            try {
              const data = await load(await open(secret, u, f.id, f.cipher));
              const refreshed = Date.now();
              Object.assign(f, {
                ...importCalendar(data, zone, refreshed),
                zone,
                refreshed,
                broken: false,
              });
            } catch {
              f.broken = true;
            }
          })
        );
        break;
      }
      case "rename": {
        const f = state.feeds.find((i) => i.id === c.id);
        if (!f) return answer({}, 409);
        Object.assign(f, label(c.label));
        break;
      }
      case "remove":
        state.feeds = state.feeds.filter((f) => f.id !== c.id);
        state.rest = state.rest.filter((r) => r.id !== c.id);
        break;
      case "padding":
        state.travel = minutes(c.travel);
        state.pause = minutes(c.pause);
        break;
      case "rest": {
        const { day, start, end, weekly } = c.period;
        if (
          state.rest.length >= 100 ||
          typeof day !== "string" ||
          !validDay(day) ||
          typeof weekly !== "boolean" ||
          ![start, end].every((t) => typeof t === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(t))
        )
          return answer({}, 400);
        state.rest.push({ id: randomUUID(), name: name(c.period.name), day, start, end, weekly });
        break;
      }
      case "undo": {
        if (!undo) return answer({}, 409);
        state = {
          ...undo,
          feeds: undo.feeds.map((previous) => {
            const fresh = before.feeds.find((f) => f.id === previous.id);
            return fresh ? { ...fresh, name: previous.name, colour: previous.colour } : previous;
          }),
        };
        break;
      }
      case "share":
        token = randomBytes(32).toString("hex");
        hash = digest(token);
        break;
      case "stop":
        hash = null;
        break;
      case "read":
        break;
      default:
        return answer({}, 400);
    }
    const saved =
      c.op === "read"
        ? result
        : await db("part_calendars_op", { u, op: "save", a: { revision, hash, settings: state } });
    if (saved.denied) return answer({}, 403);
    if (saved.stale) return answer({}, 409);
    const feeds = state.feeds.map(({ id, name, colour, entries, refreshed, zone, broken, partial }) => ({
      id,
      name,
      colour,
      entries,
      refreshed,
      zone,
      broken,
      partial,
    }));
    return answer({
      ...initial,
      revision: saved.revision,
      feeds,
      rest: state.rest,
      travel: state.travel,
      pause: state.pause,
      sharing: !!hash,
      token,
      undo: !!state.undo,
    });
  } catch {
    return answer({}, 422);
  }
}
export const serveCalendar = takesWords(answerCalendar);

export async function calendars(request: NextRequest) {
  const { rpc, owner } = await import("../connect");
  return serveCalendar(request, rpc, () => owner(request));
}
