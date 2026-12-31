import { expect, test } from "bun:test";
import { generateToken } from "@/convex/lib/mcp/token";
import { mcp } from "./mcp";

test("calendar tools explain an overlap and pass explicit confirmation through validation", async () => {
  const hits = [{ key: "block:1", title: "Break", at: 60000, minutes: 10 }];
  const token = generateToken();
  async function send(method: string, params = {}) {
    const response = await mcp(new Request("https://example.invalid", {
      method: "POST",
      headers: { authorization: "Bearer " + token },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    }), async (_, { op, a }) => {
      if (op === "auth") return {};
      if ("keepBoth" in (a as object)) {
        expect(a).toMatchObject({ keepBoth: hits });
        return { event: { title: "Read" } };
      }
      return { overlap: { hits, nearest: 660000 } };
    });
    expect(response.status).toBe(200);
    return response.json();
  }
  const { tools } = (await send("tools/list")).result;
  for (const name of ["calendar_create", "calendar_update"]) {
    const args = name === "calendar_create" ? { title: "Read", startsAtMs: 60000 }
      : { eventId: crypto.randomUUID(), startsAtMs: 60000 };
    const call = (extra = {}) => send("tools/call", { name, arguments: { ...args, ...extra } });
    const first = (await call()).result.structuredContent;
    expect(first.overlap.hits).toEqual(hits);
    expect(first.message).toContain("keepBoth");
    expect(tools.find((tool: { name: string }) => tool.name === name).inputSchema.properties.keepBoth.type).toBe("array");
    expect((await call({ keepBoth: hits })).result.structuredContent.event.title).toBe("Read");
    expect((await call({ keepBoth: true })).error.code).toBe(-32602);
    expect((await call({ keepBoth: hits, unknown: true })).error.code).toBe(-32602);
  }
});
