import { describe, expect, test } from "bun:test";
import Page from "../../apps/web/app/roadmap/page";
import { POST } from "../../apps/web/app/api/roadmap/route";
import GoalLink, { preview } from "../../apps/web/components/parts/roadmap/GoalLink";
import { Context } from "../../apps/web/components/flow/ui";
import { operations } from "../../apps/web/lib/insforge/flow/operations";
import { practice } from "../../apps/web/lib/insforge/flow/practice";
import { coming } from "../../apps/web/lib/parts/roadmap/coming";
import type { Command, Snapshot } from "../../apps/web/lib/parts/roadmap/model";
import { roadmapFallback } from "../../apps/web/lib/self/discard";

const web = import.meta.dir + "/../../apps/web";
const { renderToStaticMarkup } = require(Bun.resolveSync("react-dom/server", web));
const { createElement } = require(Bun.resolveSync("react", web));
const { NextRequest } = require(Bun.resolveSync("next/server", web));

function request(agent = false) {
  return new NextRequest("https://example.invalid/api/roadmap", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-tempo-session": "1",
      ...(agent ? { authorization: "Bearer practice" } : {}),
    },
    body: JSON.stringify({ op: "mine" }),
  });
}

function link(id: string, selected = id) {
  const value = {
    uid: crypto.randomUUID(),
    rows: { goals: [{ _id: id, title: "Garden" }] },
  };
  return renderToStaticMarkup(
    createElement(Context.Provider, { value }, createElement(GoalLink, { goalId: selected })),
  );
}

function fixture() {
  const { account, client } = practice();
  const uid = account.user.id;
  const id = crypto.randomUUID();
  const items: Snapshot["items"] = [];
  const calls: string[] = [];
  const opened: string[][] = [];
  const writes: Promise<unknown>[] = [];
  const flow: Parameters<typeof preview>[0] = {
    uid,
    client,
    ...operations(client, uid, () => {}),
    run(write, after) {
      writes.push(write().then(() => after?.()));
    },
    go(screen, key) {
      opened.push([screen, key ?? ""]);
    },
  };
  async function send(command: Command) {
    calls.push(command.op);
    if (command.op === "save" && command.kind === "path") {
      expect(command.uid).toBe(uid);
      if (items.length) throw 409;
      items.push({ ...command, revision: crypto.randomUUID() });
    }
    return { uid, items };
  }
  return {
    flow,
    id,
    send,
    calls,
    opened,
    writes,
    tasks: () => client.list(uid, "tasks"),
  };
}

