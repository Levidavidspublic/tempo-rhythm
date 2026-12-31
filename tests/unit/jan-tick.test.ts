import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { POST } from "../../apps/web/app/api/flow/tick/route";
import * as clock from "../../apps/web/app/api/flow/tick/run";
import * as connect from "../../apps/web/lib/server/ops/connect";
import * as push from "../../apps/web/lib/reach/push";
import * as surface from "../../apps/web/lib/surface";

const medicine = "NEXT_PUBLIC_TEMPO_PART_MEDTIMES";
const messages = "NEXT_PUBLIC_TEMPO_PART_MESSAGES";
const normal = { ok: true, reach: "ok", jobs: "ok", updates: "ok", receiptMissing: true };
const item = { id: crypto.randomUUID(), target: { id: crypto.randomUUID() } };

function post(allowed = true) {
  const request = new Request("https://example.invalid/api/flow/tick", {
    method: "POST",
    headers: allowed ? { [surface.CRON_HEADER]: "fixture" } : {},
    body: "{}",
  });
  return POST(request as Parameters<typeof POST>[0]);
}

function fixture() {
  const previous = [medicine, messages].map(key => [key, process.env[key]] as const);
  process.env[medicine] = process.env[messages] = "1";
  const guard = spyOn(surface, "cronAllowed").mockImplementation(value => value === "fixture");
  const core = spyOn(clock, "runTick").mockResolvedValue(normal);
  const send = spyOn(push, "pushTo").mockResolvedValue("sent");
  const calls: string[] = [];
  const forwarded = Promise.withResolvers<void>();
  let claimed = false;
  const db = spyOn(connect, "rpc").mockImplementation(async name => {
    calls.push(name);
    if (name === "ai_budget") return {};
    if (name === "flow_messages") {
      forwarded.resolve();
      return { deliveries: [] };
    }
    if (name !== "medtimes_tick") throw Error("unexpected operation");
    if (claimed) return { sent: [] };
    claimed = true;
    return { sent: [item] };
  });
  return {
    core, calls, db, send, guard, forwarded: forwarded.promise,
    restore() {
      for (const spy of [guard, core, send, db]) spy.mockRestore();
      for (const [key, value] of previous) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    },
  };
}

let f: ReturnType<typeof fixture>;
beforeEach(() => { f = fixture(); });
afterEach(() => f.restore());

test("the scheduler guard precedes body reads and all work", async () => {
  const reader = spyOn(clock, "tickClock");
  try {
    expect((await post(false)).status).toBe(403);
    expect(f.guard).toHaveBeenCalledWith(null);
    expect(reader).not.toHaveBeenCalled();
    expect(f.core).not.toHaveBeenCalled();
    expect(f.calls).toEqual([]);
  } finally {
    reader.mockRestore();
  }
});

test("only exact 1 adds work and the existing receipt and status survive", async () => {
  for (const value of ["0", "true", " 1", "01", undefined]) {
    if (value === undefined) delete process.env[medicine];
    else process.env[medicine] = value;
    f.calls.length = 0;
    const response = await post();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(normal);
    expect(f.calls).toEqual(["ai_budget", "flow_messages"]);
  }
  expect(f.send).not.toHaveBeenCalled();
});

test("two wakes share the database claim and expose only the regular reply", async () => {
  const responses = await Promise.all([post(), post()]);
  for (const response of responses) {
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(normal);
  }
  expect(f.core).toHaveBeenCalledTimes(2);
  expect(f.calls.sort()).toEqual(["ai_budget", "ai_budget", "flow_messages", "flow_messages",
    "medtimes_tick", "medtimes_tick"]);
  expect(f.db).toHaveBeenCalledWith("medtimes_tick", {});
  expect(f.send).toHaveBeenCalledTimes(1);
  expect(f.send).toHaveBeenCalledWith(item.target, { id: item.id, kind: "start" });
});

test("a failed delivery gives a retryable status without resending a claimed item", async () => {
  process.env[messages] = "0";
  f.send.mockResolvedValueOnce("failed");
  const response = await post();
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({ ...normal, ok: false });
  expect((await post()).status).toBe(200);
  expect(f.send).toHaveBeenCalledTimes(1);
  expect(f.calls).not.toContain("flow_messages");
});

