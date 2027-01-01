// Contract P08: link fetching. Mocked `fetch` and DNS only; nothing here touches the network.
// Proves refusal of http://, https://127.0.0.1, https://169.254.169.254, a public link that
// redirects to a private address, a 3 MB body and application/zip; success on a small HTML page;
// scripts and styles removed. A failed fetch is saved as a `failed` link.
// The fake `source_link_store` below follows insforge/migrations/20261221050000_tempo-source-links.sql;
// the real SQL is proved separately on local PGlite (see docs/status/tempo-prototype-20261221.md).
import { describe, expect, test } from "bun:test";
import type { NextRequest } from "next/server";
import { linkOp, linkName, sourcesLinkRoute } from "../../apps/web/lib/server/ops/source-links";
import {
  type Fetcher,
  fetchLink,
  htmlToText,
  isBlockedAddress,
  LINK_MAX_BYTES,
  type Resolver,
} from "../../apps/web/lib/sources/fetch-link";

const A = "00000000-0000-4000-8000-00000000000a";
const CHAT = "00000000-0000-4000-8000-0000000000c1";

const PAGE = `<!doctype html><html><head><title>Morning &amp; focus</title>
<style>body { color: red } .secret { display: none }</style>
<script>window.stealCookies("EVIL_SCRIPT_TEXT")</script>
<meta name="x" content="y"></head><body>
<nav><a href="/">Home</a></nav>
<h1>Start small</h1>
<p>Drink a glass of water and pick <b>one</b> small task. Keep the phone in another room.</p>
<p>After that, check the calendar &mdash; then choose the three things that matter most today.</p>
<ul><li>Walk for ten minutes</li><li>Work in two short blocks</li></ul>
<noscript>NOSCRIPT_TEXT</noscript>
<script type="module">import("EVIL_MODULE_TEXT")</script>
</body></html>`;

/** Public names resolve to a public address; names in PRIVATE resolve where the map says. */
function resolver(map: Record<string, string[]> = {}): Resolver & { calls: string[] } {
  const calls: string[] = [];
  const fn = async (host: string) => {
    calls.push(host);
    if (host in map) return map[host];
    if (host.endsWith(".invalid")) throw new Error("ENOTFOUND");
    return ["93.184.216.34"];
  };
  return Object.assign(fn, { calls });
}

type Route = (url: string) => Response;
function fetcher(route: Route): Fetcher & { calls: { url: string; init: RequestInit }[] } {
  const calls: { url: string; init: RequestInit }[] = [];
  const fn = async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return route(url);
  };
  return Object.assign(fn, { calls });
}

const html = (body: string, headers: Record<string, string> = {}) =>
  new Response(body, { status: 200, headers: { "content-type": "text/html; charset=utf-8", ...headers } });
const redirect = (to: string, status = 302) => new Response(null, { status, headers: { location: to } });

function fakeDb() {
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const db = async (name: string, args: Record<string, unknown>) => {
    calls.push({ name, args });
    if (name !== "source_link_store") throw new Error(`unexpected ${name}`);
    const a = args.a as { status: string };
    return a.status === "ready"
      ? { id: "00000000-0000-4000-8000-0000000000l1", source_id: "00000000-0000-4000-8000-0000000000f1", chunks: 3 }
      : { id: "00000000-0000-4000-8000-0000000000l2", source_id: null, chunks: 0 };
  };
  return { db, calls };
}

describe("P08 address rules", () => {
  test("private, loopback, link-local, metadata and other non-public addresses are blocked", () => {
    for (const ip of [
      "127.0.0.1",
      "127.8.9.10",
      "10.1.2.3",
      "172.16.0.1",
      "172.31.255.255",
      "192.168.1.1",
      "169.254.169.254",
      "100.64.0.1",
      "0.0.0.0",
      "224.0.0.1",
      "255.255.255.255",
      "::",
      "::1",
      "fe80::1",
      "fe80::1%eth0",
      "fc00::1",
      "fd00:ec2::254",
      "::ffff:127.0.0.1",
      "::ffff:7f00:1",
      "::ffff:169.254.169.254",
      "64:ff9b::a00:1",
      "2002:7f00:1::",
      "ff02::1",
      "not-an-ip",
    ]) {
      expect(`${ip} ${isBlockedAddress(ip)}`).toBe(`${ip} true`);
    }
  });

  test("public addresses pass", () => {
    for (const ip of ["93.184.216.34", "1.1.1.1", "172.32.0.1", "2606:4700:4700::1111", "::ffff:8.8.8.8"]) {
      expect(`${ip} ${isBlockedAddress(ip)}`).toBe(`${ip} false`);
    }
  });
});

