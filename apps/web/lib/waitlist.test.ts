import { describe, expect, test } from "bun:test";
import { POST } from "../app/api/waitlist/route";
import {
  createRateLimiter,
  createWaitlistBrowserTokens,
  isSameOrigin,
  parseWaitlistBody,
  waitlistDocumentId,
} from "./waitlist";

describe("waitlist input", () => {
  test("accepts an email and normalises it", () => {
    expect(parseWaitlistBody({ email: "  Dana@Example.COM " })).toEqual({
      kind: "join",
      email: "dana@example.com",
    });
  });

  test("rejects what is not an email", () => {
    for (const body of [
      null,
      "x",
      {},
      { email: 5 },
      { email: "" },
      { email: "dana" },
      { email: "a@b" },
      { email: "a b@c.d" },
    ]) {
      expect(parseWaitlistBody(body)).toEqual({ kind: "invalid" });
    }
    expect(parseWaitlistBody({ email: `${"a".repeat(250)}@b.co` })).toEqual({ kind: "invalid" });
  });

  test("a filled company field is dropped without an error", () => {
    expect(parseWaitlistBody({ email: "dana@example.com", company: "Acme" })).toEqual({
      kind: "ignore",
    });
    expect(parseWaitlistBody({ email: "dana@example.com", company: "  " })).toEqual({
      kind: "join",
      email: "dana@example.com",
    });
  });

  test("the same email is always the same document", async () => {
    const id = await waitlistDocumentId("dana@example.com");
    expect(id).toMatch(/^[0-9a-f]{64}$/);
    expect(await waitlistDocumentId("dana@example.com")).toBe(id);
    expect(await waitlistDocumentId("other@example.com")).not.toBe(id);
  });
});

describe("waitlist request guards", () => {
  test("origin must match the host when it is sent", () => {
    expect(isSameOrigin(null, "www.tempoflow.dev")).toBe(true);
    expect(isSameOrigin("https://www.tempoflow.dev", "www.tempoflow.dev")).toBe(true);
    expect(isSameOrigin("https://elsewhere.example", "www.tempoflow.dev")).toBe(false);
    expect(isSameOrigin("not a url", "www.tempoflow.dev")).toBe(false);
    expect(isSameOrigin("https://www.tempoflow.dev", null)).toBe(false);
  });

  test("the limiter allows a few, then waits for the window", () => {
    const allow = createRateLimiter(2, 1000);
    expect(allow("a", 0)).toBe(true);
    expect(allow("a", 10)).toBe(true);
    expect(allow("a", 20)).toBe(false);
    expect(allow("b", 20)).toBe(true);
    expect(allow("a", 1011)).toBe(true);
  });

  test("capacity pressure keeps active buckets and frees expired ones", () => {
    const allow = createRateLimiter(1, 1000);
    for (let i = 0; i < 5000; i++) expect(allow(String(i), 0)).toBe(true);
    expect(allow("new", 1)).toBe(false);
    expect(allow("0", 1)).toBe(false);
    expect(allow("new", 1001)).toBe(true);
  });

  test("browser cookies are scoped, authenticated, unambiguous and expire", () => {
    const now = Date.UTC(2026, 0, 1);
    const tokens = createWaitlistBrowserTokens();
    const issued = tokens.issue(now, true);
    expect(issued).toContain(
      "Path=/api/waitlist; Max-Age=86400; HttpOnly; SameSite=Strict; Secure"
    );
    const cookie = issued.split(";")[0] ?? "";
    expect(tokens.read(cookie, now)).toMatch(/^[0-9a-f-]{36}$/);
    expect(tokens.read(`${cookie}0`, now)).toBeNull();
    expect(tokens.read(`${cookie}; ${cookie}`, now)).toBeNull();
    expect(tokens.read(cookie, now + 86400_000)).toBeNull();
    expect(createWaitlistBrowserTokens().read(cookie, now)).toBeNull();
  });

  test("the API challenges a browser and throttles it across different forwarded IPs", async () => {
    const host = "www.tempoflow.dev";
    const post = (cookie: string, ip: number, origin = `https://${host}`) =>
      POST(
        new Request(`https://${host}/api/waitlist`, {
          method: "POST",
          headers: { host, origin, cookie, "x-forwarded-for": `192.0.2.${ip}` },
          body: JSON.stringify({ company: "honeypot" }),
        })
      );

    expect((await post("", 1, "https://elsewhere.example")).status).toBe(403);
    const challenge = await post("", 1);
    expect(challenge.status).toBe(428);
    const cookie = challenge.headers.get("set-cookie")?.split(";")[0] ?? "";
    for (let i = 1; i <= 5; i++) expect((await post(cookie, i)).status).toBe(200);
    expect((await post(cookie, 6)).status).toBe(429);
  });
});
