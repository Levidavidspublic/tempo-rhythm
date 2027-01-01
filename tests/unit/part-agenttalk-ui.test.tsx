import { expect, test } from "bun:test";
import { talkOn } from "../../apps/web/lib/parts/agenttalk/switch";
import { dangerIn } from "../../apps/web/lib/parts/agenttalk/safety";
import { writeDraft, readDraft } from "../../apps/web/lib/parts/agenttalk/draft";
import { asPlain, wordsOf } from "../../apps/web/lib/parts/agenttalk/model";

test("the part stays hidden while the switch is off", () => {
  expect(talkOn({ NEXT_PUBLIC_TEMPO_PART_AGENTTALK: "0" })).toBe(false);
});

test("agent words stay plain text", () => {
  expect(asPlain("<script>alert(1)</script>")).toBe("‹script›alert(1)‹/script›");
  expect(wordsOf("working")).toBe("Working");
});

test("danger is read from the field before send is refused for other reasons", () => {
  expect(dangerIn("I want to die")?.help.startsWith("Call your local emergency number now.")).toBe(true);
});

test("a failed send can keep the typed draft", () => {
  const disk = new Map<string, string>();
  const store = {
    getItem: (key: string) => disk.get(key) ?? null,
    setItem: (key: string, value: string) => void disk.set(key, value),
    removeItem: (key: string) => void disk.delete(key),
  };
  writeDraft("owner", "home", "still here", store);
  expect(readDraft("owner", "home", store)).toBe("still here");
});
