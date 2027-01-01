// Reads a request for words of danger without keeping one that is too large.
import { type Danger, dangerScan, findDanger } from "../ai/help-scan";

export const concernIn = (text: string, earlier: readonly string[] = []) => findDanger(text, earlier)?.risk ?? null;

/** Decode at most the allowed prefix, even when one network chunk crosses the limit. */
export async function* readPrefix(request: Request, most: number) {
  if (!request.body) return;
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        yield { part: decoder.decode(), bytes };
        return;
      }
      const remaining = most - bytes;
      bytes += value.byteLength;
      yield { part: decoder.decode(value.subarray(0, remaining), { stream: true }), bytes };
      if (bytes >= most) return;
    }
  } finally {
    void reader.cancel().catch(() => {});
  }
}

/** Takes the message, the top "text" of a JSON object, out of a body that is too large to keep. */
function messageOf(take: (words: string) => void) {
  // A second "text" would run into the first: "I want to die" and "t".
  let closed = false;
  let depth = 0;
  let quoted = false;
  let naming = false;
  let isKey = false;
  let key = "";
  let escaped = "";
  const plain = /[^"\\]+/y;
  return (part: string) => {
    for (let i = 0; i < part.length && !closed;) {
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
        closed = !isKey && depth === 1 && key === "text";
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
    return closed;
  };
}

/**
 * The body as text, up to `keep` bytes. A larger one is not kept: only its message is read for danger, up to `most` bytes.
 * Above `firstTextLimit`, also preserve the first text field even if a duplicate hides it in JSON.parse.
 * `unread`: it was larger than that or broke off, so nobody knows what stands in it.
 */
export async function readTurn(request: Request, keep: number, most: number, firstTextLimit = keep): Promise<{ raw: string | null; danger: Danger | null; unread: boolean }> {
  if (!request.body) return { raw: "", danger: null, unread: false };
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  const scan = dangerScan();
  const feed = messageOf(scan.add);
  let raw: string | null = "";
  let bytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > keep && raw !== null) {
        feed(raw);
        raw = null;
      }
      if (bytes > most) {
        // Only a complete message can have a reading. The request itself is still unread.
        const closed = feed(decoder.decode(value.subarray(0, most - (bytes - value.byteLength)), { stream: true }));
        return { raw: null, danger: closed ? scan.found(true) : null, unread: true };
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
  if (raw !== null) {
    raw += decoder.decode();
    if (bytes <= firstTextLimit) return { raw, danger: null, unread: false };
    feed(raw);
  }
  return { raw, danger: scan.found(true), unread: false };
}
