import { createServerClient } from "@insforge/sdk/ssr";
import { createHash } from "node:crypto";
import { findDanger } from "../../../ai/help-scan";
import { selfHarmByLine } from "../../../ai/self-harm";
import { doseTalk, isMedicineTask } from "../../../ai/dose";
import { fail, validId } from "../../../insforge/flow/contract";
import { calendar, clock, shift, validDay, week as startOfWeek } from "../../../insforge/flow/dates";
import { type AreaCall, type AreaHandler, flowSql } from "./proposals";

type Allocation = { date: string; title: string; startMinute: number; durationMinutes: number };
export type WeekPreview = { reviewId?: string; weekStart: string; timeZone: string; allocations: Allocation[] };
type Slot = Allocation & { id: string; startsAtMs: number; endsAtMs: number };
type Block = Pick<Slot, "title" | "id" | "startsAtMs" | "endsAtMs"> & { version: number; status: string; bufferMinutes: number };
type Busy =
  | { startDate: string; endDate: string; startsAtMs: null; endsAtMs: null }
  | { startDate: null; endDate: null; startsAtMs: number; endsAtMs: number | null };
type Range = { blocks: Block[]; events: Busy[] };

const buffer = 5 * 60000; // time_blocks.buffer_minutes defaults to five.

// A new review ID lets the same time be chosen again after undo. Retries keep the ID.
function blockId(u: string, reviewId: string | undefined, start: number, end: number, title: string, attempt = 0) {
  const identity = JSON.stringify([u, "week", reviewId, start, end, title, ...(attempt ? [attempt] : [])]);
  const hex = createHash("sha256").update(identity).digest("hex");
  return [hex.slice(0, 8), hex.slice(8, 12), "8" + hex.slice(13, 16), "a" + hex.slice(17, 20), hex.slice(20, 32)].join("-");
}

function slots(u: string, preview: WeekPreview) {
  const { weekStart, timeZone, allocations } = preview;
  if (preview.reviewId !== undefined && (typeof preview.reviewId !== "string" || !validId(preview.reviewId))) fail("validation");
  if (typeof weekStart !== "string" || !validDay(weekStart) ||
      typeof timeZone !== "string" || !timeZone || timeZone.length > 100 ||
      !Array.isArray(allocations) || !allocations.length || allocations.length > 21) fail("validation");
  const cal = calendar(timeZone);
  const end = shift(weekStart, 7);
  const result: Slot[] = [];
  for (const item of allocations) {
    if (!item || typeof item !== "object") fail("validation");
    const { date, title, startMinute, durationMinutes } = item;
    if (typeof date !== "string" || !validDay(date) || date < weekStart || date >= end ||
        typeof title !== "string" || !title.trim() || title.length > 200 || /[\r\n\0]/.test(title) ||
        selfHarmByLine(title) !== null || doseTalk(title) === "emergency" || isMedicineTask(title) ||
        !Number.isInteger(startMinute) || startMinute < 0 || startMinute >= 1440 ||
        !Number.isInteger(durationMinutes) || durationMinutes < 5 || durationMinutes > 720 ||
        result.filter(b => b.date === date).length >= 3) fail("validation");
    const startsAtMs = cal.at(date, clock(startMinute));
    const endsAtMs = startsAtMs + durationMinutes * 60000;
    if (endsAtMs > cal.startOfDay(shift(date, 1))) fail("validation");
    if (result.some(b => startsAtMs < b.endsAtMs + buffer && endsAtMs + buffer > b.startsAtMs)) fail("conflict");
    const id = blockId(u, preview.reviewId, startsAtMs, endsAtMs, title.trim());
    result.push({ id, date, title: title.trim(), startMinute, durationMinutes, startsAtMs, endsAtMs });
  }
  return result;
}

function check(range: Range, plan: Slot[]) {
  const versions: Record<string, number> = {};
  for (const slot of plan) {
    const { id, date, startsAtMs: start, endsAtMs: end } = slot;
    for (const b of range.blocks) {
      if (b.id === id) {
        if (b.title !== slot.title || b.startsAtMs !== start || b.endsAtMs !== end || b.status !== "planned")
          fail("stale");
        versions[id] = b.version;
      } else if (b.status !== "skipped" && b.startsAtMs < end + buffer && b.endsAtMs + b.bufferMinutes * 60000 > start)
        fail("conflict");
    }
    for (const e of range.events) {
      if (e.startDate !== null ? e.startDate <= date && date < e.endDate :
          e.startsAtMs < end + buffer && (e.endsAtMs ?? e.startsAtMs + 1) > start) fail("conflict");
    }
  }
  return versions;
}

type Planner = {
  zone: string;
  startsOn: number;
  read: (first: string) => Promise<Range>;
  removed: (id: string) => Promise<boolean>;
  write: (id: string, args: Record<string, unknown>) => Promise<void>;
};

