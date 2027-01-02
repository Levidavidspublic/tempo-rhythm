import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { calendar } from "@/lib/insforge/flow/dates";
import { Explore } from "./Explore";
import { Personal } from "./Personal";
import { Context, type View } from "./ui";

function draw(screen: "history" | "activity", rows = {}) {
  const view = {
    screen, mock: true, day: "2026-12-27", cal: calendar("America/New_York"), prefs: {},
    rows: {
      conversations: [], messages: [], tasks: [], notes: [], habits: [], habit_check_ins: [],
      goals: [], focus_blocks: [], ...rows,
    },
  } as unknown as View;
  return renderToStaticMarkup(
    <Context.Provider value={view}>
      {screen === "history" ? <Personal /> : <Explore />}
    </Context.Provider>
  );
}

test("empty lists explain where to start", () => {
  expect(draw("history")).toContain("Start a conversation");
  expect(draw("activity")).toContain("Add a task");
});

test("conversation choices keep their titles and wait for a selection", () => {
  const html = draw("history", {
    conversations: [{ _id: "a", title: "שלום" }, { _id: "b" }],
    messages: [{ conversationId: "a", content: "Inside" }],
  });
  expect(html).toContain("<bdi>שלום</bdi>");
  expect(html).toContain("<bdi>Conversation</bdi>");
  expect(html.match(/aria-pressed="false"/g)).toHaveLength(2);
  expect(html).toContain("Choose a conversation");
  expect(html).not.toContain("Inside");
});

test("activity groups newest first across local midnight and isolates titles", () => {
  const midnight = Date.parse("2026-12-27T05:00Z");
  const html = draw("activity", {
    notes: [{ _id: "a", title: "Earlier", updatedAt: midnight - 1 }],
    tasks: [{ _id: "b", title: "שלום", updatedAt: midnight }],
    goals: [{ _id: "c", title: "Newest", updatedAt: midnight + 60000 }],
  });
  expect(html).toMatch(/Today.*Newest.*00:01.*<bdi>שלום<\/bdi>.*00:00.*26 December 2026.*Earlier.*23:59/);
  expect(html.match(/Today/g)).toHaveLength(1);
});
