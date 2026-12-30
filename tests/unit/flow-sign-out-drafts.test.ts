import { expect, test } from "bun:test";
import { discardWork } from "../../apps/web/lib/self/discard";

function storage(items: Record<string, string>) {
  return {
    get length() { return Object.keys(items).length; },
    key: (i: number) => Object.keys(items)[i] ?? null,
    getItem: (key: string) => items[key] ?? null,
    removeItem: (key: string) => { delete items[key]; },
  };
}

test("chosen sign-out clears this person's chat names and tab drafts, keeping preferences", () => {
  const local = {
    "tempo:coach:live:fern:name:1": "Plants",
    "tempo:coach:live:fern:name:2": "Flowers",
    "tempo:coach:live:fern2:name:1": "Music",
    "tempo-theme": "dark",
  };
  const tab = {
    "tempo:flow:tab:v1": JSON.stringify({ owner: "fern", data: "Notes" }),
    "tempo:tasks:draft": "Water plants",
    "tempo:brain-dump:session": "Bluebells",
  };
  discardWork("fern", { localStorage: storage(local), sessionStorage: storage(tab) });
  expect(tab).toEqual({});
  expect(local).toEqual({ "tempo:coach:live:fern2:name:1": "Music", "tempo-theme": "dark" });
});

test("a later person's tab stays intact even if browser storage is unavailable", () => {
  const tab = { "tempo:flow:tab:v1": JSON.stringify({ owner: "lily", data: "Notes" }) };
  discardWork("fern", {
    get localStorage(): Storage { throw Error("unavailable"); },
    sessionStorage: storage(tab),
  });
  expect(tab["tempo:flow:tab:v1"]).toContain("Notes");
});

test("sign-out removes offline, appearance and account data only for the departing person", () => {
  for (const active of ["fern", "fern2"]) {
    const local = {
      "tempo:offline:active": active,
      "tempo:offline:v1:fern": "private",
      "tempo:offline:v1:fern2": "other",
      "tempo:looks:v1:fern": "private",
      "tempo:looks:v1:fern2": "other",
      "tempo:looks:opening": "dark",
    };
    const tab = {
      "tempo:tasks:accounts:draft:fern": "private",
      "tempo:flow:tab:v1": JSON.stringify({ owner: "fern2" }),
    };
    discardWork("fern", { localStorage: storage(local), sessionStorage: storage(tab) });
    expect(local).toEqual({
      ...(active === "fern2" ? { "tempo:offline:active": active } : {}),
      "tempo:offline:v1:fern2": "other",
      "tempo:looks:v1:fern2": "other",
    });
    expect(tab).toEqual({ "tempo:flow:tab:v1": JSON.stringify({ owner: "fern2" }) });
  }
});