describe("P08 refusals (nothing is fetched)", () => {
  const cases: [string, string][] = [
    ["http://example.com/page", "not_https"],
    ["https://127.0.0.1/", "blocked_address"],
    ["https://169.254.169.254/latest/meta-data/", "blocked_address"],
    ["https://[::1]/", "blocked_address"],
    ["https://2130706433/", "blocked_address"],
    ["https://localhost/", "blocked_address"],
    ["https://printer.local/", "blocked_address"],
    ["https://example.com:8443/", "bad_url"],
    ["https://user:pass@example.com/", "bad_url"],
    ["ftp://example.com/file.txt", "not_https"],
    ["not a link", "bad_url"],
  ];
  for (const [url, code] of cases) {
    test(`${url} -> ${code}`, async () => {
      const f = fetcher(() => html(PAGE));
      const out = await fetchLink(url, { resolve: resolver(), fetcher: f });
      expect(out.ok).toBe(false);
      if (!out.ok) expect(out.code).toBe(code as never);
      expect(f.calls.length).toBe(0);
    });
  }

  test("a name that resolves to a private address is refused before connecting", async () => {
    const f = fetcher(() => html(PAGE));
    const out = await fetchLink("https://intranet.example.com/", {
      resolve: resolver({ "intranet.example.com": ["93.184.216.34", "10.0.0.7"] }),
      fetcher: f,
    });
    expect(out).toMatchObject({ ok: false, code: "blocked_address" });
    expect(f.calls.length).toBe(0);
  });

  test("a name that does not resolve gives a plain line", async () => {
    const out = await fetchLink("https://nowhere.invalid/", { resolve: resolver(), fetcher: fetcher(() => html(PAGE)) });
    expect(out).toMatchObject({ ok: false, code: "dns_failed", message: "We couldn't find that website. Check the link." });
  });
});

describe("P08 redirects", () => {
  test("a public link that redirects to a private address is refused after the redirect", async () => {
    const dns = resolver({ "internal.example.net": ["192.168.0.10"] });
    const f = fetcher((url) =>
      url.startsWith("https://public.example.com") ? redirect("https://internal.example.net/admin") : html(PAGE)
    );
    const out = await fetchLink("https://public.example.com/go", { resolve: dns, fetcher: f });
    expect(out).toMatchObject({ ok: false, code: "blocked_address" });
    expect(f.calls.map((c) => c.url)).toEqual(["https://public.example.com/go"]);
    expect(dns.calls).toEqual(["public.example.com", "internal.example.net"]);
  });

  test("redirects to a metadata IP, to http:// and to an IPv6 loopback are refused", async () => {
    for (const [to, code] of [
      ["https://169.254.169.254/", "blocked_address"],
      ["http://example.org/", "not_https"],
      ["https://[::ffff:127.0.0.1]/", "blocked_address"],
    ] as const) {
      const f = fetcher((url) => (url.startsWith("https://public.example.com") ? redirect(to, 301) : html(PAGE)));
      const out = await fetchLink("https://public.example.com/", { resolve: resolver(), fetcher: f });
      expect(`${to} ${out.ok ? "ok" : out.code}`).toBe(`${to} ${code}`);
      expect(f.calls.length).toBe(1);
    }
  });

  test("3 redirects are followed; a 4th is refused", async () => {
    const chain = (hops: number) =>
      fetcher((url) => {
        const n = Number(new URL(url).searchParams.get("n") ?? "0");
        return n < hops ? redirect(`/next?n=${n + 1}`) : html(PAGE);
      });
    const ok = await fetchLink("https://example.com/start", { resolve: resolver(), fetcher: chain(3) });
    expect(ok).toMatchObject({ ok: true, finalUrl: "https://example.com/next?n=3" });
    const tooMany = await fetchLink("https://example.com/start", { resolve: resolver(), fetcher: chain(4) });
    expect(tooMany).toMatchObject({ ok: false, code: "too_many_redirects" });
  });
});

