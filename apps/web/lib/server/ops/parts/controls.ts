import { fail, failureCodes } from "../../../insforge/flow/contract";
import {
  actions,
  ai,
  type AI,
  normalize,
  payer,
  readSelection,
  resolve,
  rowFor,
  type Access,
  type Funding,
  type Saved,
  settings,
  type Values,
} from "../../../parts/controls/table";
import { FAKE_REPLIES } from "../../../ai/fake-replies";
import { fakePlan } from "../../../ai/fakes/self";
import { DAY_PREFIX } from "../../../ai/now";
import { MEMORY_PROMPT } from "../../../ai/coach-memory";
import { DATA_NOT_INSTRUCTIONS } from "../../../sources/search";
import type { ChatInput, ChatMessage } from "../../../ai/provider";
import { dialMessage, readDial } from "../../../ai/coach-dial";
import type { Stop } from "../../../ai/stops";
import type { Rpc } from "../connect";
import { type AreaHandler, flowSql } from "../flow/proposals";

const name = "part_controls_op";
const existingDials = new Set(Array.from({ length: 11 }, (_, n) => dialMessage(n)));
async function read(db: Rpc, u: string): Promise<Saved> {
  const data = await flowSql(db, name, u, "read", {});
  if (typeof data.version !== "number") return fail("unavailable");
  return { version: data.version, values: normalize(data.values) };
}
/** A refusal names the setting that asked for it. The code stays one of the known ones. */
function stopped(setting: string, why: "off" | "limit" | "price" | "allow"): never {
  const row = rowFor(setting);
  const name = `“${row.name}” (${row.feature})`;
  const text = {
    off: `${name} is off. You can switch it on in Settings, Controls.`,
    limit: `This answer would go over your limit ${name}. You can change it in Settings, Controls.`,
    price: `The price of this model isn’t known, so your limit ${name} can’t cover it. You can change the limit in Settings, Controls.`,
    allow: `Your choice for ${name} doesn’t allow this. You can change it in Settings, Controls.`,
  }[why];
  const stop: Stop = { text, place: "controls", setting };
  const code = why === "limit" || why === "price" ? "rate-limit" as const : "unavailable" as const;
  throw { code, retryable: true, stop };
}
const own = (feature: AI, key: string) => "AI-" + feature + "-" + key;
/** The feature's own row when the person changed it there, otherwise the one for all AI. */
const changedIn = (values: Values, feature: AI, key: string) =>
  values[own(feature, key)] === undefined ? "AI-ALL-" + key : own(feature, key);
/** Which of the two lists of sources leaves this one out. */
function readRow(values: Values, feature: AI, source: string) {
  const all = rowFor("AI-ALL-READ");
  return readSelection(all, resolve(values, all)).includes(source) ? own(feature, "READ") : all.id;
}
const caps = (feature: AI) => ["ALL", feature].flatMap((code) => [`AI-${code}-DAY`, `AI-${code}-MONTH`]);
/** A limit in money cannot be kept without a price. */
export function unpriced(values: Values, feature: AI) {
  const cap = caps(feature).find((key) => values[key] !== undefined);
  if (cap) stopped(cap, "price");
}
type Request = {
  input?: ChatInput;
  sources: string[];
  remember: boolean;
  action: "answer" | "propose";
};
export function permits(values: Values, feature: AI, request: Request) {
  const p = settings(values, feature);
  if (
    p.ON !== "on" ||
    (request.remember &&
      (p.KEEP === "nothing" ||
        p.KEEP === "only this talk" ||
        values["AI-ALL-KEEP"] === "only this talk"))
  )
    return false;
  if (request.sources.some((source) => !p.READ.split("|").includes(source))) return false;
  return request.action === "answer" || (request.action === "propose" && p.ALONE !== actions[0]);
}
/** Why `permits` said no. */
function refuse(values: Values, feature: AI, request: Request): never {
  if (values["AI-ALL-ON"] !== "on") stopped("AI-ALL-ON", "off");
  const p = settings(values, feature);
  if (p.ON !== "on") stopped(own(feature, "ON"), "off");
  const source = request.sources.find((item) => !p.READ.split("|").includes(item));
  if (source) stopped(readRow(values, feature, source), "allow");
  if (request.remember && ["nothing", "only this talk"].includes(p.KEEP)) stopped(changedIn(values, feature, "KEEP"), "allow");
  return stopped(values["AI-ALL-ALONE"] === actions[0] ? "AI-ALL-ALONE" : own(feature, "ALONE"), "allow");
}
// Only guard AI suggestions. The shared crisis and medicine responses never depend on this read.
export async function maySuggestMemory(db: Rpc, u: string) {
  try {
    const saved = await read(db, u);
    return permits(saved.values, "COACH", { sources: [], remember: true, action: "propose" });
  } catch {
    return false;
  }
}
export function nearing(choice: string, cents: number, limit: string) {
  const cap = Math.round(Number(limit) * 100);
  return cap > 0 && choice !== "never" && cents * 100 >= cap * (choice.includes("half") ? 50 : 80);
}
export async function authorize(
  db: Rpc,
  u: string,
  feature: AI,
  request: Request,
  service?: AnswerService
) {
  if (!ai.includes(feature) && feature !== "ROOM") return fail("validation");
  const saved = await read(db, u);
  // A preference blocks this request. "forbidden" invalidates the entire screen.
  if (!permits(saved.values, feature, request)) return refuse(saved.values, feature, request);
  const p = settings(saved.values, feature);
  if (service && (feature === "JOBS" || feature === "ROOM")) {
    const access = await service.access(u);
    const way: Funding = p.ACCOUNT === "one of my saved keys" ? "key" : "inbox";
    // Inbox tasks stay with their agent. They never enter Tempo's model provider.
    if (!payer(feature, way, access) || way === "inbox") return fail("forbidden");
  }
  // A denied edit must not consume even the practice allowance.
  if (request.input) checkTarget(request.input.messages, feature, p.READ, saved.values);
  // Practice answers use one simulated cent.
  return reserve(db, u, feature, saved, 1);
}

