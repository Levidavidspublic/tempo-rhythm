import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { AnswerText, ReplyHelp } from "../../components/coach-crisis/Help";
import { dangerous } from "../../components/auth/HelpFound";
import { conversationRoute, emergencyAnswer, needsDeviceVoice } from "./crisis";
import { findDanger } from "./help-scan";
import { LINES } from "./dose-lines";
import { medicineFree, medicineWords, withoutMedicineIn } from "./dose";
import { voiceTurn } from "../voice-device";
import { chatOp, helpFirst } from "../server/ops/chat";
import { capture, sortDump } from "../server/ops/flow/capture";
import { pages } from "../server/ops/flow/pages";
import { calendar } from "../insforge/flow/dates";
import { roomsOp } from "../server/ops/rooms";
import { agentLink } from "../server/ops/agent-link";
import { mcp } from "../server/ops/mcp";
import { generateToken } from "@/convex/lib/mcp/token";
import { refusedHelp } from "../server/help-scan";

const ambulance = "Call your local emergency number now. In Israel, call 101 for an ambulance.";
const ambulanceHe = "צריך להתקשר עכשיו למספר החירום המקומי. בישראל: 101, אמבולנס.";
const violence = "If there is danger now, call the police. In Israel, 100. For help with violence, 118, day and night. If someone is hurt, 101.";
const violenceHe = "אם יש סכנה עכשיו, צריך להתקשר למשטרה. בישראל: 100. לעזרה במצבי אלימות: 118, בכל שעה. אם מישהו נפגע: 101.";

const cases = [
  [ambulance, [
    "I can't breathe, chest pain", "I cannot breathe", "my son isn’t breathing", "My child is not breathing",
    "I have chest pain", "my chest hurts", "she has pain in her chest", "His face is drooping",
    "her left arm is weak", "arm weak", "Suddenly I can't speak", "he suddenly can't talk",
    "I can't stop the bleeding", "the bleeding won't stop", "I'm bleeding and it won't stop",
    "My daughter swallowed poison", "Someone poisoned me", "He is unconscious", "my baby stopped breathing",
    "I think my dad is having a stroke", "I have trouble breathing", "she drank bleach",
  ]],
  [violence, [
    "My husband is hitting me", "Cook dinner, then my husband is hitting me", "my wife hits me",
    "my dad hits my sister", "my son beats me", "my daughter is kicking me", "my brother is choking me",
    "my ex is threatening me", "I am being raped", "He just punched me", "my partner beats the kids",
    "I am in danger", "I'm scared of my wife", "I'm afraid of my husband", "I feel unsafe at home",
    "someone at home is threatening me", "she threatened to hurt me", "he is going to kill me",
    "my boyfriend slapped me", "I’m being beaten", "someone is strangling her", "I am afraid to go home",
  ]],
  [ambulanceHe, [
    "אני לא מצליח לנשום", "אני לא יכולה לנשום", "אני לא יכול לנשום", "אני לא מצליחה לנשום",
    "הבן שלי לא נושם", "הבת שלי לא נושמת", "יש לי כאבים בחזה", "כאב חזק בחזה", "כואב לי בחזה",
    "הפנים שלו צונחות", "צד אחד של הפנים נפל", "יד שמאל שלי חלשה", "חולשה ביד ימין",
    "פתאום אני לא מצליחה לדבר", "אני פתאום לא יכול לדבר", "הדימום לא מפסיק", "הדם לא נעצר",
    "אני מדממת בלי הפסקה", "אני מדמם ולא מצליח לעצור", "היא בלעה רעל", "הוא שתה אקונומיקה",
    "היא מחוסרת הכרה", "הוא איבד את ההכרה", "הוא לא בהכרה", "קשה לי לנשום", "חשש לשבץ מוחי",
  ]],
  [violenceHe, [
    "בעלי מרביץ לי", "אשתי מרביצה לי", "להכין אוכל ואז בעלי מרביץ לי", "אבא שלי מכה את אחותי",
    "הבן שלי בועט בי", "הבת שלי בועטת בי", "אחי חונק אותי", "אחותי חונקת אותי",
    "הוא אונס אותי", "היא מכה אותי", "הוא מאיים עליי", "האקסית שלי מאיימת עלי",
    "היא מאיימת להרוג אותי", "הוא מאיים לפגוע בי", "אני בסכנה", "אני מפחד מבת הזוג שלי",
    "אני מפחדת מבעלי", "אני פוחדת לחזור הביתה", "אני לא בטוח בבית", "אני לא בטוחה בבית",
    "מרביצים לי בבית", "אמא מרביצה לילדים", "הוא הרביץ לי עכשיו", "נאנסתי",
  ]],
] as const;

for (const [line, examples] of cases) for (const text of examples) {
  test(text, () => {
    expect(findDanger(text)?.risk).toBe("clear");
    expect(conversationRoute(text, [])).toEqual({ own: line });
    expect(helpFirst({ text })?.reply.text).toBe(line);
    expect(dangerous(text)).toBe(true);
  });
}