for (const failure of ["flow_messages", "medtimes_tick", "ai_budget"]) {
  test(failure + " rejection leaves sibling tasks running", async () => {
    f.db.mockImplementation(async name => {
      f.calls.push(name);
      if (name === failure) throw Error("private detail");
      return { sent: [], deliveries: [] };
    });
    const response = await post();
    const ok = failure === "ai_budget";
    expect(response.status).toBe(ok ? 200 : 503);
    expect(await response.json()).toEqual({ ...normal, ok });
    expect(f.calls.sort()).toEqual(["ai_budget", "flow_messages", "medtimes_tick"]);
    expect(f.core).toHaveBeenCalledTimes(1);
  });
}

for (const slow of ["core", "medicine"]) {
  test("a stalled " + slow + " task cannot hold up sibling work", async () => {
    const original = globalThis.setTimeout;
    const deadlines: Array<() => void> = [];
    const timer = spyOn(globalThis, "setTimeout").mockImplementation(((callback: () => void, ms: number) => {
      if (ms > 0 && ms < 60_000) deadlines.push(callback);
      return original(callback, ms);
    }) as typeof setTimeout);
    try {
      const started = Promise.withResolvers<void>();
      f.send.mockImplementationOnce(async () => {
        started.resolve();
        if (slow === "medicine") return new Promise<never>(() => {});
        return "sent";
      });
      if (slow === "core") f.core.mockImplementationOnce(() => new Promise(() => {}));
      const pending = post();
      await Promise.all([started.promise, f.forwarded]);
      expect(f.calls.sort()).toEqual(["ai_budget", "flow_messages", "medtimes_tick"]);
      expect(f.core).toHaveBeenCalledTimes(1);
      for (const fire of deadlines) fire();
      expect((await pending).status).toBe(503);
    } finally {
      timer.mockRestore();
    }
  });
}

test("agent work is claimed once per wake only when its switch is exactly 1", async () => {
  const ways = "NEXT_PUBLIC_TEMPO_PART_WAYS";
  const before = process.env[ways];
  let broken = false;
  f.db.mockImplementation(async name => {
    f.calls.push(name);
    if (name === "part_ways" && broken) throw Error("private detail");
    return { sent: [], deliveries: [] };
  });
  try {
    for (const value of ["0", "true"]) {
      process.env[ways] = value;
      expect((await post()).status).toBe(200);
    }
    expect(f.calls).not.toContain("part_ways");
    process.env[ways] = "1";
    for (const flag of ["1", "0"]) {
      process.env[medicine] = flag;
      f.calls.length = 0;
      const response = await post();
      expect(await response.json()).toEqual(normal);
      expect(f.calls.filter(name => name === "part_ways")).toHaveLength(1);
      expect(f.calls.includes("medtimes_tick")).toBe(flag === "1");
    }
    broken = true;
    process.env[medicine] = "1";
    f.calls.length = 0;
    const response = await post();
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ ...normal, ok: false });
    expect(f.calls.sort()).toEqual(["ai_budget", "flow_messages", "medtimes_tick", "part_ways"]);
  } finally {
    if (before === undefined) delete process.env[ways];
    else process.env[ways] = before;
  }
});

// A fresh module graph for each build value keeps React.lazy and the flag local.
test("the inbox and reminder settings load medicine only for the enabled signed-in view", () => {
  for (const flag of ["0", "true", "1"]) {
    const result = Bun.spawnSync([process.execPath, "-e", `
      import { createElement as h } from "react";
      import { renderToReadableStream } from "react-dom/server";
      import { Context } from "./components/flow/ui";
      import { Nags, Notifications } from "./components/flow/Reach";
      import { calendar } from "./lib/insforge/flow/dates";
      const loaded = () => Object.keys(require.cache).some(path => path.endsWith("/medtimes/Medicine.tsx"));
      const view = { uid: "one", prefs: {}, cal: calendar("UTC"), rows: { notifications: [], nags: [] } };
      const read = async (props, Screen = Notifications) => {
        const stream = await renderToReadableStream(h(Context.Provider,
          { value: { ...view, ...props } }, h(Screen)));
        await stream.allReady;
        const html = await new Response(stream).text();
        return [html.includes("Medicine reminders"), loaded()];
      };
      console.log(JSON.stringify([loaded(), await read({mock:true}),
        await read({account:{access:{isAgent:true}}}), await read({account:{}}), await read({account:{}}, Nags)]));
    `], { cwd: import.meta.dir + "/../../apps/web", env: { NODE_ENV: "test", [medicine]: flag } });
    expect(result.success).toBe(true);
    expect(JSON.parse(result.stdout.toString())).toEqual([
      false, [false, false], [false, false], [flag === "1", flag === "1"], [flag === "1", flag === "1"],
    ]);
  }
}, 15000);
