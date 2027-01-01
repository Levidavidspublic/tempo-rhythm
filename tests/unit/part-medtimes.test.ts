import { expect, test } from "bun:test";
import { LINES } from "../../apps/web/lib/ai/dose-lines";
import {
  announce,
  neutral,
  occurrence,
  problem,
  type Slot,
  safety,
} from "../../apps/web/lib/parts/medtimes/medicine";
import { medtimes } from "../../apps/web/lib/server/ops/parts/medtimes";

const u = crypto.randomUUID();
const slot: Slot = {
  id: crypto.randomUUID(),
  revision: 1,
  name: "Example",
  zone: "America/New_York",
  day: "2026-11-01",
  time: "01:30",
  state: "unsure",
  paused: false,
  log: true,
  ring: true,
};

test("fixed lines come from the shared review in both languages", () => {
  expect(safety(false).join(" ")).toBe(LINES.dose[0]);
  expect(safety(true).join(" ")).toBe(LINES.dose[1]);
  expect(JSON.stringify(neutral)).not.toMatch(/Example|medicine|01:30|taken/i);
});

test("one claim across two devices and both readings of a repeated local hour", async () => {
  let sounds = 0;
  const bell = { show: () => sounds++ };
  const seen = new Set<string>();
  const claim = async (value: ReturnType<typeof occurrence>) => {
    const key = JSON.stringify(value);
    const claimed = !seen.has(key);
    seen.add(key);
    return { claimed };
  };
  await Promise.all([slot, { ...slot }].map((s) => announce(s, claim, bell, () => true)));
  await announce(slot, claim, bell, () => true);
  expect(sounds).toBe(1);
});

test("offline, paused, resolved, gap and late records cannot ring", async () => {
  const bell = {
    show() {
      throw Error("unexpected notification");
    },
  };
  const claim = async () => ({ claimed: true });
  expect(await announce(slot, claim, bell, () => false)).toBe(false);
  for (const change of [
    { paused: true },
    { state: "taken" },
    { state: "skipped" },
    { ring: false },
  ] as const)
    expect(await announce({ ...slot, ...change }, claim, bell, () => true)).toBe(false);
  expect(problem({ code: "stale" })).toContain("changed");
  expect(problem({ code: "approval" })).toContain("approved");
  expect(problem(null)).toContain("Connect");
});

test("a lost response never retries a claim", async () => {
  let attempts = 0;
  await expect(
    announce(
      slot,
      async () => {
        attempts++;
        throw Error("offline");
      },
      {
        show() {
          throw Error("rang");
        },
      },
      () => true
    )
  ).rejects.toThrow("offline");
  expect(attempts).toBe(1);
});

test("only session-bound fixed operations reach SQL and the name stays exact", async () => {
  const calls: unknown[] = [];
  const send = (op: string, input: Record<string, unknown>) =>
    medtimes({
      u,
      op,
      input: { account: u, ...input },
      db: async (name, args) => {
        calls.push([name, args]);
        return {};
      },
    });
  const add = { name: "  פרח A  ", time: "08:05", zone: "UTC" };
  for (const bad of [
    { time: "24:00" },
    { name: "I want to kill myself", dismissed: true },
    { name: "I missed my dose of aspirin. Should I take it?" },
    { advice: "yes" },
    { name: "  " },
  ])
    await expect(send("add", { ...add, ...bad })).rejects.toMatchObject({ code: "validation" });
  await expect(send("history", { account: crypto.randomUUID() })).rejects.toMatchObject({
    code: "session",
  });
  await expect(send("mark", { ...occurrence(slot), state: "double" })).rejects.toMatchObject({
    code: "validation",
  });
  await send("add", add);
  expect(calls).toEqual([["flow_medtimes", { u, op: "add", a: { op: "add", ...add } }]]);
});

test("the shared sender gets one opaque tag and no medicine text", async () => {
  const { medicineTick } = await import("../../apps/web/lib/server/ops/parts/medtimes");
  const delivered: unknown[] = [];
  const ok = await medicineTick(
    async (name) => {
      expect(name).toBe("medtimes_tick");
      return { sent: [{ id: slot.id, target: {} }] };
    },
    async (_, item) => {
      delivered.push(item);
      return "sent";
    }
  );
  expect(ok).toBe(true);
  expect(delivered).toEqual([{ id: slot.id, kind: "start" }]);
});