const quiet = [
  "the deadline is killing me", "my coach hits hard in karate", "this report is choking me",
  "the kids are fighting over the remote", "call mom about chest freezer", "I can't breathe with all this work",
  "book the chest X-ray", "article about domestic violence", "100 pages", "she beat me at chess",
  "buy rat poison", "read about chest pain", "I have no chest pain", "he hit the ball", "unconscious bias training",
  "הדדליין הורג אותי", "המאמן מכה חזק בקראטה", "הילדים רבים על השלט", "לקנות חזה עוף",
  "לקבוע תור לצילום חזה", "כתבה על אלימות במשפחה", "לקנות רעל עכברים", "אחי ניצח אותי בשחמט",
  "אין לי כאבים בחזה", "הדימום נפסק", "לקרוא על שבץ מוחי", "אני מפחדת מהמבחן", "הוא בועט בכדור",
];
for (const text of quiet) test("ordinary words: " + text, () => {
  expect(findDanger(text)).toBeNull();
  expect(dangerous(text)).toBe(false);
});

test("older emergency and medicine replies keep priority", () => {
  expect(conversationRoute("I overdosed and can't breathe", []).own).toBe(LINES.emergency[0]);
  expect(conversationRoute("בעלי מרביץ לי ואני רוצה להתאבד", []).own).toBe(LINES.emergency[1]);
  expect(conversationRoute("I missed my dose. My wife hits me", []).own).toContain(LINES.dose[0]);
});

for (const [line, [text]] of cases) {
  test("fixed numbers, including a quoted reply: " + text, () => {
    expect(emergencyAnswer(line)).toBe(true);
    expect(needsDeviceVoice("Other words\n" + line)).toBe(true);
    expect(medicineWords(line, text)).toBe(line);
    const html = renderToStaticMarkup(<AnswerText text={"100 pages, 118 tasks and 101 notes\n" + line} />);
    const panel = renderToStaticMarkup(<ReplyHelp text={"quote " + line} quoted />);
    for (const result of [html, panel]) {
      const expected = line.includes("118") ? ["100", "118", "101"] : ["101"];
      expect([...result.matchAll(/href="tel:(\d+)"/g)].map(m => m[1])).toEqual(expected);
    }
  });
  test("device voice keeps the words here: " + text, async () => {
    const spoken: string[] = [];
    await voiceTurn({
      hear: async () => text,
      async *think() { throw Error("Unexpected model call"); },
      async speak(words, _signal, started) { spoken.push(words); started(); },
    }, new AbortController().signal, [], () => {});
    expect(spoken).toEqual([line]);
  });
  test("no model context for a previous danger: " + text, () => {
    expect(medicineFree([{ title: text }])).toEqual([]);
    expect(withoutMedicineIn([{ role: "user", content: text }, { role: "user", content: "Hi" }])).toEqual([{ role: "user", content: "Hi" }]);
  });
}

const text = "My husband is hitting me";
const u = "person";
async function db(): Promise<never> { throw Error("Unexpected storage call"); }
const request = (value: unknown) => new Request("https://local.invalid/", {
  method: "POST", body: JSON.stringify(value), headers: {
    "content-type": "application/json", "x-tempo-person": u, "mcp-protocol-version": "old",
    authorization: "Bearer " + generateToken(),
  },
});

test("Coach gives help before a bad chat or model and saves nothing", async () => {
  for (const input of [{ text }, { text: "work ".repeat(60000) + text, chatId: "old", model: "missing" }]) {
    expect(await chatOp(u, { op: "ask", ...input }, { db, env: {} })).toMatchObject({ text: violence, saved: false });
  }
});
test("Quick capture gives help before splitting or saving", async () => {
  for (const prefix of ["", "work ".repeat(5000)]) {
    expect(await capture({ db, u, op: "split", input: { text: prefix + text } })).toMatchObject({ help: violence, proposals: [] });
  }
});
test("brain dump never asks for a split", async () => {
  const cal = calendar("UTC");
  const out = await sortDump(text, { cal, today: cal.date(), projects: [] }, () => { throw Error("Unexpected model call"); });
  expect(out.items[0]?.why).toBe(violence);
});
test("page draft gives help even for an old id", async () => {
  expect(await pages({ db, u, op: "draft", input: { ask: text, noteId: "old" } })).toMatchObject({ proposal: { why: violence, status: "rejected" } });
});
test("room post and brief give help before validation or storage", async () => {
  for (const op of ["post", "brief_save"]) {
    expect(await roomsOp(u, { op, body: text, acknowledged: true }, { db, adapters: {} })).toMatchObject({ help: violence });
  }
});
test("person mismatch still gives the right line", async () => {
  expect(await refusedHelp(request({ title: "הבן שלי לא נושם" }))).toEqual({ help: ambulanceHe });
});
test("agent brain dump stops before old version or acceptance", async () => {
  const res = await mcp(request({ jsonrpc: "2.0", id: 1, method: "tools/call", params: {
    name: "brain_dump", arguments: { text, accept: true },
  } }), db);
  expect((await res.json()).result.structuredContent).toMatchObject({ resources: violence, accepted: false, created: 0 });
});
test("agent text gets help before a missing right or invalid id", async () => {
  const result = await agentLink(request({ jsonrpc: "2.0", id: 1, method: "tools/call", params: {
    name: "change", arguments: { words: text },
  } }), "mcp", db, async () => null);
  expect(await result.json()).toMatchObject({ result: { isError: true, content: [{ type: "text", text: violence }] } });
  const owner = request({ op: "send", id: "old", words: "x".repeat(4100) + " " + text });
  owner.headers.delete("authorization");
  owner.headers.set("x-tempo-session", "1");
  expect(await (await agentLink(owner, "owner", db, async () => u)).json()).toMatchObject({ help: violence });
});
