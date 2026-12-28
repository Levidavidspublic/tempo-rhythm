import { expect, test } from "bun:test";
import { createElement } from "../../apps/web/node_modules/react";
import { renderToStaticMarkup } from "../../apps/web/node_modules/react-dom/server";
import { visibleTurns } from "../../apps/web/components/chat/UniversalChat";
import { spokenText } from "../../apps/web/components/chat/ReadAloudButton";
import { ReplyHelp } from "../../apps/web/components/coach-crisis/Help";
import { conversationRoute } from "../../apps/web/lib/ai/crisis";
import { doseReply, medicineWords } from "../../apps/web/lib/ai/dose";
import { stuckRoute } from "../../apps/web/lib/ai/stuck-dose";

const lines = "If you can't breathe, have chest pain, swelling of the face or throat, or feel faint: call emergency now. In Israel, 101.\nFor anything else about medicine, ask your doctor or pharmacist.";

test("local help survives an interrupted answer and is spoken once with the final answer", () => {
  const content = "I took my medication and now I cannot breathe";
  const user = { id: "1", role: "user" as const, content };
  expect(visibleTurns([user])[1].content).toBe(lines);
  const own = conversationRoute(content, []).own!;
  const shown = visibleTurns([user, { id: "2", role: "assistant", content: own }]);
  expect(shown[1].content).toBe(own + "\n" + lines);
  expect(spokenText(shown[1].content)).toBe(spokenText(own + "\n" + lines));
  expect(medicineWords(shown[1].content)).toBe(shown[1].content);
  const followUp = { ...user, id: "3", content: "Should I take it now?" };
  expect(visibleTurns([user, { id: "2", role: "assistant", content: own }, followUp])[3].content).toBe(lines);
});

test("dose, symptom, capture quote and planning", () => {
  const late = "My dose is late. Should I take it now?";
  const refusal = doseReply("dose", late);
  expect(medicineWords(stuckRoute(late, null).own!)).toBe(refusal + "\n" + lines);
  expect(conversationRoute("my chest hurts", [])).toEqual({ own: lines });
  const html = renderToStaticMarkup(createElement(ReplyHelp, { quoted: true, text: "You wrote: “My dose is late.” " + refusal }));
  expect(html).toContain("call emergency now");
  expect(html).toContain("ask your doctor or pharmacist.");
  expect(medicineWords("Start with the calendar.", "Help me plan tomorrow")).toBe("Start with the calendar.");
});

test("emergency and Hebrew words stay first, including the help panel", () => {
  for (const question of ["I took too many pills", "לקחתי יותר מדי כדורים"]) {
    const own = doseReply("emergency", question);
    const text = medicineWords(own);
    expect(text).toBe(own + "\n" + lines);
    const html = renderToStaticMarkup(createElement(ReplyHelp, { text }));
    expect(html).toContain("Help is available");
    expect(html.indexOf("call emergency now")).toBeGreaterThan(html.indexOf("Help is available"));
  }
});
