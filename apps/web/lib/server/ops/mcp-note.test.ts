import { expect, test } from "bun:test";
import { generateToken } from "@/convex/lib/mcp/token";
import { mcp } from "./mcp";

test("MCP indexes live task fences in characters and ignores examples", async () => {
  const id = "blk_01K5F3Z8Q2C9P4Q6R8T0V2X4Z6";
  const block = { type: "task", id, v: 1, data: { status: "later", title: "Read", order: 1, inelastic: false } };
  const fence = "```json tempo\n" + JSON.stringify(block) + "\n```";
  const prefix = "📚\n~~~~\n" + fence + "\n~~~~\n";
  const args = { noteId: crypto.randomUUID(), body: prefix + fence };
  let links: unknown;
  await mcp(new Request("https://example.invalid/api/mcp", {
    method: "POST",
    headers: { authorization: "Bearer " + generateToken() },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "note_update", arguments: args } }),
  }), async (_, input) => {
    if (input.op === "note_update") links = (input.a as Record<string, unknown>).links;
    return {};
  });
  expect(links).toEqual([{ id, start: Array.from(prefix).length + 1, source: fence }]);
});
