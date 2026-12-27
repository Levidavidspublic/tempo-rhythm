import { parseTempoBlocks, serializeTempoBlocks } from "@tempo/utils";
import { newBlockId, tempoFence } from "@/lib/editor/markdown-model";
import { fail, ulid } from "./contract";

// The codec flags later copies as broken. Validate each in isolation so
// unrelated damaged fences and every byte outside the copies stay intact.
export function uniqueTaskIds(body: string) {
  const segments = parseTempoBlocks(body);
  const taken = new Set(segments.flatMap(part => part.kind === "valid" ? [part.block.id] : []));
  const meta = segments.find(part => part.kind === "valid" && part.block.type === "page-meta");
  let header = meta?.kind === "valid" ? JSON.stringify(meta.block) : undefined;
  for (const part of segments) {
    if (part.kind !== "broken" || (part.errorCode !== "duplicate_id" && part.errorCode !== "duplicate_page_meta")) continue;
    const [copy] = parseTempoBlocks(part.source);
    if (copy?.kind !== "valid") continue;
    if (copy.block.type === "page-meta" && header) {
      // A different header is just literal text. Keep its JSON visible and
      // inert, including any Markdown punctuation in the tag names.
      const value = JSON.stringify(copy.block);
      part.source = value === header ? "" : "\n" + value.replace(/[\\`*_[\]<>~&]/g, "\\$&") + "\n\n";
      continue;
    }
    let id = newBlockId();
    while (taken.has(id)) id = newBlockId();
    taken.add(id);
    const ending = part.source.match(/(\r\n?|\n)$/)?.[0] ?? "";
    const repaired = { ...copy.block, id };
    if (repaired.type === "page-meta") header = JSON.stringify(repaired);
    part.source = tempoFence(repaired).trimEnd() + ending;
  }
  return serializeTempoBlocks(segments);
}

export function toggleBlock(body: string, id: string) {
  const segments = parseTempoBlocks(body);
  const found = segments.find((s) => s.kind === "valid" && s.block.id === id);
  if (found?.kind !== "valid" || found.block.type !== "task") return fail("missing");
  const block = found.block,
    done = block.data.status !== "done";
  found.source = tempoFence({
    ...block,
    data: {
      ...block.data,
      status: done ? "done" : "later",
      doneAt: done ? new Date().toISOString() : null,
    },
  });
  return serializeTempoBlocks(segments);
}
export function independent(body: string) {
  return serializeTempoBlocks(
    parseTempoBlocks(body).map((s) =>
      s.kind === "valid" ? { ...s, source: tempoFence({ ...s.block, id: `blk_${ulid()}` }) } : s
    )
  );
}

// Keep visually blank pages valid for the nonempty Markdown field.
export function emptyPage(pageType: "plain" | "project" | "daily" | "weekly", date?: string) {
  return (
    tempoFence({
      type: "page-meta",
      v: 1,
      id: "blk_" + ulid(),
      data: { pageType, date, tags: [] },
    }) + "\n"
  );
}

function opening(line: string) {
  return /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
}

function closes(line: string, marker: string) {
  const end = /^ {0,3}(`{3,}|~{3,})[ \t]*\r?$/.exec(line)?.[1];
  return !!end && end.startsWith(marker);
}

// Let the textarea handle Enter until the caret has passed the closing fence.
export function insideFence(text: string, offset: number) {
  const lines = text.split("\n");
  const marker = opening(lines[0]);
  return !!marker && (offset < text.length || lines.length === 1 || !closes(lines[lines.length - 1], marker));
}

export function markdownBlocks(body: string) {
  const lines = body.split("\n");
  const blocks: string[] = [];
  let start = 0;
  for (let i = 0; i < lines.length; i++) {
    const marker = opening(lines[i]);
    if (marker) {
      if (i > start) blocks.push(lines.slice(start, i).join("\n"));
      start = i;
      while (++i < lines.length && !closes(lines[i], marker)) {
        // Blank lines and list markers are literal inside a fence.
      }
      blocks.push(lines.slice(start, i + 1).join("\n"));
      if (/^\r?$/.test(lines[i + 1]) && i + 2 < lines.length) i++;
      start = i + 1;
    } else if (i > start && /^\r?$/.test(lines[i]) && i + 1 < lines.length) {
      blocks.push(lines.slice(start, i).join("\n"));
      start = i + 1;
    } else if (i > start && /^[-*] \[[ xX]\] /.test(lines[i])) {
      blocks.push(lines.slice(start, i).join("\n"));
      start = i;
    }
  }
  if (start < lines.length) blocks.push(lines.slice(start).join("\n"));
  return blocks;
}

export function checklist(text: string) {
  return /^[-*] \[([ xX])\] ([^\n]*)(\n?)$/.exec(text);
}

// Parse only the field that changed. An unfinished fence must never see its neighbours.
export function markdownEdit(previous: string, value: string, cursor: number) {
  const marker = opening(previous.split("\n", 1)[0]);
  // Typing the closing line by hand completes the existing pair.
  if (
    marker && value.slice(cursor) === "\n" + marker &&
    value.slice(0, cursor).endsWith("\n" + marker) &&
    previous.endsWith("\n" + marker) && previous.length + 1 === value.length
  ) {
    value = value.slice(0, cursor);
  }
  const parts = markdownBlocks(value);
  let index = 0;
  let start = 0;
  for (let i = 1; i < parts.length; i++) {
    // A soft split uses one newline and a paragraph break uses two.
    const next = value.indexOf(parts[i], start + parts[i - 1].length + 1);
    if (next > cursor) break;
    start = next;
    index = i;
  }
  const last = parts[parts.length - 1];
  if (insideFence(last, last.length)) {
    parts[parts.length - 1] += "\n" + opening(last);
  }
  const prefix = checklist(parts[index]) ? 6 : 0;
  return { parts, index, offset: Math.max(0, cursor - start - prefix) };
}

export function moveBlock(blocks: string[], from: number, to: number) {
  const next = [...blocks];
  if (from >= 0 && from < next.length && to >= 0 && to < next.length) {
    next.splice(to, 0, ...next.splice(from, 1));
  }
  return next;
}

export function pageLink(id: string, title: string) {
  return "[" + title.replace(/[\\[\]]/g, "\\$&").replace(/[\r\n]/g, " ") + "](/notes/" + id + ")";
}

// Apply only changes made in Tasks since the draft's base. Match by block
// identity, so moving a task, changing its heading or cutting it stays local.
export function mergeTaskChanges(before: string, incoming: string, draft: string) {
  function tasks(body: string) {
    return new Map(parseTempoBlocks(body).flatMap(p =>
      p.kind === "valid" && p.block.type === "task" ? [[p.block.id, { data: p.block.data, source: p.source }] as const] : []
    ));
  }
  const prior = tasks(before);
  const remote = tasks(incoming);
  const parts = parseTempoBlocks(draft);
  for (const part of parts) {
    if (part.kind !== "valid" || part.block.type !== "task") continue;
    const { id, data } = part.block;
    const old = prior.get(id);
    const fresh = remote.get(id);
    if (!old || !fresh || old.source === fresh.source) continue;
    const ending = part.source.match(/(\r\n?|\n)$/)?.[0] ?? "";
    if (part.source.trimEnd() === old.source.trimEnd()) {
      part.source = fresh.source.trimEnd() + ending;
      continue;
    }
    const next = { ...data };
    if (data.title === old.data.title) next.title = fresh.data.title;
    if (fresh.data.status !== old.data.status || fresh.data.doneAt !== old.data.doneAt) {
      next.status = fresh.data.status;
      next.doneAt = fresh.data.doneAt;
    }
    part.source = tempoFence({ ...part.block, data: next }).trimEnd() + ending;
  }
  return serializeTempoBlocks(parts);
}
