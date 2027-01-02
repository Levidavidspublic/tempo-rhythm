// Reads a request for words of danger without keeping one that is too large.
import { LINES } from "../ai/dose-lines";
import { type Danger, dangerScan, findDanger } from "../ai/help-scan";

/** Takes the message, the top "text" of a JSON object, out of a body that is too large to keep. */
function messageOf(take: (words: string) => void, finish: () => void) {
  // A second "text" would run into the first: "I want to die" and "t".
  let depth = 0;
  let quoted = false;
  let naming = false;
  let isKey = false;
  let key = "";
  let escaped = "";
  const plain = /[^"\\]+/y;
  return (part: string) => {
    for (let i = 0; i < part.length;) {
      const c = part[i];
      if (!quoted) {
        i++;
        if (c === '"') {
          quoted = true;
          isKey = depth === 1 && naming;
          if (isKey) [key, naming] = ["", false];
        } else if (c === "{" || c === "[") naming = ++depth === 1 && c === "{";
        else if (c === "}" || c === "]") depth--;
        else if (c === "," && depth === 1) naming = true;
        continue;
      }
      let words = "";
      if (escaped || c === "\\") {
        escaped += c;
        i++;
        if (escaped.length < (escaped[1] === "u" ? 6 : 2)) continue;
        try {
          words = JSON.parse(`"${escaped}"`);
        } catch {
          // A broken escape stands for nothing.
        }
        escaped = "";
      } else if (c === '"') {
        if (!isKey && depth === 1 && key === "text") finish();
        quoted = false;
        i++;
        continue;
      } else {
        plain.lastIndex = i;
        words = plain.exec(part)?.[0] ?? c;
        i += words.length;
      }
      if (isKey) key = (key + words).slice(0, 8);
      else if (depth === 1 && key === "text") take(words);
    }
  };
}

/**
 * The body as text, up to `keep` bytes. A larger one is not kept: only its message is read for danger, up to `most` bytes.
 * `unread`: it was larger than that or broke off, so nobody knows what stands in it.
 */
export async function readTurn(request: Request, keep: number, most: number): Promise<{ raw: string | null; danger: Danger | null; unread: boolean }> {
  if (!request.body) return { raw: "", danger: null, unread: false };
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let scan = dangerScan();
  let danger: Danger | null = null;
  const finish = () => {
    const next = scan.found(true);
    if (next && (!danger || next.risk === "clear")) danger = next;
    scan = dangerScan();
  };
  const feed = messageOf(words => scan.add(words), finish);
  let raw: string | null = "";
  let bytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > most) return { raw: null, danger: null, unread: true };
      if (bytes > keep && raw !== null) {
        feed(raw);
        raw = null;
      }
      const part = decoder.decode(value, { stream: true });
      if (raw === null) feed(part);
      else raw += part;
    }
  } catch {
    // For example the caller went away.
    return { raw: null, danger: null, unread: true };
  } finally {
    void reader.cancel().catch(() => {});
  }
  if (raw !== null) return { raw: raw + decoder.decode(), danger: null, unread: false };
  finish();
  return { raw, danger, unread: false };
}

/**
 * The fixed line beside the refusal of a screen that names somebody else, or nothing. Every text in the request is read, no
 * more than that. What is too large or broken was not read, and then the line comes in any case.
 */
export async function refusedHelp(request: Request): Promise<{ help?: string }> {
  if (!request.headers.has("x-tempo-person")) return {};
  const line = (hebrew: boolean) => ({ help: LINES.emergency[hebrew ? 1 : 0] });
  const { raw } = await readTurn(request, 512 * 1024, 1024 * 1024);
  if (raw === "") return {};
  const words: string[] = [];
  const collect = (value: unknown) => {
    if (typeof value === "string") words.push(value);
    else if (value && typeof value === "object") Object.values(value).forEach(collect);
  };
  try {
    if (raw === null) throw Error("Too large");
    collect(JSON.parse(raw));
  } catch {
    return line(raw === null ? /^he\b/i.test(request.headers.get("accept-language") ?? "") : /\p{Script=Hebrew}/u.test(raw));
  }
  const danger = findDanger(words.join("\n"));
  return danger ? line(/\p{Script=Hebrew}/u.test(danger.words)) : {};
}
