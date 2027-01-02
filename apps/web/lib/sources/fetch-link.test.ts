// Link fetching: how long a page may take to read, and where the connection goes. Names and pages are invented.
import { build, spawn, spawnSync, which, write } from "bun";
import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Fetcher, fetchLink, htmlToText, LINK_MAX_BYTES } from "./fetch-link";

const long = (piece: string, size = LINK_MAX_BYTES) => piece.repeat(Math.ceil(size / piece.length)).slice(0, size);
const fastest = (page: string) => Math.min(...[0, 1, 2].map(() => {
  const from = performance.now();
  htmlToText(page);
  return performance.now() - from;
}));

test("a page of 2 MB is read in proportion to its size, whatever is left open in it", () => {
  const pages = ["<script>", "<style>", "<title>", "<script", "<title", "<svg><math>", "<embed>", "<p", "<li ", "<td", "<a", "<", "</", "<!--", "<br", "&", "&#", "&a", "<script></script", "<title>a</title ", "\n", " \n", "<title><", "<p>Word</p>"];
  for (const piece of pages) {
    const [half, whole] = [fastest(long(piece, LINK_MAX_BYTES / 2)), fastest(long(piece))];
    // Twice the page may take twice the time, not four times. Below a tenth of a second it is only noise.
    expect([piece, whole < 1500 && (whole < 100 || whole < half * 3.2)]).toEqual([piece, true]);
  }
}, 60_000);
test("what is closed goes with what is in it, and what is never closed goes to the end", () => {
  const text = (page: string) => htmlToText(page).text.replace(/\s+/g, " ");
  expect(text("<p>One</p><script>bad()</script><p>Two</p><STYLE>x</STYLE ><p>Three</p>")).toBe("One Two Three");
  expect(text("<p>One</p><script>bad()</script><p>Two</p><script>bad()<p>Three</p>")).toBe("One Two");
  expect(text("<p>One</p><svg><title>Icon</title><path/></svg>Two <script")).toBe("One Two");
  expect(text("<p>1 < 2 and <b>bold</b> <i")).toBe("1 < 2 and bold <i");
  expect(htmlToText("<title>A <b>good</b> day</title><p>x").title).toBe("A good day");
  expect(htmlToText("<title>Never closed<p>x")).toEqual({ title: "", text: "" });
});

test("the text behind an element that has no inside stays", () => {
  const text = (page: string, xhtml?: boolean) => htmlToText(page, xhtml).text;
  expect(text('<embed src="document.pdf"><p>Keep this text.</p>')).toBe("Keep this text.");
  expect(text("<svg/><p>Keep this too.</p>")).toBe("Keep this too.");
  // Only XHTML closes a script this way. In HTML what follows is still the script.
  expect(text('<script src="a.js"/><p>Words</p>', true)).toBe("Words");
  expect(text('<script src="a.js"/><p>Words</p>')).toBe("");
});

const page = () => new Response("<p>Hello there</p>", { headers: { "content-type": "text/html" } });
const jump = (to: string) => new Response(null, { status: 302, headers: { location: to } });

test("every jump connects to the address that was checked for it", async () => {
  // The name service changes its mind after each answer.
  const answers: Record<string, string[][]> = { "one.example.com": [["93.184.216.34"], ["127.0.0.1"]], "two.example.com": [["93.184.216.35", "2606:4700::1"], ["10.0.0.1"]] };
  const went: [string, readonly string[]][] = [];
  const connect = (addresses: readonly string[]): Fetcher => async (url) => {
    went.push([url, addresses]);
    return url.includes("one") ? jump("https://two.example.com/b") : page();
  };
  const out = await fetchLink("https://one.example.com/a", { resolve: async (host) => answers[host].shift() ?? [], connect });
  expect(out).toMatchObject({ ok: true, finalUrl: "https://two.example.com/b" });
  expect(went).toEqual([["https://one.example.com/a", ["93.184.216.34"]], ["https://two.example.com/b", ["93.184.216.35", "2606:4700::1"]]]);
  expect(await fetchLink("https://one.example.com/a", { resolve: async (host) => answers[host].shift() ?? [], connect })).toMatchObject({ ok: false, code: "blocked_address" });
  expect(went.length).toBe(2);
});