async function signedInPlanner({ request, db, u }: AreaCall): Promise<Planner> {
  // Write as the signed-in person. The service RPC is only used for calendar reads.
  const baseUrl = process.env.NEXT_PUBLIC_INSFORGE_URL;
  const anonKey = process.env.NEXT_PUBLIC_INSFORGE_ANON_KEY;
  if (!request || !baseUrl || !anonKey || new URL(baseUrl).protocol !== "https:") fail("unavailable");
  const { database } = createServerClient({
    baseUrl, anonKey, cookies: request.cookies, retryCount: 0, timeout: 10000,
    fetch: Object.assign((url: Parameters<typeof fetch>[0], init?: RequestInit) =>
      fetch(url, { ...init, redirect: "error", cache: "no-store" }), { preconnect: fetch.preconnect }),
  });
  const { data, error } = await database.from("user_preferences").select("time_zone,week_starts_on")
    .eq("user_id", u).is("deleted_at", null);
  if (error || !data) fail("unavailable");
  const zone = data[0]?.time_zone ?? request.headers.get("x-tempo-zone") ?? "UTC";
  return {
    zone,
    startsOn: data[0]?.week_starts_on ?? 1,
    async read(first) {
      return await flowSql(db, "flow_today", u, "range", {
        from: shift(first, -1), to: shift(first, 7), browserZone: zone,
      }) as Range;
    },
    async removed(id) {
      const result = await database.from("time_blocks").select("deleted_at").eq("user_id", u).eq("id", id);
      if (result.error || !result.data) fail("unavailable");
      return result.data[0]?.deleted_at != null;
    },
    async write(id, args) {
      const out = await database.rpc("flow_write_time_block", { p_id: id, ...args });
      if (out.error || out.data !== id) fail("unconfirmed");
    },
  };
}

export const week: AreaHandler = call => saveWeek(call, signedInPlanner);

export async function saveWeek(call: AreaCall, connect: (call: AreaCall) => Promise<Planner>) {
  const { u, op, input } = call;
  if (op !== "apply" && op !== "undo") fail("validation");
  const preview = input.preview as WeekPreview;
  if (Array.isArray(preview?.allocations)) {
    for (const item of preview.allocations) {
      if (typeof item?.title !== "string") continue;
      const danger = findDanger(item.title);
      if (danger?.line) return { help: danger.line };
    }
  }
  if (input.approved !== true) fail("approval");
  if (!preview || typeof preview !== "object") fail("validation");
  let plan: Slot[];
  try {
    plan = slots(u, preview);
  } catch (error) {
    if (error instanceof RangeError) fail("validation");
    throw error;
  }

  const planner = await connect(call);
  const { weekStart, timeZone } = preview;
  if (planner.zone !== timeZone ||
      weekStart !== shift(startOfWeek(calendar(timeZone).date(), planner.startsOn), 7)) fail("stale");

  const read = () => planner.read(weekStart);
  const { write } = planner;
  const remove = (id: string, version: number) =>
    write(id, { p_action: "remove", p_expected_updated_at: version });
  const before = await read();
  const undoVersions = op === "undo" ? input.versions as Record<string, number> : undefined;
  // Removal reserves the ID. Advance only past confirmed removals, never on a
  // failed write or a missing reply. Concurrent retries choose the same next ID.
  await Promise.all(plan.map(async slot => {
    let attempt = 0;
    while (!before.blocks.some(b => b.id === slot.id) && !Number.isSafeInteger(undoVersions?.[slot.id]) &&
           await planner.removed(slot.id)) {
      slot.id = blockId(u, preview.reviewId, slot.startsAtMs, slot.endsAtMs, slot.title, ++attempt);
    }
  }));
  if (op === "undo") {
    const versions = undoVersions;
    const saved = before.blocks.filter(b => plan.some(s => s.id === b.id));
    if (!versions || plan.some(s => !Number.isSafeInteger(versions[s.id])) ||
        saved.some(b => b.version !== versions[b.id] || b.status !== "planned")) fail("stale");
    for (const b of saved) await remove(b.id, b.version);
    return { undone: true };
  }

  const existing = check(before, plan);
  const attempted = new Set<string>();
  try {
    for (const s of plan) {
      if (existing[s.id]) continue;
      attempted.add(s.id);
      await write(s.id, {
        p_action: "create", p_local_date: s.date, p_title: s.title, p_start_minute: s.startMinute,
        p_duration_minutes: s.durationMinutes, p_starts_at_ms: s.startsAtMs, p_ends_at_ms: s.endsAtMs,
        p_kind: "focus",
      });
    }
    const versions = check(await read(), plan);
    if (Object.keys(versions).length !== plan.length) fail("unconfirmed");
    return { versions };
  } catch (error) {
    // Each planner call commits separately. Reconcile a lost reply as well as a late clash.
    const after = await read().catch(() => fail("unconfirmed"));
    for (const b of after.blocks) {
      const s = plan.find(slot => slot.id === b.id);
      if (s && attempted.has(b.id) && b.status === "planned" && b.title === s.title &&
          b.startsAtMs === s.startsAtMs && b.endsAtMs === s.endsAtMs) await remove(b.id, b.version);
    }
    throw error;
  }
}