describe.serial("Roadmap", () => {
  test("off is absent, on renders only the plan and admits no anonymous or bearer session", async () => {
    const flag = "NEXT_PUBLIC_TEMPO_PART_ROADMAP";
    const before = process.env[flag];
    const id = crypto.randomUUID();
    try {
      delete process.env[flag];
      await expect(Page()).rejects.toThrow("404");
      expect((await POST(request())).status).toBe(404);
      expect(link(id)).toBe("");
      process.env[flag] = "1";
      const markup = renderToStaticMarkup(await Page());
      expect(markup.replace(/<[^>]+>/g, "")).toBe(
        "TempoRoadmapWhat is coming" + coming.flat().join(""),
      );
      expect(markup).not.toMatch(/button|form|api\/roadmap/);
      expect(link(id)).toContain("Preview goal path");
      expect(link(id, crypto.randomUUID())).toBe("");
      for (const agent of [false, true]) {
        const result = await POST(request(agent));
        expect(result.status).toBe(403);
        expect(result.headers.get("cache-control")).toContain("no-store");
      }
    } finally {
      if (before === undefined) delete process.env[flag];
      else process.env[flag] = before;
    }
  });

  test("five editable stations survive close and reload, scoped to the verified account and goal", async () => {
    const { flow, id, send, calls, tasks } = fixture();
    const store = new Map<string, string>();
    const prior = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage");
    Object.defineProperty(globalThis, "sessionStorage", {
      configurable: true,
      value: {
        getItem: store.get.bind(store),
        setItem: store.set.bind(store),
        removeItem: store.delete.bind(store),
      },
    });
    try {
      const draft = await preview(flow, id, "Garden", send);
      expect(draft.value.stations).toHaveLength(5);
      const edited = {
        ...draft.value,
        stations: draft.value.stations.map((s, i) => ({
          ...s,
          step: "  Step " + i + "\n",
        })),
      };
      expect(draft.keep(edited)).toBe(true);
      expect(store.size).toBe(1);
      expect((await preview(flow, id, "Garden", send)).value).toEqual(edited);
      expect((await preview(flow, crypto.randomUUID(), "Garden", send)).value).not.toEqual(edited);
      const other = fixture();
      expect((await preview(other.flow, id, "Garden", other.send)).value).not.toEqual(edited);
      await expect(preview(other.flow, id, "Garden", send)).rejects.toBe(403);
      expect(calls.every((op) => op === "mine")).toBe(true);
      expect(await tasks()).toHaveLength(0);
    } finally {
      if (prior) Object.defineProperty(globalThis, "sessionStorage", prior);
      else Reflect.deleteProperty(globalThis, "sessionStorage");
    }
  });

  test("one explicit yes saves the edited path once and opens its first task after creation", async () => {
    const { flow, id, send, calls, opened, writes, tasks } = fixture();
    const draft = await preview(flow, id, "Garden", send);
    draft.value.stations[0].step = "Find a pot";
    expect(opened).toEqual([]);
    for (let i = 0; i < 2; i++) draft.confirm(draft.value, () => {});
    expect(opened).toEqual([]);
    await Promise.all(writes);
    expect(calls).toEqual(["mine", "save"]);
    expect((await tasks()).map((t) => t.title)).toEqual(["Find a pot"]);
    expect(opened).toEqual([["tasks", (await tasks())[0]._id]]);
    const saved = await preview(flow, id, "Garden", send);
    expect(saved.confirmed).toBe(true);
    expect(saved.value).toEqual(draft.value);
  });

  test("a failed task leaves words and the saved path available to retry", async () => {
    const { flow, id, send, opened, writes, tasks, calls } = fixture();
    const draft = await preview(
      {
        ...flow,
        create: async () => {
          throw 503;
        },
      },
      id,
      "Garden",
      send,
    );
    draft.value.stations[0].step = "Plant seeds";
    draft.keep(draft.value);
    try {
      draft.confirm(draft.value, () => {});
      await expect(writes[0]).rejects.toBe(503);
      expect(opened).toEqual([]);
      const retry = await preview(flow, id, "Garden", send);
      expect(retry.value).toEqual(draft.value);
      retry.confirm(retry.value, () => {});
      await writes[1];
      expect(await tasks()).toHaveLength(1);
      expect(opened).toEqual([["tasks", id]]);
      expect(calls).toEqual(["mine", "save", "mine"]);
    } finally {
      roadmapFallback.delete(`tempo:roadmap:goal:${flow.uid}:${id}`);
    }
  });

  test("a lost path receipt can be retried without replacing a different draft", async () => {
    const { flow, id, send, opened, writes, tasks, calls } = fixture();
    let lost = true;
    const draft = await preview(flow, id, "Garden", async (command) => {
      const result = await send(command);
      if (command.op === "save" && lost) {
        lost = false;
        throw 503;
      }
      return result;
    });
    draft.confirm(draft.value, () => {});
    await expect(writes[0]).rejects.toBe(503);
    expect(opened).toEqual([]);
    expect(await tasks()).toHaveLength(0);
    draft.confirm({ ...draft.value, start: "A different start" }, () => {});
    await expect(writes[1]).rejects.toBe(409);
    expect(await tasks()).toHaveLength(0);
    draft.confirm(draft.value, () => {});
    await writes[2];
    expect(calls).toEqual(["mine", "save", "save", "mine"]);
    expect(opened).toEqual([["tasks", id]]);
    expect(await tasks()).toHaveLength(1);
  });
});
