import { parseTempoBlocks, serializeTempoBlocks } from "@tempo/utils";
import { tempoFence } from "@/lib/editor/markdown-model";
import { fail, ulid } from "./contract";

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