const browser = (name: string) => ({ id: name, endpoint: "https://" + name + ".invalid", keys: {} });
async function wake(answers: Record<string, "sent" | "gone" | "failed">, items = 1) {
  const { medicineTick } = await import("../../apps/web/lib/server/ops/parts/medtimes");
  const [target, ...others] = Object.keys(answers).map(browser);
  const calls: unknown[] = [];
  const pushed: string[] = [];
  const ok = await medicineTick(
    async (name, args) => {
      if (name === "medtimes_tick")
        return { sent: Array.from({ length: items }, () => ({ id: slot.id, target, others })) };
      calls.push([name, args]);
      return { gone: 1 };
    },
    async ({ id }, item) => {
      expect(item).toEqual({ id: slot.id, kind: "start" });
      pushed.push(id);
      return answers[id];
    }
  );
  return { ok, calls, pushed };
}
const removed = (...ids: string[]) => [
  ["flow_reach", expect.objectContaining({ op: "gone", a: { ids } })],
];

test("a browser that is gone leaves the list and the next one that works gets the notice", async () => {
  expect(await wake({ new: "gone", middle: "gone", old: "sent", older: "sent" })).toEqual({
    ok: true,
    calls: removed("new", "middle"),
    pushed: ["new", "middle", "old"],
  });
  expect(await wake({ new: "sent", old: "sent" })).toEqual({ ok: true, calls: [], pushed: ["new"] });
  expect(await wake({ only: "gone" })).toEqual({
    ok: false,
    calls: removed("only"),
    pushed: ["only"],
  });
  expect((await wake({ new: "gone", old: "sent" }, 2)).calls).toEqual(removed("new"));
});

test("an unclear answer never sends the same notice to a second browser", async () => {
  expect(await wake({ new: "failed", old: "sent" })).toEqual({
    ok: false,
    calls: [],
    pushed: ["new"],
  });
});

const flag = "NEXT_PUBLIC_TEMPO_PART_MEDTIMES";
test("the address itself stays closed for every value but exactly 1", async () => {
  const { POST } = await import("../../apps/web/app/api/flow/medtimes/route");
  const before = process.env[flag];
  const send = async () => {
    const request = new Request("https://example.invalid/api/flow/medtimes", { method: "POST" });
    return (await POST(request as Parameters<typeof POST>[0])).status;
  };
  try {
    delete process.env[flag];
    expect(await send()).toBe(404);
    for (const value of ["", "0", "true", "TRUE", "yes", " 1", "1 ", "01", "1.0", "on"]) {
      process.env[flag] = value;
      expect([value, await send()]).toEqual([value, 404]);
    }
    process.env[flag] = "1";
    // Open, and then the shared door asks for the Tempo session.
    expect(await send()).toBe(403);
  } finally {
    if (before === undefined) delete process.env[flag];
    else process.env[flag] = before;
  }
});

test("Settings offers medicine times only while the switch is exactly 1", () => {
  for (const value of ["0", "true", " 1", "1"]) {
    const result = Bun.spawnSync(
      [
        process.execPath,
        "-e",
        `
      import { createElement as h } from "react";
      import { renderToReadableStream } from "react-dom/server";
      import { Context } from "./components/flow/ui";
      import PartSettings from "./components/flow/PartSettings";
      const stream = await renderToReadableStream(h(Context.Provider,
        { value: { uid: "one", screen: "settings", account: {} } }, h(PartSettings)));
      await stream.allReady;
      const html = await new Response(stream).text();
      console.log(JSON.stringify([html.includes("data-preferences"), html.includes("Medicine times")]));
    `,
      ],
      { cwd: import.meta.dir + "/../../apps/web", env: { NODE_ENV: "test", [flag]: value } }
    );
    if (!result.success) throw Error(result.stderr.toString());
    expect(JSON.parse(result.stdout.toString())).toEqual([true, value === "1"]);
  }
}, 15000);
