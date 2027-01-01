import { describe, expect, spyOn, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { POST } from "../app/api/waitlist/route";
import { WaitlistView, waitlistResult } from "../components/coming-soon/WaitlistForm";
import * as signup from "./insforge/waitlist-signup";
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

  test("a full limiter still lets every new visitor in, forgetting the least recently seen key", () => {
    const allow = createRateLimiter(1, 1000);
    for (let i = 0; i < 5000; i++) expect(allow(String(i), 0)).toBe(true);
    // Full, and every bucket is still inside its window: new visitors are not locked out.
    for (let i = 0; i < 10; i++) expect(allow(`new-${i}`, 1)).toBe(true);
    // Only the ten least recently seen keys were forgotten; the rest keep their limits.
    expect(allow("10", 2)).toBe(false);
    expect(allow("4999", 2)).toBe(false);
    expect(allow("new-0", 2)).toBe(false);
    // A forgotten key starts a fresh window (the documented trade-off).
    expect(allow("0", 2)).toBe(true);
  });

  test("a key that keeps hitting its limit stays tracked under capacity pressure", () => {
    const allow = createRateLimiter(1, 1000, 3);
    expect(allow("busy", 0)).toBe(true);
    expect(allow("quiet-1", 1)).toBe(true);
    expect(allow("quiet-2", 2)).toBe(true);
    expect(allow("busy", 3)).toBe(false); // blocked, and now the most recently seen
    expect(allow("new", 4)).toBe(true); // forgets quiet-1, not busy
    expect(allow("busy", 5)).toBe(false);
    expect(allow("quiet-1", 6)).toBe(true);
  });

  test("capacity pressure frees expired buckets before active ones", () => {
    const allow = createRateLimiter(1, 1000, 3);
    expect(allow("old", 0)).toBe(true);
    expect(allow("active-1", 900)).toBe(true);
    expect(allow("active-2", 950)).toBe(true);
    expect(allow("new", 1001)).toBe(true); // "old" has expired, so it goes first
    expect(allow("active-1", 1002)).toBe(false);
    expect(allow("active-2", 1003)).toBe(false);
    expect(allow("new", 1004)).toBe(false);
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

  test("the email window starts at admission and follows the address across browsers", async () => {
    const host = "waitlist.example.test";
    const origin = `https://${host}`;
    const post = (cookie: string, email: string) =>
      POST(
        new Request(`${origin}/api/waitlist`, {
          method: "POST",
          headers: { host, origin, cookie },
          body: JSON.stringify({ email }),
        })
      );
    const address = "join@example.test";
    async function newBrowser() {
      const challenge = await post("", address);
      expect(challenge.status).toBe(428);
      return challenge.headers.get("set-cookie")?.split(";")[0] ?? "";
    }

    const start = Date.now();
    const clock = spyOn(Date, "now").mockReturnValue(start);
    const config = spyOn(signup, "missingWaitlistEnv").mockReturnValue([]);
    const save = spyOn(signup, "saveWaitlistSignup").mockResolvedValue({ result: "saved" });
    try {
      const first = await newBrowser();
      const second = await newBrowser();
      expect(first).not.toBe(second);

      // Advance the clock while POST is awaiting the body of the first request.
      const pending = post(first, "  Join@Example.test  ");
      clock.mockReturnValue(start + 20_000);
      expect((await pending).status).toBe(200);
      expect((await post(first, address)).status).toBe(200);
      expect((await post(first, address.toUpperCase())).status).toBe(200);

      // More than ten minutes since request start, but only 9m50s since admission.
      clock.mockReturnValue(start + 610_000);
      const limited = await post(second, address);
      expect(limited.status).toBe(429);
      expect(await limited.json()).toEqual({ ok: false, reason: "slow_down" });
      expect(save.mock.calls.map(([email]) => email)).toEqual([address, address, address]);
      expect((await post(second, "other@example.test")).status).toBe(200);

      clock.mockReturnValue(start + 620_000);
      expect((await post(second, address)).status).toBe(200);
    } finally {
      save.mockRestore();
      config.mockRestore();
      clock.mockRestore();
    }
  });
});

describe("waitlist form", () => {
  function render(lang: "en" | "he", status?: number) {
    return renderToStaticMarkup(
      createElement(WaitlistView, {
        lang,
        note: "No spam, ever.",
        status: status === undefined ? "idle" : waitlistResult(new Response(null, { status })),
        onSubmit: () => {},
      })
    );
  }

  test("English for the form, consent and confirmation, keeping the address LTR", () => {
    const form = render("he");
    expect(form).toContain('lang="en" dir="ltr"');
    expect(form).toContain("Your email");
    expect(form).toContain('dir="ltr"');
    expect(form).toContain("Join the waitlist");
    expect(form).toContain('id="tf-email-hero"');
    expect(form).toContain('type="email"');
    expect(form).toContain('name="email"');
    expect(form).toContain('aria-describedby="tf-waitlist-consent"');
    expect(form).toContain("one message when your spot opens");
    expect(form).toContain("browser cookie");
    expect(form).toContain("No spam");
    expect(form).not.toMatch(/[א-ת]/);
    expect(render("he", 200)).toMatch(/<div data-joined=""><p role="status"[^>]*>You&#x27;re on the list/);
  });

  test("both limits give neutral retry guidance, distinct from a failed request", () => {
    for (const [lang, limited, error] of [
      ["en", "Too many attempts. Please try again in a few minutes.", "Try again in a moment."],
      ["he", "Too many attempts. Please try again in a few minutes.", "Try again in a moment."],
    ] as const) {
      const html = render(lang, 429);
      expect(html).toMatch(/<div><p role="alert"/);
      expect(html).toContain(`>${limited}</p>`);
      expect(html).not.toContain(error);
      expect(html).toContain('<div data-joined="" hidden="">');
      expect(render(lang, 502)).toContain(error);
      expect(render(lang, 503)).toContain(error);
    }
  });
});
