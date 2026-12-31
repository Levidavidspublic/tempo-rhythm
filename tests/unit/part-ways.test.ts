import { describe, expect, test } from "bun:test";
import { companies, rules, Ways } from "../../apps/web/lib/parts/ways/rules";
import { exampleLink } from "../../apps/web/lib/parts/ways/contract";
import { deliver, destination, notice } from "../../apps/web/lib/parts/ways/wake";
import { change, tickWays } from "../../apps/web/lib/server/ops/parts/ways";
import { verifySignature } from "../../apps/web/lib/server/ops/room-adapters/webhook";
import type { Input, Rpc } from "../../apps/web/lib/server/ops/connect";

const user = crypto.randomUUID();
const env = { ...process.env, NEXT_PUBLIC_TEMPO_PART_WAYS: "1", TEMPO_WAYS_CLAUDE: "0", TEMPO_WAYS_CHATGPT: "0",
  BYOK_ENCRYPTION_KEY: Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64") };
const secret = crypto.randomUUID();
const command = { op: "save", company: "openai", way: "message", version: 0, wake: "webhook",
  link: exampleLink.id, address: "https://agent.example.org/wake", secret };
const noDB: Rpc = async () => { throw Error("unexpected database access"); };

describe("Bring your AI", () => {
  test("every plan and unknown name fails closed with a usable alternative", async () => {
    for (const [company, row] of Object.entries(rules)) {
      expect(Object.hasOwn(companies, company)).toBe(true);
      expect(Ways.acceptsOwnKey(company)).toBe(true);
      expect(row.plan.allowed).toBe(false);
      expect(await change(user, { ...command, company, way: "plan", wake: "none" }, noDB, env))
        .toEqual({ message: row.plan.how });
      for (const item of Object.values(row)) expect(item.checked).toBe("2026-12-29");
    }
    for (const company of ["constructor", "__proto__", null, ["openai"]]) {
      expect(await change(user, { ...command, company }, noDB, env)).toHaveProperty("message");
    }
    expect(Ways.acceptsOwnKey("constructor")).toBe(false);
  });
  test("preview needs its switch and no Tempo tier or client number", async () => {
    expect(await change(user, { op: "preview" }, noDB, env)).not.toHaveProperty("preview");
    expect(await change(user, { op: "preview" }, noDB, { ...env, TEMPO_WAYS_CHATGPT: "1" })).toHaveProperty("preview", true);
  });
  test("owner-only projection, no hidden worker commands or crisis submissions", async () => {
    for (const op of ["claim", "finish", "proposals.accept"]) expect(await change(user, { op }, noDB, env)).toHaveProperty("message");
    for (const extra of [{ way: "key" }, { company: "anthropic" }, { secret: "I want to kill myself" },
      { address: "http://example.org" }, { version: -1 }, { wake: "other" }]) {
      expect(await change(user, { ...command, ...extra }, noDB, env)).toHaveProperty("message");
    }
    for (const op of ["read", "clear", "save"]) {
      const result = await change(user, { ...command, u: "another", op, way: "key", wake: "none" }, async (_, args) => {
        expect(args.u).toBe(user);
        expect(args.a).not.toHaveProperty("secret");
        expect(args.a).not.toHaveProperty("address");
        return { version: 1, sealed: "private" };
      }, env);
      expect(result).not.toHaveProperty("sealed");
    }
  });
  test("no call on off and failures settle without provider text", async () => {
    await tickWays(noDB, deliver, { ...env, NEXT_PUBLIC_TEMPO_PART_WAYS: "0" });
    const calls: Input[] = [];
    await tickWays(async (_, args) => {
      calls.push(args);
      return { owner: user, job: "example", attempt: 1 };
    }, async () => { throw Error("private"); }, env);
    expect(calls[1]).toEqual({ u: user, op: "finish", a: { ok: false, job: "example", attempt: 1 } });
  });
  test("only the exact Claude endpoint can receive a bearer", () => {
    for (const address of ["https://example.org/fire", "https://api.anthropic.com/v1/other", "https://localhost/a",
      "https://api.anthropic.com.evil.example/v1/claude_code/routines/trig_12/fire"]) {
      expect(() => destination("claude", address)).toThrow();
    }
    for (const address of ["https://127.0.0.1/a", "https://example.org/?private=1", "https://a:b@example.org/a", "https://api.anthropic.com/fire"])
      expect(() => destination("webhook", address)).toThrow();
  });
  for (const wake of ["claude", "webhook"] as const) test(wake + " sends only the fixed notice", async () => {
    const input = wake === "webhook" ? command : { ...command, company: "anthropic", wake,
      address: "https://api.anthropic.com/v1/claude_code/routines/trig_example/fire" };
    if (wake === "claude") expect(await change(user, input, noDB, env)).toHaveProperty("message");
    const enabled = { ...env, TEMPO_WAYS_CLAUDE: "1" };
    let sealed = "";
    await change(user, input, async (_, args) => {
      sealed = String((args.a as Input).sealed);
      expect(JSON.stringify(args).includes(secret)).toBe(false);
      expect(JSON.stringify(args)).not.toContain(input.address);
      return {};
    }, enabled);
    expect(sealed.startsWith("v1.")).toBe(true);
    const call = { wake, owner: user, link: input.link, sealed, job: crypto.randomUUID(), attempt: 1, words: "Private" };
    const stop = async (): Promise<never> => { throw Error("no network"); };
    if (wake === "claude") expect(await deliver(call, env, stop)).toBe(false);
    await expect(deliver({ ...call, owner: crypto.randomUUID() }, enabled, stop)).rejects.toMatchObject({ code: "sealed_broken" });
    expect(await deliver(call, enabled, async () => async (url, init) => {
      expect(url).toBe(input.address);
      expect(init.body).toBe(notice);
      expect(init.redirect).toBe("error");
      const headers = new Headers(init.headers);
      if (wake === "webhook") {
        expect(await verifySignature(secret, notice, headers.get("x-tempo-signature"))).toBe(true);
        expect(headers.has("authorization")).toBe(false);
      } else {
        expect(headers.get("authorization") === "Bearer " + secret).toBe(true);
      }
      return new Response(null, { status: 204 });
    })).toBe(true);
  });
});
