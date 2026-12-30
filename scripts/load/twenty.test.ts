import { expect, test } from "bun:test";
import type { SQL } from "bun";
import type { Browser } from "@playwright/test";
import { Calls, Wave, local, stats, webRequest } from "./twenty";

test("the runner rejects a remote target before setup", () => {
  const result = Bun.spawnSync([process.execPath, "scripts/load/twenty.ts", "https://example.invalid"]);
  expect(result.exitCode).not.toBe(0);
  expect(result.stderr.toString()).toContain("Only fixed local origins allowed");
  expect(result.stdout.length).toBe(0);
});

test("a remote SDK environment is refused before the build", () => {
  const result = Bun.spawnSync([process.execPath, "scripts/load/twenty.ts"], {
    env: { NEXT_PUBLIC_INSFORGE_URL: "https://remote.example.invalid" },
  });
  expect(result.exitCode).not.toBe(0);
  expect(result.stderr.toString()).toContain("Only fixed local origins allowed");
  expect(result.stdout.length).toBe(0);
});

test("only exact loopback origins can be selected", () => {
  for (const value of [
    "http://127.0.0.1:4187@example.invalid",
    "https://127.0.0.1.example.invalid:4188",
    "http://10.0.0.1",
    "//example.invalid",
    "http://[::ffff:192.0.2.1]",
    "http://localhost:4187",
  ]) {
    expect(() => local(value)).toThrow();
  }
  expect(local("http://127.0.0.1:4187")).toBe("http://127.0.0.1:4187");
});
test("nearest rank keeps the nineteenth of twenty samples", () => {
  expect(stats(Array.from({ length: 20 }, (_, i) => 20 - i))).toEqual({
    n: 20,
    p50: 10,
    p95: 19,
  });
  expect(stats([7])).toEqual({ n: 1, p50: 7, p95: 7 });
});

for (const name of ["HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "http_proxy", "https_proxy", "all_proxy"]) {
  test(`refuses ${name} before starting any services`, () => {
    const result = Bun.spawnSync([process.execPath, "scripts/load/twenty.ts"], {
      env: { [name]: "http://proxy.example.invalid" },
    });
    expect(result.exitCode).not.toBe(0);
    expect(result.stderr.toString()).toContain("Proxy variable refused: " + name);
    expect(result.stdout.length).toBe(0);
  });
}

test("a web redirect never reaches another loopback port", async () => {
  const { chromium } = await import("@playwright/test");
  let hits = 0;
  const other = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch() {
      hits++;
      return new Response("wrong port");
    },
  });
  const origin = Bun.serve({
    hostname: "127.0.0.1",
    port: 4187,
    fetch() {
      return Response.redirect(other.url, 302);
    },
  });
  const browser = await chromium.launch({ executablePath: Bun.which("chromium") ?? undefined });
  try {
    const page = await browser.newPage();
    let refusal = "";
    await page.route("**/*", async (route) => {
      try {
        await webRequest(route);
      } catch (e) {
        refusal = (e as Error).message;
      }
    });
    await expect(page.goto(origin.url.href)).rejects.toThrow();
    expect(refusal).toBe("Browser redirect refused");
    expect(hits).toBe(0);
  } finally {
    await browser.close();
    origin.stop(true);
    other.stop(true);
  }
}, 30000);

test("drain counts overlapping calls even with the same path", async () => {
  const calls = new Calls();
  const hold = Promise.withResolvers<void>();
  const first = calls.track("/today", () => hold.promise);
  const second = calls.track("/today", async () => {});
  let reset = false;
  const drain = calls.drain().then(() => {
    reset = true;
  });
  await second;
  expect(reset).toBe(false);
  hold.resolve();
  await Promise.all([first, drain]);
  expect(reset).toBe(true);
});

test("a deliberately held call times out by name before reset", async () => {
  const calls = new Calls();
  const hold = Promise.withResolvers<void>();
  const pending = calls.track("held inbox", () => hold.promise);
  try {
    await expect(calls.drain(30)).rejects.toThrow("TWENTY_DRAIN_TIMEOUT: 1 unfinished calls (held inbox)");
  } finally {
    hold.resolve();
    await pending;
  }
});

// Drive the real wave ordering. Only the I/O boundaries are replaced, so dropping
// the second audit makes the planted changes go undetected and fails these tests.
async function planted(fault: "double" | "loss" | "time" | "held" | "none") {
  const tables: Record<string, unknown[]> = {};
  const sql = ((parts: TemplateStringsArray) => {
    const table = parts[0].match(/from (\w+)/)?.[1];
    return table ? tables[table] : [];
  }) as unknown as SQL;
  const wave = new Wave(sql, sql, 2);
  const rows = wave.people.map((p) => ({ user_id: p.id, title: p.title }));
  const reminders = wave.people.map((p) => ({
    user_id: p.id,
    id: crypto.randomUUID(),
    target_id: p.task,
    state: "sent",
    due_at: 0,
    sent_at: 0,
  }));
  tables.tasks = rows.slice();
  tables.notes = rows.slice();
  tables.ai_usage = rows.map((r) => ({ ...r, provider: "fake", cost_usd: 0 }));
  tables.coach_outreach = reminders;
  const approved = new Set<string>();
  wave.action = async (p, name) => {
    wave.mail.set(p.email, "123456");
    return name === "requestInsforgeOtp" ? "requested" : "verified";
  };
  wave.call = async (p, _area, op, input = {}) => {
    const reminder = reminders.find((r) => r.user_id === p.id);
    if (op === "me") return { state: approved.has(p.id) ? "in" : "waiting" };
    if (op === "approve") approved.add(String(input.id));
    if (op === "remind" && reminder) {
      reminder.due_at = reminder.sent_at = Number(input.dueAt);
      return input;
    }
    if (op === "accept_first_words") return { allowed: true };
    if (op === "stuck") return { firstStep: "Open the right file." };
    if (op === "first") {
      await Bun.sleep(10);
      wave.sent.push(...reminders.map((r) => r.id));
    }
    if (op === "inbox" && reminder) return { items: [{ id: reminder.id, sentAt: reminder.sent_at }] };
    return {};
  };
  wave.rows = async (p) => rows.filter((r) => r.user_id === p.id);
  const hold = Promise.withResolvers<void>();
  wave.today = async () => {
    if (fault === "held") {
      const drain = wave.calls.drain.bind(wave.calls);
      wave.calls.drain = () => drain(30);
      void wave.calls.track("held page request", () => hold.promise);
    }
    if (fault === "double") tables.tasks.push({ ...rows[1] });
    if (fault === "loss") tables.notes.pop();
    if (fault === "time") reminders[1].sent_at++;
  };
  try {
    await wave.run({} as Browser);
  } finally {
    hold.resolve();
  }
}

test("Today must preserve the rows and the original sent time", async () => {
  const results = await Promise.allSettled([
    planted("none"),
    planted("double"),
    planted("loss"),
    planted("time"),
    planted("held"),
  ]);
  expect(results.map((result) => (result.status === "fulfilled" ? "ok" : result.reason.message))).toEqual([
    "ok",
    "row totals",
    "row totals",
    "sent",
    "TWENTY_DRAIN_TIMEOUT: 1 unfinished calls (held page request)",
  ]);
}, 20000);
