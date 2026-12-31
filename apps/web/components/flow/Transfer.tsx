import { callFlow } from "@/lib/insforge/flow/operations";
import { useEffect, useRef, useState } from "react";
import getInsforgeClient from "@/lib/insforge/client";
import { Button, useFlow } from "./ui";

export const kinds = [
  "Pages", "Tasks", "Events", "Habits", "Goals", "Coach talks", "Memories", "Reminders",
  "Quiet hours", "Settings", "Coach settings", "Rooms", "Study", "Templates", "Day history",
] as const;
type Kind = typeof kinds[number];
type Item = Record<string, unknown>;
type Book = Map<Kind, Item[]>;
const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });
const pause = () => new Promise<void>(resolve => setTimeout(resolve, 0));
const requireValid = (ok: boolean) => { if (!ok) throw Error("archive"); };

// ZIP method 0. Only our fixed names and uncompressed files are read. Nothing is extracted
// to disk, interpreted as HTML on import, or fetched from an address in the archive.
const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let bit = 0; bit < 8; bit++) n = (n >>> 1) ^ (n & 1 ? 0xedb88320 : 0);
  return n;
});
async function checksum(bytes: Uint8Array, stop: AbortSignal, prior = 0) {
  let crc = ~prior;
  for (let i = 0; i < bytes.length; i++) {
    if (i && !(i % 1048576)) {
      stop.throwIfAborted();
      await pause();
    }
    crc = (crc >>> 8) ^ crcTable[(crc ^ bytes[i]) & 255]!;
  }
  return (crc ^ -1) >>> 0;
}