// The app runs on Node and the tests on Bun, so both make the real connection.
describe("the connection itself", () => {
  const dir = mkdtempSync(join(tmpdir(), "link-send-"));
  afterAll(() => rmSync(dir, { recursive: true }));
  const ready = (async () => {
    const built = await build({ entrypoints: [join(import.meta.dir, "fetch-link.ts")], outdir: dir, target: "node", format: "cjs", naming: "app.cjs" });
    if (!built.success) throw Error("the bundle was not made");
    const cert = spawnSync(["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", join(dir, "key.pem"), "-out", join(dir, "cert.pem"), "-days", "2", "-subj", "/CN=page.example.com", "-addext", "subjectAltName=DNS:page.example.com"]);
    if (!cert.success) throw Error("the certificate was not made");
    await write(join(dir, "run.cjs"), CHILD);
  })();
  test.each(["node", "bun"])("%s: the checked address, the public name, no second lookup", async (runtime) => {
    await ready;
    const child = spawn([which(runtime) ?? runtime, join(dir, "run.cjs")], { env: { PATH: process.env.PATH, NODE_EXTRA_CA_CERTS: join(dir, "cert.pem") }, stdout: "pipe", stderr: "pipe" });
    const [out, err] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited]);
    expect(err.replaceAll(/.*(Warning|--trace).*\n?/g, "")).toBe("");
    const got = JSON.parse(out);
    expect(got.page).toEqual({ ok: true, title: "Hello", text: "Good morning", host: "page.example.com", lookups: ["page.example.com"], to: ["93.184.216.34"] });
    if (runtime === "node") expect(got.asked).toBe("page.example.com");
    expect(got.zipped).toBe("Good morning");
    expect(got.jump).toEqual({ code: "blocked_address", lookups: ["page.example.com", "inside.example.com"], to: ["93.184.216.34"] });
    expect(got.otherName).toEqual({ code: "network", reached: 0 });
    expect(got.big).toBe("too_big");
    expect(got.bomb).toBe("too_big");
    expect(got.cut).toBe("network");
    expect(got.slow).toBe("timeout");
    expect(got.leftOpen).toBe(0);
  }, 30_000);
});
const CHILD = String.raw`
const https = require("node:https"), dns = require("node:dns/promises"), fs = require("node:fs"), path = require("node:path"), zlib = require("node:zlib");
const PUBLIC = "93.184.216.34";
let lookups = [], to = [], hosts = [], asked, reached = 0; const sockets = new Set();
const names = { "page.example.com": [[PUBLIC], ["127.0.0.1"]], "other.example.com": [[PUBLIC]], "inside.example.com": [["10.0.0.7"]] };
const turn = {};
// The name service answers with the public address first and with this machine afterwards.
dns.lookup = async (name) => { lookups.push(name); const all = names[name], n = turn[name] = (turn[name] ?? -1) + 1; return all[Math.min(n, all.length - 1)].map((address) => ({ address })); };
const fresh = () => { lookups = []; to = []; for (const name in turn) delete turn[name]; };
// The wire. It asks for the address exactly as the connection does, notes it, and leads to the stand-in below.
const real = https.request;
https.request = (options, back) => {
  const given = options.lookup;
  return real({ ...options, port: server.address().port, lookup: (name, how, done) => given(name, how, (error, found, family) => {
    const first = Array.isArray(found) ? found[0].address : found;
    to.push(first);
    if (first !== PUBLIC) return done(Error("not the checked address"));
    how.all ? done(null, [{ address: "127.0.0.1", family: 4 }]) : done(null, "127.0.0.1", 4);
  }) }, back);
};
const { fetchLink } = require("./app.cjs");
const html = "<title>Hello</title><p>Good morning</p>";
const server = https.createServer({ key: fs.readFileSync(path.join(__dirname, "key.pem")), cert: fs.readFileSync(path.join(__dirname, "cert.pem")) }, (req, res) => {
  reached++; hosts.push(req.headers.host); asked = req.socket.servername;
  const type = { "content-type": "text/html" };
  if (req.url === "/page") return res.writeHead(200, type).end(html);
  if (req.url === "/zipped") return res.writeHead(200, { ...type, "content-encoding": "gzip" }).end(zlib.gzipSync(html));
  if (req.url === "/bomb") return res.writeHead(200, { ...type, "content-encoding": "gzip" }).end(zlib.gzipSync(Buffer.alloc(9e6, 97)));
  if (req.url === "/jump") return res.writeHead(302, { location: "https://inside.example.com/" }).end();
  if (req.url === "/big") return res.writeHead(200, type).end(Buffer.alloc(3e6, 97));
  if (req.url === "/cut") { res.writeHead(200, { ...type, "content-length": "900" }); res.write("<p>Half"); return setTimeout(() => req.socket.destroy(), 50); }
  res.writeHead(200, type); res.write("<p>Wait");
});
server.on("secureConnection", (s) => { sockets.add(s); s.on("close", () => sockets.delete(s)); });
server.listen(0, "127.0.0.1", async () => {
  const got = {};
  const at = async (url, deps) => { fresh(); return fetchLink(url, deps); };
  const one = await at("https://page.example.com/page");
  got.page = { ok: one.ok, title: one.title, text: one.text, host: hosts[0], lookups, to };
  got.asked = asked;
  got.zipped = (await at("https://page.example.com/zipped")).text;
  got.jump = { code: (await at("https://page.example.com/jump")).code, lookups, to };
  reached = 0;
  got.otherName = { code: (await at("https://other.example.com/page")).code, reached };
  for (const name of ["big", "bomb", "cut"]) got[name] = (await at("https://page.example.com/" + name)).code;
  got.slow = (await at("https://page.example.com/slow", { timeoutMs: 400 })).code;
  for (let i = 0; sockets.size && i < 40; i++) await new Promise((done) => setTimeout(done, 50));
  got.leftOpen = sockets.size;
  console.log(JSON.stringify(got));
  process.exit(0);
});
`;

