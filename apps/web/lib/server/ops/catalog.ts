import type { McpSession } from "@/convex/lib/connections/mcpClient";
import { isRecord } from "@/convex/lib/mcp/jsonrpc";
import type { Input } from "./connect";

export async function invoke(session: McpSession, name: string, args: Input) {
  const { isError, result } = await session.callTool(name, args);
  if (isError) throw Error("Tool unavailable");
  if (isRecord(result.structuredContent)) return result.structuredContent;
  const text = Array.isArray(result.content) && result.content.find((c) => c.type === "text")?.text;
  const parsed = text && JSON.parse(text);
  if (!isRecord(parsed)) throw Error("Invalid result");
  return parsed;
}

export async function catalog(session: McpSession, namespace: string) {
  const tools = await session.listTools();
  if (
    !tools.some((t) => t.name === "search" && t.annotations?.readOnlyHint === true) ||
    !tools.some((t) => t.name === "call")
  )
    throw Error("Catalog unavailable");
  const paths = new Map<string, string>();
  let offset = 0;
  for (let page = 0; page < 10; page++) {
    const { items, next } = await invoke(session, "search", { namespace, limit: 50, offset });
    if (!Array.isArray(items)) throw Error("Invalid catalog");
    for (const item of items) {
      if (typeof item?.path === "string" && item.path.startsWith("tools." + namespace + "."))
        paths.set(item.path, String(item.input ?? ""));
    }
    if (!isRecord(next) || typeof next.offset !== "number" || next.offset <= offset) break;
    offset = next.offset;
  }
  return paths;
}
export function outcome(envelope: Input) {
  const execution = envelope.execution;
  if (!isRecord(execution) || !isRecord(execution.value) || execution.value.ok !== true)
    throw Error("No successful result");
  return execution.value.value;
}
export async function memory(session: McpSession, a: Input) {
  const paths = await catalog(session, "nowledge-mem");
  const find = (names: string[]) =>
    names.map((name) => "tools.nowledge-mem." + name).find((name) => paths.has(name));
  const read = find(["memory_search", "memorySearch", "memory.search", "searchMemories", "search"]);
  const save = find([
    "memory_add",
    "memoryAdd",
    "memory.add",
    "memory_save",
    "saveMemory",
    "addMemory",
  ]);
  const canSave = Boolean(save);
  if (a.op === "status") return { canSave, available: Boolean(read) };
  if (typeof a.text !== "string" || !a.text.trim() || a.text.length > 2000)
    throw Error("Missing text");
  const search = a.op === "search";
  const path = search ? read : a.op === "save" && a.approved === true ? save : undefined;
  if (!path) throw Error("Unavailable");
  const input = search ? { query: a.text } : { content: a.text };
  const value = outcome(await invoke(session, "call", { calls: { path, input } }));
  if (!search) return { saved: true, canSave };
  const rows = isRecord(value)
    ? (value.memories ?? value.results ?? value.items ?? value.content ?? value)
    : value;
  const matches = (Array.isArray(rows) ? rows : [rows]).slice(0, 8).flatMap((row) => {
    const text = typeof row === "string" ? row : (row?.content ?? row?.text ?? row?.summary);
    const source = row?.source_pointer ?? row?.source ?? row?.id ?? row?.title;
    return typeof text === "string"
      ? [
          {
            text: text.slice(0, 2000),
            source: typeof source === "string" ? source.slice(0, 240) : path,
          },
        ]
      : [];
  });
  return { matches, canSave };
}