// Strip relative account routes only. Keep this pattern in sync with my_things.
function portable(row: Item): Item {
  return JSON.parse(JSON.stringify(row, (name, value) => {
    if (/^(?:id|_id|.*_id|.*_token|token|password|api_key|authorization)$/i.test(name)) return undefined;
    return value;
  }).replace(/(["\s(<]|\\[nrt])\/(notes|tasks|rooms|conversations|habits|goals)\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\b/gi, "$1/$2"));
}

function heading(row: Item) {
  return String(row.title ?? row.name ?? row.label ?? row.local_date ?? row.content ?? "Details");
}
function words(value: unknown, indent = ""): string {
  if (Array.isArray(value)) return value.map(v => indent + "- " + words(v, indent + "  ")).join("\n");
  if (value && typeof value === "object") return Object.entries(value)
    .filter(([, v]) => v != null && (!Array.isArray(v) || v.length))
    .map(([k, v]) => {
      const field = k.replaceAll("_", " ");
      const date = typeof v === "number" && /(_at|_ms|^at|_until|target_date)$/.test(k);
      return indent + field + (typeof v === "object" ? "\n" : " — ") +
        (date ? new Date(v).toISOString() : words(v, indent + "  "));
    }).join("\n");
  return typeof value === "boolean" ? value ? "yes" : "no" : String(value);
}
const htmlText = (s: string) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
function summaryOf(size: (kind: Kind) => number, personal = true) {
  return kinds.filter(k => personal || k !== "Memories").map(k => count(k, size(k))).join(", ");
}
function counts(book: Book, personal = true) {
  return summaryOf(k => book.get(k)!.length, personal);
}
function count(k: Kind, n: number) {
  if (k === "Memories" && n === 1) return "1 memory";
  if (k === "Study") return n === 1 ? "1 study card" : n + " study cards";
  if (k === "Day history") return n === 1 ? "1 day" : n + " days";
  if (k === "Settings" || k === "Quiet hours" || k === "Coach settings") return k + (n ? " included" : " empty");
  const name = k.toLowerCase();
  return n + " " + (n === 1
    ? name.replace(/s$/, "") : name);
}

export async function makeZip(book: Book, stop: AbortSignal) {
  const parts: BlobPart[] = [], directory: BlobPart[] = [];
  let size = 0, central = 0;
  async function add(name: string, chunks: string[]) {
    const file = encoder.encode(name);
    let length = 0, crc = 0;
    const blocks: Blob[] = [];
    for (let i = 0; i < chunks.length; i += 40) {
      stop.throwIfAborted();
      const bytes = encoder.encode(chunks.slice(i, i + 40).join(""));
      length += bytes.length;
      requireValid(size + length + 65536 < 0xffffffff);
      crc = await checksum(bytes, stop, crc);
      blocks.push(new Blob([bytes]));
      await pause();
    }
    const local = new DataView(new ArrayBuffer(30)), entry = new DataView(new ArrayBuffer(46));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(12, 33, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, length, true);
    local.setUint32(22, length, true);
    local.setUint16(26, file.length, true);
    entry.setUint32(0, 0x02014b50, true);
    entry.setUint16(4, 20, true);
    new Uint8Array(entry.buffer, 6, 26).set(new Uint8Array(local.buffer, 4));
    entry.setUint32(42, size, true);
    parts.push(local.buffer, file, new Blob(blocks));
    directory.push(entry.buffer, file);
    size += 30 + file.length + length;
    central += 46 + file.length;
  }
  const html = [`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>My things</title><style>body{color-scheme:light dark;background:Canvas;color:CanvasText;max-width:48rem;margin:auto;padding:1rem;font:18px/1.6 system-ui;overflow-wrap:anywhere}pre{white-space:pre-wrap;font:inherit}summary{cursor:pointer;padding:.6rem 0}</style>
<h1>My things</h1><p>${counts(book)}</p><nav>${kinds.map((k,i)=>`<a href="#part${i}">${k}</a>`).join(" · ")}</nav>`];
  for (const [i, k] of kinds.entries()) {
    const rows = book.get(k)!;
    html.push(`<h2 id="part${i}">${k} (${rows.length})</h2>`);
    const md = ["# " + k];
    const json = ['{"format":"Tempo 1","kind":' + JSON.stringify(k) + ',"rows":['];
    for (const [index, source] of rows.entries()) {
      if (!(index % 80)) { stop.throwIfAborted(); await pause(); }
      const row = portable(source);
      const title = heading(row), body = words(row);
      md.push("\n\n## " + title + "\n\n" + body);
      json.push((index ? ",\n" : "\n") + JSON.stringify(row));
      html.push(`<details><summary>${htmlText(title)}</summary><pre dir="auto">${htmlText(body)}</pre></details>`);
    }
    json.push("\n]}");
    await add(k + ".md", md);
    await add(k + ".json", json);
  }
  html.push("</html>");
  await add("index.html", html);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, directory.length / 2, true);
  end.setUint16(10, directory.length / 2, true);
  end.setUint32(12, central, true);
  end.setUint32(16, size, true);
  return new Blob([...parts, ...directory, end.buffer], { type: "application/zip" });
}

export async function openZip(zip: Blob, stop: AbortSignal): Promise<Book> {
  const book: Book = new Map();
  let at = 0;
  for (const k of kinds) {
    for (const extension of [".md", ".json"]) {
      stop.throwIfAborted();
      const header = new DataView(await zip.slice(at, at + 30).arrayBuffer());
      const length = header.getUint32(18, true), name = k + extension;
      requireValid(header.getUint32(0, true) === 0x04034b50 && !header.getUint32(6, true)
        && header.getUint16(26, true) === name.length && !header.getUint16(28, true)
        && length === header.getUint32(22, true));
      at += 30;
      requireValid(await zip.slice(at, at + name.length).text() === name);
      at += name.length;
      requireValid(at + length <= zip.size);
      if (extension === ".json") {
        const bytes = new Uint8Array(await zip.slice(at, at + length).arrayBuffer());
        requireValid(await checksum(bytes, stop) === header.getUint32(14, true));
        const data = JSON.parse(decoder.decode(bytes));
        requireValid(data.format === "Tempo 1" && data.kind === k && Array.isArray(data.rows)
          && data.rows.every((r: unknown) => r && typeof r === "object" && !Array.isArray(r)));
        book.set(k, data.rows);
      }
      at += length;
    }
  }
  const footer = new DataView(await zip.slice(-22).arrayBuffer());
  requireValid(footer.getUint32(0, true) === 0x06054b50 &&
    footer.getUint16(10, true) === 2 * kinds.length + 1 &&
    footer.getUint32(16, true) + footer.getUint32(12, true) + 22 === zip.size);
  return book;
}

type Answer = { journals: number; memories: number; counts: Record<Kind, number>; now: number; rows: Item[]; added: boolean; conflict?: boolean };
async function request(expected: string, action: string, kind: Kind, options: Item, signal: AbortSignal) {
  signal.throwIfAborted();
  const client = getInsforgeClient();
  if (!client) throw Error("session");
  const { data, error } = await client.database.rpc("my_things", { expected, action, kind, options });
  signal.throwIfAborted();
  if (error || !data) throw Error("transfer");
  return data as Answer;
}

function previewNeedsCare(book: Book) {
  return book.get("Memories")?.length || book.get("Pages")?.some(row => row.page_type === "journal" ||
    (Array.isArray(row.history) && row.history.length > 0));
}

export function Transfer() {
  const { uid, reload } = useFlow();
  const [personal, choose] = useState(false);
  const [revision, refresh] = useState(0);
  const [summary, describe] = useState("");
  const [omitted, explain] = useState("");
  const [status, say] = useState("");
  const [busy, working] = useState(false);
  const [preview, show] = useState<Book>();
  const [ready, save] = useState<{ file: Blob; expires: number; pages: number }>();
  const current = useRef<AbortController | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const result = useRef<HTMLOutputElement>(null);
  useEffect(() => {
    if (!busy && status && document.activeElement === document.body) result.current?.focus();
  }, [busy, status]);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    describe(revision ? "Counting again…" : "");
    explain("");
    request(uid, "counts", "Pages", { kinds, personal }, signal)
      .then(({ counts, journals, memories }) => {
        describe(summaryOf(k => counts[k], personal));
        if (!personal) explain([
          journals && `${journals} journal page${journals === 1 ? "" : "s"} left out.`,
          memories && count("Memories", memories) + " left out.",
        ].filter(Boolean).join(" "));
      })
      .catch(() => { if (!signal.aborted) describe("Couldn’t count your things. Try again when you’re online."); });
    return () => controller.abort();
  }, [uid, personal, revision]);
  useEffect(() => () => current.current?.abort(), []);
  useEffect(() => {
    if (!ready) return;
    const timer = setTimeout(() => save(undefined), 86400000);
    return () => clearTimeout(timer);
  }, [ready]);

  async function run(job: (signal: AbortSignal) => Promise<void>) {
    if (current.current) return;
    const controller = new AbortController();
    current.current = controller;
    working(true);
    try { await job(controller.signal); }
    catch {
      say(controller.signal.aborted ? "Stopped. Anything already added stays here." :
        "Couldn’t finish. Keep your file and try again. Anything already added stays here.");
    } finally { current.current = null; working(false); }
  }
  // Check again before handing a prepared archive to the browser.
  async function pageRevision(signal: AbortSignal) {
    const { revision } = await callFlow<{ revision: number }>("pages", "private.revision", { account: uid });
    signal.throwIfAborted();
    if (!Number.isSafeInteger(revision)) throw Error("transfer");
    return revision;
  }
  async function deliver(copy: NonNullable<typeof ready>, signal: AbortSignal) {
    const { now } = await request(uid, "check", "Pages", {}, signal);
    if (now >= copy.expires || copy.pages !== await pageRevision(signal)) { save(undefined); say("This copy expired. Make a new one."); return; }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(copy.file);
    a.download = "My things.zip";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 0);
    say("Unzip the file and open index.html offline. You can download it again here for one day while this tab stays open.");
  }
  async function download(signal: AbortSignal) {
    save(undefined); show(undefined);
    const pages = await pageRevision(signal);
    const book: Book = new Map();
    for (const kind of kinds) {
      const rows: Item[] = [];
      let page: Answer;
      do {
        say(`Gathering ${kind.toLowerCase()}… ${rows.length} so far.`);
        page = await request(uid, "read", kind, { personal, offset: rows.length }, signal);
        rows.push(...page.rows);
      } while (page.rows.length === 40);
      book.set(kind, rows);
    }
    describe(counts(book, personal));
    say("Packing your files…");
    const archive = await makeZip(book, signal);
    const { now } = await request(uid, "check", "Pages", {}, signal);
    const copy = { file: archive, pages, expires: now + 86400000 };
    save(copy);
    await deliver(copy, signal);
  }
  async function bring(signal: AbortSignal) {
    if (!preview) return;
    let added = 0, kept = 0, conflicts = 0;
    for (const [kind, rows] of preview) {
      for (const [i, item] of rows.entries()) {
        say(`Bringing in ${kind.toLowerCase()}… ${i + 1} of ${rows.length}.`);
        const result = await request(uid, "add", kind, { item, personal: true }, signal);
        if (result.added) added++;
        else if (result.conflict) conflicts++;
        else kept++;
      }
    }
    say(`Added ${added}. Kept ${kept} already here.${conflicts ? ' ' + conflicts + ' could not be added because their place is taken. Keep the file.' : ''}`);
    show(undefined);
    refresh(n => n + 1); reload?.();
  }
  return <section className="set-card">
    <h2>My things</h2>
    <p aria-live="polite">{summary || "Counting your things…"}</p>
    {omitted && <p aria-live="polite">{omitted}</p>}
    <p>Pages include your notes. Links to your things lose their account addresses. Rooms include only your own messages.</p>
    <p>The file leaves out routines, course outlines, saved words, focus sessions, planned time blocks,
      task repeat rules, saved dashboards and cards or lists saved with coach answers.</p>
    <label className="row" style={{ fontSize: "max(1em, 17px)" }}><input type="checkbox" checked={personal} disabled={busy}
      onChange={e => { choose(e.target.checked); save(undefined); say(""); }} />
      Include my journal, past edits and memories</label>
    <p>These can hold private words. Anyone with the file can read it.</p>
    {busy ? <Button onClick={() => current.current?.abort()}>Stop</Button> : <>
      <Button onClick={() => run(download)}>Download my things</Button>
      {ready && <Button onClick={() => run(signal => deliver(ready, signal))}>Download again</Button>}
      <Button onClick={() => file.current?.click()}>Bring my things in</Button>
    </>}
    <input ref={file} hidden type="file" accept=".zip" aria-label="Choose my file" onChange={event => {
      const zip = event.target.files?.[0];
      event.target.value = "";
      if (zip) void run(async signal => {
        show(undefined); say("Reading your file…");
        const book = await openZip(zip, signal);
        signal.throwIfAborted();
        show(book); say("Check your file before adding anything.");
      });
    }} />
    <output ref={result} tabIndex={-1}>{status}</output>
    {preview && !busy && <>
      <h3>In this file</h3>
      <p>{counts(preview)}</p>
      {[...preview].filter(([, rows]) => rows.length).map(([k, rows]) =>
        <details key={k}><summary>{k}</summary>{rows.slice(0, 10).map((row, i) => <p key={i}>{heading(row)}</p>)}</details>)}
      <p>Matching things and your current settings stay as they are.</p>
      {previewNeedsCare(preview) && <p>This file includes private words. Adding them will save them in this account.</p>}
      <Button onClick={() => run(bring)}>Add to my account</Button>
      <Button onClick={() => { show(undefined); say(""); }}>Cancel</Button>
    </>}
  </section>;
}