test("short unfinished markup keeps the visible words and final line break", () => {
  const page = "<p>Today</p>Read <i draft <b next<br>Tomorrow";
  expect(htmlToText(page).text).toBe("Today\n\nRead <i draft <b next\nTomorrow");
  expect(htmlToText("Start <span draft <li>Tea</li>").text).toBe("Start <span draft\n\n- Tea");
  expect(htmlToText("One <b draft <em>two</em>").text).toBe("One <b draft two");
  expect(fastest(page.repeat(20))).toBeLessThan(100);
});

test("custom elements do not swallow the rest of the article", () => {
  expect(htmlToText("<svg-icon></svg-icon><p>More words</p>").text).toContain("More words");
});

test("comment markers inside raw text leave the following paragraph visible", () => {
  for (const tag of ["script", "style"]) {
    expect(htmlToText(`<${tag}>s = "<!--"</${tag}><!--omit--><p>Keep</p>`).text).toBe("Keep");
  }
});

test("nested hidden containers stay hidden through the outer close", () => {
  for (const tag of ["template", "svg", "math", "object", "canvas"]) {
    const body = `<${tag}><${tag}>inner</${tag}>hidden<script>"</${tag}>"</script>still hidden</${tag}>`;
    expect(htmlToText(body + "<p>Keep</p>").text).toBe("Keep");
  }
});

test("a comment opener in a textarea is text", () => {
  expect(htmlToText("<textarea><!--</textarea><!--omit--><p>Keep</p>").text).toBe("<!--\n\nKeep");
});

for (const tag of ['<p title="<!--">', "<p title='> <!--'>"]) {
  test("a quoted attribute cannot start a comment in " + tag, () => {
    expect(htmlToText(tag + "Keep</p>").text).toBe("Keep");
  });
}

for (const body of [
  "<svg><style/></svg>", "<svg><title/></svg>", '<svg><script href="a.js"/></svg>',
  "<math><style/></math>", "<math><title/></math>", "<math><script/></math>",
  "<svg><canvas></svg>", "<template><svg></template>", '<noscript><iframe src="x"></noscript>',
]) {
  test("read the paragraph after " + body, () => {
    expect(htmlToText(body + "<p>Keep</p>").text).toBe("Keep");
  });
}

test("unmatched closing tags do not scan a deep container stack", () => {
  const page = "<template>" + "<svg>".repeat(60000) + "</canvas>".repeat(60000) + "</template><p>Keep</p>";
  const start = performance.now();
  expect(htmlToText(page).text).toBe("Keep");
  expect(performance.now() - start).toBeLessThan(1500);
}, 2000);

for (const opener of ['<p class="a"">', "<a title=Don't href=x>", '<a href=x">', '<a href="x>', "<![CDATA[it's]]>"]) {
  test("a stray quote leaves clean paragraphs after " + opener, () => {
    const page = opener + "Intro</p><p>One</p><p>Two</p><p>Three</p><p>Four</p><p>Five</p><script>hidden()</script>";
    const clean = htmlToText(page + "<p>End</p>").text;
    expect(clean.replace(/\s+/g, " ")).toBe("Intro One Two Three Four Five End");
    expect(htmlToText(page + '<p title="last">End</p>').text).toBe(clean);
  });
}

test("an apostrophe in unfinished markup stays visible", () => {
  expect(htmlToText("a <b it's fine<p>Keep</p><script>hidden()</script>").text).toBe("a <b it's fine\n\nKeep");
});

test("each quoted value has its own recovery point", () => {
  expect(htmlToText('<p title="2 > 1" id="x>Intro</p><p>Keep</p>').text).toBe("Intro\n\nKeep");
  expect(htmlToText('<p title="2 > 1 < 3">Keep</p>').text).toBe("Keep");
});

test("spaces around an attribute equals sign keep quoted angle brackets out of visible text", () => {
  for (const gap of [" ", "\t", " \r\n "]) {
    for (const quote of ['"', "'"]) {
      expect(htmlToText(`<p title${gap}=${gap}${quote}2 > 1${quote}>Visible</p>`).text).toBe("Visible");
    }
  }
});

test("a link too long after serialization stops before lookup", async () => {
  let lookups = 0;
  const result = await fetchLink("https://example.com/" + "א".repeat(400), {
    resolve: async () => { lookups++; return []; },
  });
  expect(result).toMatchObject({ ok: false, code: "bad_url" });
  expect(lookups).toBe(0);
});

test("a tag inside a quoted value stays in the attribute", () => {
  for (const quote of ['"', "'"]) {
    expect(htmlToText(`<p title=${quote}> <script>${quote}>Keep</p>`).text).toBe("Keep");
  }
});

test("touching attributes keep quoted markup out of the page text", () => {
  expect([htmlToText('<p title="x <script>"class="y">Keep</p>').text,
    htmlToText('<a title="More >"href="/x">Read</a>').text]).toEqual(["Keep", "Read"]);
});
