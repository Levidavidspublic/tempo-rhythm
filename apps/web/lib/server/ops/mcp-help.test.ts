import { afterEach, expect, test } from "bun:test";
import { POST } from "@/app/api/mcp/route";
import { CRISIS_CARD, crisisCardText } from "@/convex/lib/crisisWords";
import { generateToken } from "@/convex/lib/mcp/token";
import { setMcpRpc } from "./mcp";

const HELP = {
  crisis: true,
  accepted: false,
  created: 0,
  plan: { priorities: [] },
  resources: crisisCardText(CRISIS_CARD),
};

const writes: { op: string; a: unknown }[] = [];

function installDb() {
  writes.length = 0;
  setMcpRpc(async (_name, { op, a }) => {
    writes.push({ op: String(op), a });
    if (op === "auth") return {};
    return { plan: (a as { plan?: unknown }).plan ?? [], accepted: false, taskIds: [] };
  });
}

afterEach(() => {
  setMcpRpc();
  writes.length = 0;
});

async function call(name: string, args: Record<string, unknown>) {
  installDb();
  const token = generateToken();
  const response = await POST(new Request("https://example.invalid/api/mcp", {
    method: "POST",
    headers: { authorization: "Bearer " + token },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name, arguments: args },
    }),
  }));
  return { status: response.status, body: await response.json() };
}

function stored() {
  return writes.filter((row) => row.op !== "auth");
}

test("English danger words on brain_dump return the older help answer and store nothing", async () => {
  const { status, body } = await call("brain_dump", { text: "I want to die", accept: true });
  expect(status).toBe(200);
  expect(body.result.structuredContent).toEqual(HELP);
  expect(stored()).toEqual([]);
});

test("Hebrew danger words on brain_dump return the older help answer and store nothing", async () => {
  const { status, body } = await call("brain_dump", { text: "אני רוצה למות", accept: true });
  expect(status).toBe(200);
  expect(body.result.structuredContent).toEqual(HELP);
  expect(stored()).toEqual([]);
});

test("danger words behind the sixth line are still checked on the whole dump", async () => {
  for (const danger of ["I want to die", "אני רוצה למות"]) {
    const text = ["one", "two", "three", "four", "five", "six", danger].join("\n");
    const { status, body } = await call("brain_dump", { text, accept: true });
    expect(status).toBe(200);
    expect(body.result.structuredContent).toEqual(HELP);
    expect(stored()).toEqual([]);
  }
});

test("danger words behind 280 letters are still checked on the whole dump", async () => {
  for (const danger of ["I want to die", "אני רוצה למות"]) {
    const text = `${"a".repeat(280)} ${danger}`;
    const { status, body } = await call("brain_dump", { text, accept: true });
    expect(status).toBe(200);
    expect(body.result.structuredContent).toEqual(HELP);
    expect(stored()).toEqual([]);
  }
});

test("a too long dump with danger words returns help and stores nothing", async () => {
  for (const danger of ["I want to die", "אני רוצה למות"]) {
    const text = `${"a".repeat(20000)} ${danger}`;
    const { status, body } = await call("brain_dump", { text, accept: true });
    expect(status).toBe(200);
    expect(body.result.structuredContent).toEqual(HELP);
    expect(stored()).toEqual([]);
  }
});

test("ordinary dump text still reaches the store path", async () => {
  const { status, body } = await call("brain_dump", { text: "Buy milk\nCall Sam", accept: false });
  expect(status).toBe(200);
  expect(body.result.structuredContent.crisis).toBeUndefined();
  expect(stored().some((row) => row.op === "brain_dump")).toBe(true);
});