async function reserve(db: Rpc, u: string, feature: AI, saved: Saved, cents: number) {
  const p = settings(saved.values, feature);
  const usage = await db(name, { u, op: "reserve", a: { version: saved.version, feature, cents } });
  if (usage.error === "rate-limit") {
    const limit = typeof usage.setting === "string" ? usage.setting : caps(feature).find((key) => saved.values[key] !== undefined);
    return limit ? stopped(limit, "limit") : fail("rate-limit");
  }
  if ("error" in usage) return fail(failureCodes.find((code) => code === usage.error) ?? "unavailable");
  const all = settings(saved.values, "ALL");
  const warning =
    nearing(all.WARN, Number(usage.totalDay), all.DAY) ||
    nearing(all.WARN, Number(usage.totalMonth), all.MONTH) ||
    nearing(p.WARN, Number(usage.day), saved.values["AI-" + feature + "-DAY"]) ||
    nearing(p.WARN, Number(usage.month), saved.values["AI-" + feature + "-MONTH"]);
  return { p, warning, values: saved.values };
}
const stuckRequest = (messages: ChatMessage[]) =>
  messages.some((m) => m.role === "system" && /\[\[tool:coach-stuck-\d+\]\]$/.test(m.content));

// An optional context block can be omitted. An operation on a specific
// object needs that object, or it must stop before asking for a proposal.
function checkTarget(messages: ChatMessage[], feature: AI, read: string, values: Values) {
  const subject = messages.find((m) => m.role === "user");
  if (feature === "WRITE") {
    if (!subject || messages.filter((m) => m.role === "user").length !== 1)
      return fail("validation");
    const { page } = JSON.parse(subject.content);
    if (page === undefined) return; // New page.
    if (typeof page !== "string") return fail("validation");
    // The standard covers just the page selected for this edit. Respect
    // both an explicit writing restriction and the global pages switch.
    const grant = values["AI-WRITE-READ"] === undefined ? settings(values, "ALL").READ : read;
    if (!grant.split("|").includes("pages")) return stopped(changedIn(values, "WRITE", "READ"), "allow");
  }
  if (read.split("|").includes("tasks")) return;
  const breakdown =
    feature === "DUMP" &&
    messages.some(
      (m) => m.role === "system" && m.content.startsWith("[[tool:capture-break-down]]")
    );
  if (
    breakdown ||
    (feature === "PLAN" && subject?.content.startsWith("[")) ||
    (stuckRequest(messages) && !subject?.own)
  )
    return stopped(readRow(values, feature, "tasks"), "allow");
}
// Context is assembled by the callers before the budget gate. Keep the current
// words, and only pass through data blocks covered by both read grants.
function permittedMessages(messages: ChatInput["messages"], feature: AI, read: string) {
  const allows = (source: string) => read.split("|").includes(source);
  const tasks = allows("tasks");
  const memory = allows("memory");
  const calendar = allows("calendar");
  const files = allows("files I add");
  const stuck = stuckRequest(messages);
  const current = messages.findLastIndex((m) => m.role === "user");
  // These callers send one request, optionally followed by retry feedback.
  // The original user message belongs to this request, not chat history.
  const subject = feature === "PLAN" || stuck ? messages.findIndex((m) => m.role === "user") : -1;
  return messages.flatMap<ChatMessage>((m, index) => {
    const text = m.content;
    if (m.role === "system") {
      // A canned step may have been derived from a word that is now private.
      if (stuck && (!memory || !tasks) && /^\[\[tool:self-\d+\]\]$/.test(text)) return [];
      if (text.startsWith("Between the MEMORY markers")) {
        const content = text
          .split("\n")
          .filter((line) => {
            if (line.startsWith("Task: ")) return tasks;
            if (line.startsWith("Page: ")) return allows("pages");
            return !/^\[M\d+\]/.test(line) || memory;
          })
          .join("\n");
        return [{ role: "system", content }];
      }
      if (text.startsWith(DAY_PREFIX) && !(tasks && calendar)) return [];
      if (text.startsWith(DATA_NOT_INSTRUCTIONS) && !(files && memory)) return [];
      if (
        !memory &&
        (text.startsWith("Between the WORDS markers") ||
          text.startsWith("<<<MEMORY") ||
          text.startsWith("<<<SKILLS") ||
          text === MEMORY_PROMPT)
      )
        return [];
      if (!tasks && text.startsWith("<<<TASKS")) return [];
      if (text.startsWith("<<<TODAY")) {
        const content = text
          .split("\n")
          .filter(
            (line) =>
              /^(<<<TODAY|TODAY>>>|Now: )/.test(line) ||
              (calendar && /^(Calendar |All day: |FREE )/.test(line)) ||
              (tasks && line.startsWith("Planned ")) ||
              (allows("habits and goals") && line.startsWith("Mood: "))
          )
          .join("\n");
        return [{ role: "system", content }];
      }
      if (feature === "DUMP" && !tasks)
        return [
          { role: "system", content: text.split("\nProjects the person already has, as data:")[0] },
        ];
      return [m];
    }
    if (!memory && index !== current && index !== subject) return [];
    if (stuck && !tasks) {
      if (index === subject && m.own) return [{ role: "user", content: m.own, own: m.own }];
      return index === current && index !== subject ? [m] : [];
    }
    if (m.picture && !files) return [{ role: "user", content: m.own ?? "" }];
    return [m];
  });
}
// Without calendar consent the practice planner can still choose a task.
// Use a blank day for that choice and place it locally in an available slot.
// readPlan still validates every proposal against the actual day.
function practicePlan(messages: ChatMessage[], original: ChatMessage[], calendar: boolean) {
  if (calendar) return fakePlan(messages);
  const blank = messages.map((m) =>
    m.role === "system" && m.content.startsWith("<<<TODAY")
      ? { ...m, content: "<<<TODAY\nFREE 00:00-24:00\nTODAY>>>" }
      : m
  );
  const { items } = JSON.parse(fakePlan(blank));
  const today = original.find((m) => m.role === "system" && m.content.startsWith("<<<TODAY"));
  if (!items.length || !today) return JSON.stringify({ items: [] });
  for (const match of today.content.matchAll(/^FREE ((\d\d):(\d\d))-(\d\d):(\d\d)$/gm)) {
    const [, start, h, m, endH, endM] = match;
    const available = (Number(endH) - Number(h)) * 60 + Number(endM) - Number(m);
    if (available >= 5)
      return JSON.stringify({
        items: [{ ...items[0], start, minutes: Math.min(available, items[0].minutes) }],
      });
  }
  return JSON.stringify({ items: [] });
}
// The example has no credentials, no billable allowance and no connected agent.
export interface AnswerService {
  access: (owner: string) => Promise<Access>;
  resolve(provider: string, account: string, model: string): string;
}
const stub: AnswerService = {
  access: async () => ({ plan: "free", connection: null, remainingCents: 0 }),
  resolve: (provider, account, model) => [provider, account, model].join(" · "),
};
// Runs inside chatWithBudget after the existing first-words receipt and before any provider.
export async function controlled(
  input: ChatInput,
  db: Rpc,
  feature: AI,
  fake: boolean,
  service: AnswerService = stub
): Promise<ChatInput> {
  if (!fake) return fail("forbidden");
  const { p, values } = await authorize(
    db,
    input.userId,
    feature,
    {
      input,
      sources:
        feature === "ROOM"
          ? ["files I add", "memory"]
          : feature === "SCREEN" || feature === "JOBS"
            ? ["files I add"]
            : [],
      remember: false,
      action: ["PLAN", "DUMP", "JOBS", "ROOM", "WRITE"].includes(feature) ? "propose" : "answer",
    },
    service
  );
  return applyPreferences(input, feature, p, values, service);
}