describe("P08 body rules", () => {
  test("a 3 MB body is refused while reading (no length header)", async () => {
    const big = new Uint8Array(3 * 1024 * 1024).fill(97);
    let pulled = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        const piece = big.subarray(pulled, pulled + 256 * 1024);
        pulled += piece.byteLength;
        if (piece.byteLength === 0) controller.close();
        else controller.enqueue(piece);
      },
    });
    const out = await fetchLink("https://example.com/big", {
      resolve: resolver(),
      fetcher: fetcher(() => new Response(stream, { headers: { "content-type": "text/plain" } })),
    });
    expect(out).toMatchObject({ ok: false, code: "too_big", message: "This page is too big. The limit is 2 MB." });
    expect(pulled).toBeLessThan(3 * 1024 * 1024);
    expect(pulled).toBeGreaterThan(LINK_MAX_BYTES);
  });

  test("a declared 3 MB body is refused before reading", async () => {
    const out = await fetchLink("https://example.com/big", {
      resolve: resolver(),
      fetcher: fetcher(() => html("<p>hi</p>", { "content-length": String(3 * 1024 * 1024) })),
    });
    expect(out).toMatchObject({ ok: false, code: "too_big" });
  });

  test("application/zip and other non-text types are refused", async () => {
    for (const type of ["application/zip", "application/pdf", "image/png", "application/octet-stream"]) {
      const out = await fetchLink("https://example.com/file", {
        resolve: resolver(),
        fetcher: fetcher(() => new Response(new Uint8Array([0x50, 0x4b, 3, 4]), { headers: { "content-type": type } })),
      });
      expect(`${type} ${out.ok ? "ok" : out.code}`).toBe(`${type} bad_type`);
    }
  });

  test("an error status, an empty page and a slow page each give a plain reason", async () => {
    const notFound = await fetchLink("https://example.com/gone", {
      resolve: resolver(),
      fetcher: fetcher(() => new Response("nope", { status: 404, headers: { "content-type": "text/html" } })),
    });
    expect(notFound).toMatchObject({ ok: false, code: "http_error" });
    const empty = await fetchLink("https://example.com/empty", {
      resolve: resolver(),
      fetcher: fetcher(() => html("<html><head><script>x()</script></head><body> </body></html>")),
    });
    expect(empty).toMatchObject({ ok: false, code: "empty" });
    const slow = await fetchLink("https://example.com/slow", {
      resolve: resolver(),
      fetcher: () => new Promise<Response>(() => {}),
      timeoutMs: 30,
    });
    expect(slow).toMatchObject({ ok: false, code: "timeout" });
  });
});

describe("P08 success", () => {
  test("a small HTML page becomes title and text; scripts and styles are removed", async () => {
    const f = fetcher(() => html(PAGE));
    const out = await fetchLink("https://example.com/morning#top", { resolve: resolver(), fetcher: f });
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.title).toBe("Morning & focus");
    expect(out.url).toBe("https://example.com/morning");
    expect(out.mime).toBe("text/html");
    expect(out.text).toContain("Start small");
    expect(out.text).toContain("Drink a glass of water and pick one small task.");
    expect(out.text).toContain("check the calendar — then choose");
    expect(out.text).toContain("- Walk for ten minutes");
    for (const gone of ["EVIL_SCRIPT_TEXT", "EVIL_MODULE_TEXT", "NOSCRIPT_TEXT", "color: red", "<", "Morning & focus"]) {
      expect(out.text.includes(gone)).toBe(false);
    }
  });

  test("the request sends no cookies or credentials and never lets fetch follow redirects", async () => {
    const f = fetcher(() => html(PAGE));
    await fetchLink("https://example.com/", { resolve: resolver(), fetcher: f });
    const init = f.calls[0].init;
    expect(init.redirect).toBe("manual");
    expect(init.credentials).toBe("omit");
    const headers = new Headers(init.headers);
    expect(headers.has("cookie")).toBe(false);
    expect(headers.has("authorization")).toBe(false);
  });

  test("htmlToText drops an unclosed script and decodes entities", () => {
    const { text } = htmlToText("<p>Tom &amp; Jerry &#8212; &#x41;</p><script>alert(1)");
    expect(text).toBe("Tom & Jerry — A");
  });

  test("plain text pages are kept as they are", async () => {
    const out = await fetchLink("https://example.com/notes.txt", {
      resolve: resolver(),
      fetcher: fetcher(() => new Response("Line one\r\n\r\nLine two", { headers: { "content-type": "text/plain" } })),
    });
    expect(out).toMatchObject({ ok: true, text: "Line one\n\nLine two", title: "" });
  });
});

