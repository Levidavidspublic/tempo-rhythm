import { describe, expect, test } from "bun:test";
import { parseHome } from "./address";
import { acceptBridge } from "./bridge";

const home = parseHome("https://tempo.example", false);

describe("bridge", () => {
  test("accepts only the fixed list from the Tempo page", () => {
    expect(acceptBridge(JSON.stringify({ type: "ready" }), "https://tempo.example/", home, false, true)).toEqual({
      type: "ready",
    });
    expect(acceptBridge(JSON.stringify({ type: "steal" }), "https://tempo.example/", home, false, true)).toBeNull();
    expect(
      acceptBridge(
        JSON.stringify({
          type: "steal",
          items: [{ id: "1", kind: "task", dueAt: 1, targetId: "t", state: "sent" }],
          settings: null,
        }),
        "https://tempo.example/",
        home,
        false,
        true,
      ),
    ).toBeNull();
    expect(acceptBridge(JSON.stringify({ type: "ready" }), "https://other.example/", home, false, true)).toBeNull();
    expect(acceptBridge(JSON.stringify({ type: "ready" }), "https://tempo.example/", home, false, false)).toBeNull();
  });

  test("drops password fields and unknown reminder shapes", () => {
    const draft = acceptBridge(
      JSON.stringify({ type: "draft", fields: { note: "hello", password: "nope" } }),
      "https://tempo.example/brain-dump",
      home,
      false,
      true,
    );
    expect(draft).toEqual({ type: "draft", fields: { note: "hello" } });
    expect(
      acceptBridge(
        JSON.stringify({ type: "reminders", items: [{ id: "1" }], settings: null }),
        "https://tempo.example/",
        home,
        false,
        true,
      ),
    ).toBeNull();
  });
});