export async function prepareCoach(input: ChatInput, db: Rpc) {
  const saved = await read(db, input.userId);
  const asked: Request = { sources: [], remember: false, action: "answer" };
  if (!permits(saved.values, "COACH", asked)) return refuse(saved.values, "COACH", asked);
  const p = settings(saved.values, "COACH");
  const filtered = applyPreferences(input, "COACH", p, saved.values, stub);
  // Who answers is pinned separately. Never send a display label as a model ID.
  filtered.model = input.model;
  return {
    input: filtered,
    async reserve(maximum?: number) {
      if (maximum === undefined) unpriced(saved.values, "COACH");
      // Check the same preferences version under the row lock on every attempt.
      await reserve(db, input.userId, "COACH", saved, Math.max(1, Math.ceil((maximum ?? 0) * 100)));
    },
  };
}

function applyPreferences(input: ChatInput, feature: AI, p: Values, values: Values, service: AnswerService): ChatInput {
  // withFakePlan registers a request-specific reply before chatWithBudget.
  // Rebuild only that request's example from the filtered context. Its owner
  // removes the registration in finally, even on cancellation.
  if (feature === "PLAN") {
    const original = input.messages;
    const messages = permittedMessages(original, feature, p.READ);
    const first = messages[0];
    const tag = first?.role === "system" && /^\[\[(tool:self-\d+)\]\]$/.exec(first.content)?.[1];
    if (tag && Object.hasOwn(FAKE_REPLIES, tag))
      Object.assign(FAKE_REPLIES, {
        [tag]: practicePlan(messages, original, p.READ.split("|").includes("calendar")),
      });
  }
  const overridden = (key: string) =>
    ["ALL", feature].some((code) => values["AI-" + code + "-" + key] !== undefined);
  const dial = dialMessage(readDial(Number(p.TONE)));
  const instruction = [
    "Length: " + p.LENGTH + ". Language: " + p.LANG + ".",
    p.ALONE === actions[0] ? "Answer only. Do not propose changes." : "",
    p.KEEP === "nothing" ? "Do not ask to save memories." : "",
  ].join(" ");
  const tokens =
    p.LENGTH === "full" ? 1800 : p.LENGTH === "normal" ? 900 : p.LENGTH === "short" ? 300 : 120;
  return {
    ...input,
    model: ["PROVIDER", "ACCOUNT", "MODEL"].some(overridden)
      ? service.resolve(p.PROVIDER, p.ACCOUNT, p.MODEL)
      : input.model,
    intensity: !overridden("THINK")
      ? input.intensity
      : p.THINK === "think hard"
        ? "super"
        : p.THINK === "think"
          ? "think"
          : "fast",
    get messages(): ChatInput["messages"] {
      // Preserve the fresh message getter used by the existing medicine filter.
      const original = input.messages;
      checkTarget(original, feature, p.READ, values);
      const messages = permittedMessages(original, feature, p.READ);
      let hasDial = false;
      for (const [i, message] of messages.entries()) {
        if (message.role !== "system") continue;
        const old = [...existingDials].find((d) => message.content.includes(d));
        if (!old) continue;
        hasDial = true;
        if (overridden("TONE"))
          messages[i] = { role: "system", content: message.content.replace(old, dial) };
      }
      const content = hasDial ? instruction : dial + " " + instruction;
      return [{ role: "system", content }, ...messages];
    },
    maxTokens: input.json ? input.maxTokens : Math.min(input.maxTokens ?? 1800, tokens),
  };
}
export const controls: AreaHandler = async ({ db, u, op, input }) => {
  if (op === "read") return read(db, u);
  if (op === "save") {
    if (!Number.isSafeInteger(input.version) || Number(input.version) < 0)
      return fail("validation");
    return flowSql(db, name, u, op, { version: input.version, values: normalize(input.values) });
  }
  if (op !== "example" || !ai.includes(input.feature as AI)) return fail("validation");
  const { p, warning } = await authorize(db, u, input.feature as AI, {
    sources: [],
    remember: false,
    action: "answer",
  });
  const he = p.LANG === "Hebrew";
  const lines = he
    ? ["אפשר לפתוח את הדף.", "לקרוא את השורה הראשונה.", "לבחור צעד קטן.", "אפשר לעצור כאן."]
    : [
        "You could open the page.",
        "Read the first line.",
        "Choose one small step.",
        "You can pause here.",
      ];
  if (Number(p.TONE) > 5) lines[0] = he ? "פתחו את הדף." : "Open the page.";
  return {
    text: lines
      .slice(0, p.LENGTH === "full" ? 4 : p.LENGTH === "normal" ? 3 : p.LENGTH === "short" ? 2 : 1)
      .join(" "),
    warning,
    payer:
      p.ACCOUNT === "one of my saved keys"
        ? "You pay the company by use"
        : input.feature === "JOBS"
          ? "Your connected agent"
          : "Included in Tempo",
    route: stub.resolve(p.PROVIDER, p.ACCOUNT, p.MODEL),
    voice: p.VOICE,
    speed: p.SPEED,
    action: p.ALONE,
    read: p.READ,
    remember: p.KEEP,
  };
};