describe("P08 storing", () => {
  test("success stores the source and the link in one call", async () => {
    const { db, calls } = fakeDb();
    const out = await linkOp(A, "https://example.com/morning", CHAT, db, {
      resolve: resolver(),
      fetcher: fetcher(() => html(PAGE)),
    });
    expect("source" in out).toBe(true);
    if (!("source" in out)) return;
    expect(out.source).toMatchObject({ name: "Morning & focus", kind: "text", status: "ready" });
    expect(out.source.chunks).toBeGreaterThan(0);
    expect(calls.length).toBe(1);
    const a = calls[0].args.a as Record<string, unknown> & { source: Record<string, unknown> };
    expect(calls[0].args.u).toBe(A);
    expect(Object.keys(a).sort()).toEqual(["conversation_id", "final_url", "source", "status", "url"]);
    expect(Object.keys(a.source).sort()).toEqual(["chunks", "kind", "mime", "name", "size", "status"]);
    expect(JSON.stringify(a)).not.toContain("EVIL_SCRIPT_TEXT");
  });

  test("a refused fetch is saved as a failed link with its reason", async () => {
    const { db, calls } = fakeDb();
    const out = await linkOp(A, "https://169.254.169.254/latest/meta-data/", CHAT, db, {
      resolve: resolver(),
      fetcher: fetcher(() => html(PAGE)),
    });
    expect(out).toMatchObject({ code: "blocked_address", link: { status: "failed" } });
    expect(calls.length).toBe(1);
    expect(calls[0].args.a).toEqual({
      url: "https://169.254.169.254/latest/meta-data/",
      status: "failed",
      error_code: "blocked_address",
      conversation_id: CHAT,
    });
  });

  test("a page with no title is named by its site and path", () => {
    expect(linkName("", "https://example.com/blog/post")).toBe("example.com/blog/post");
    expect(linkName("  Two\n words ", "https://example.com/")).toBe("Two words");
  });
});

describe("P08 route", () => {
  const request = (body: string, headers: Record<string, string> = {}) =>
    new Request("http://localhost/api/sources/link", {
      method: "POST",
      headers: { "content-type": "application/json", "x-tempo-session": "1", ...headers },
      body,
    }) as unknown as NextRequest;
  const signedIn = async () => A;
  const deps = { resolve: resolver(), fetcher: fetcher(() => html(PAGE)) };

  test("no session header or signed out gives 403 and nothing is fetched", async () => {
    const { db, calls } = fakeDb();
    const deps = { resolve: resolver(), fetcher: fetcher(() => html(PAGE)) };
    const noHeader = await sourcesLinkRoute(
      new Request("http://localhost/api/sources/link", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url: "https://example.com/" }),
      }) as unknown as NextRequest,
      db,
      signedIn,
      deps
    );
    expect(noHeader.status).toBe(403);
    const signedOut = await sourcesLinkRoute(request(JSON.stringify({ url: "https://example.com/" })), db, async () => null, deps);
    expect(signedOut.status).toBe(403);
    expect(deps.fetcher.calls).toHaveLength(0);
    expect(calls.length).toBe(0);
  });

  test("a good link gives 200 with the source; http:// gives 400 with a plain line", async () => {
    const { db } = fakeDb();
    const ok = await sourcesLinkRoute(request(JSON.stringify({ url: "https://example.com/", chatId: CHAT })), db, signedIn, deps);
    expect(ok.status).toBe(200);
    expect((await ok.json()).source.name).toBe("Morning & focus");
    const bad = await sourcesLinkRoute(request(JSON.stringify({ url: "http://example.com/" })), db, signedIn, deps);
    expect(bad.status).toBe(400);
    expect((await bad.json()).error).toBe("Only secure links (https://) can be added.");
  });

  test("bad JSON and a missing url are refused", async () => {
    const { db } = fakeDb();
    expect((await sourcesLinkRoute(request("{nope"), db, signedIn, deps)).status).toBe(400);
    expect((await sourcesLinkRoute(request("{}"), db, signedIn, deps)).status).toBe(400);
  });
});

test("failed URLs retain the path beyond the title limit", async () => {
  const { db, calls } = fakeDb();
  const url = "https://example.com/" + "a".repeat(300);
  await linkOp(A, url, CHAT, db, { resolve: async () => { throw Error(); } });
  expect(calls[0].args.a).toMatchObject({ url });
});
