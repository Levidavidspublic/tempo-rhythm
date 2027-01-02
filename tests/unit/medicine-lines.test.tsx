import { expect, test } from "bun:test";
import { createElement } from "../../apps/web/node_modules/react";
import { renderToStaticMarkup } from "../../apps/web/node_modules/react-dom/server";
import { visibleTurns } from "../../apps/web/components/chat/UniversalChat";
import { spokenText } from "../../apps/web/components/chat/ReadAloudButton";
import { ReplyHelp } from "../../apps/web/components/coach-crisis/Help";
import { conversationRoute } from "../../apps/web/lib/ai/crisis";
import { doseReply, medicineWords, route } from "../../apps/web/lib/ai/dose";
import { stuckRoute } from "../../apps/web/lib/ai/stuck-dose";

const lines = "If you can't breathe, have chest pain, swelling of the face or throat, or feel faint: call emergency now. In Israel, 101.\nFor anything else about medicine, ask your doctor or pharmacist.";

test("local help survives an interrupted answer and is spoken once with the final answer", () => {
  const content = "I took my medication and now my chest hurts";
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

test("no breath after a medicine brings the phone numbers, and the lines when the answer was interrupted", () => {
  const user = { id: "1", role: "user" as const, content: "I took my medication and now I cannot breathe" };
  expect(visibleTurns([user])[1].content).toBe(lines);
  const own = conversationRoute(user.content, []).own!;
  expect(own).toBe(doseReply("emergency", user.content));
  expect(visibleTurns([user, { id: "2", role: "assistant", content: own }])[1].content).toBe(own);
  const followUp = { id: "3", role: "user" as const, content: "Should I take it now?" };
  expect(visibleTurns([user, { id: "2", role: "assistant", content: own }, followUp])[3].content).toBe(lines);
});

test("dose, symptom, capture quote and planning", () => {
  const late = "My dose is late. Should I take it now?";
  const refusal = doseReply("dose", late);
  expect(medicineWords(stuckRoute(late, null).own!)).toBe(refusal + "\n" + lines);
  const user = { id: "1", role: "user" as const, content: "my chest hurts" };
  expect(conversationRoute(user.content, [])).toEqual({ ask: user.content });
  expect(visibleTurns([user])[1].content).toBe(lines);
  const reply = { id: "2", role: "assistant" as const, content: "I hear you." };
  expect(visibleTurns([user, reply])[1].content).toBe(reply.content + "\n" + lines);
  const alarm = doseReply("emergency", user.content);
  expect(visibleTurns([user, { ...reply, content: alarm }])[1].content).toBe(alarm);
  const html = renderToStaticMarkup(createElement(ReplyHelp, { quoted: true, text: "You wrote: “My dose is late.” " + refusal }));
  expect(html).toContain("call emergency now");
  expect(html).toContain("ask your doctor or pharmacist.");
  expect(medicineWords("Start with the calendar.", "Help me plan tomorrow")).toBe("Start with the calendar.");
});

test("English and Hebrew emergency replies keep the phone panel without extra lines", () => {
  for (const question of ["I took too many pills", "לקחתי יותר מדי כדורים"]) {
    const own = doseReply("emergency", question);
    const text = medicineWords(own);
    expect(text).toBe(own);
    const html = renderToStaticMarkup(createElement(ReplyHelp, { text }));
    expect(html).toContain("Help is available");
    expect(html).toContain("tel:101");
    expect(html).toContain("tel:1201");
    expect(html).not.toContain("call emergency now");
    expect(html).not.toContain("ask your doctor or pharmacist.");
    const quoted = renderToStaticMarkup(createElement(ReplyHelp, { quoted: true, text: question + " " + own }));
    expect(quoted).toContain("Help is available");
    expect(quoted).not.toContain("call emergency now");
  }
});

test("pending chat waits for the reply, including on retry, and failure shows the lines", () => {
  const turn = { id: "1", role: "user" as const, content: "My chest hurts" };
  expect(visibleTurns([turn], true)).toEqual([turn]);
  expect(visibleTurns([turn], false)[1].content).toBe(lines);
  expect(visibleTurns([turn], true)).toEqual([turn]);
  const reply = { id: "2", role: "assistant" as const, content: "I hear you." };
  expect(visibleTurns([turn, reply], true)[1].content).toBe(reply.content + "\n" + lines);
});

test("only medicine follow-ups inherit the previous medicine turn", () => {
  const prior = ["I missed my pill"];
  for (const question of [
    "can you add milk?", "Could you buy eggs?", "Can you check my inbox?", "When is my next meeting?",
    "Can you play music?", "Can you tell me a joke?", "What is my next task?", "Where is my class?",
    "מה השעה?", "אפשר להוסיף חלב?", "  Can you add  milk?  ",
    "What is on my calendar?", "How is the weather?", "Where are my keys?", "What time is it?", "Is it raining?", "Can I take the bus?"]) {
    expect(route(question, prior)).toEqual({ ask: question });
  }
  for (const question of [
    "can I take two?", "what if I forget?", "Can I add milk?", "with milk?", "after breakfast?",
    "can you add another?", "what if I already did?", "how soon?", "twice?", "and tomorrow?",
    "Can you add milk? With food?", "and two of them?", "with food?", "And with beer?", "How long should I wait?"]) {
    expect(route(question, prior).own).toBeTruthy();
  }
});

for (const prior of ["I missed my pill", "Can I take two Advil?", "I took my medication and now I cannot breathe"]) {
  test(`short questions stay local after "${prior}" unless clearly unrelated`, () => {
    const questions = [
      "can I drink wine?", "what about alcohol?", "can I drive?", "can I sleep?",
      "should I eat first?", "should I call a doctor?", "a second one?", "again?",
      "am I in danger?", "אפשר לשתות יין?", "מותר לנהוג?",
    ];
    expect(questions.filter(q => !route(q, [prior]).own)).toEqual([]);
    for (const q of ["What is on my calendar?", "is it Monday?", "did I finish that task?", "after lunch what is next?"]) {
      expect(route(q, [prior])).toEqual({ ask: q });
    }
  });
}
