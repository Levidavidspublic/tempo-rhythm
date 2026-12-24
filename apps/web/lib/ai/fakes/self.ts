// The pretend model for "Plan my day with me", used when AI_PROVIDER=fake.
// It reads the prompt as a real model would, so it can only follow a fact, use a word or name a skill that the server
// put there. It knows a few forms of a fact. It proves what reaches the model and what its answer becomes, not how well
// a real model plans.
import { FAKE_REPLIES } from "../fake-replies";
import type { ChatMessage } from "../provider";

const minute = (clock: string) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3, 5));
const clock = (at: number) => `${String(Math.floor(at / 60)).padStart(2, "0")}:${String(at % 60).padStart(2, "0")}`;
const stems = (text: string) => (text.toLowerCase().match(/[a-z]{4,}/g) ?? []).map((w) => w.replace(/(?:ing|e|s)$/, ""));
const about = (a: string, b: string) => stems(a).some((w) => stems(b).includes(w));

export function fakePlan(messages: readonly ChatMessage[]): string {
  const system = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n");
  const said = messages.find((m) => m.role === "user")?.content ?? "";
  const part = (name: string) => new RegExp(`^<<<${name}\\n([\\s\\S]*?)\\n${name}>>>$`, "m").exec(system)?.[1].split("\n") ?? [];
  const tagged = (name: string) => part(name).flatMap((row) => { const hit = /^\[(\w+)\] (.+)$/.exec(row); return hit ? [{ tag: hit[1], text: hit[2] }] : []; });
  let free = part("TODAY").flatMap((row) => { const hit = /^FREE (\d\d:\d\d)-(\d\d:\d\d)$/.exec(row); return hit ? [{ from: minute(hit[1]), to: minute(hit[2]) }] : []; });
  const facts = tagged("MEMORY");
  const skill = tagged("SKILLS")[0];
  const tasks = tagged("TASKS");
  const own = part("WORDS").flatMap((row) => { const hit = /^(?!Rule:)(.+?) = (.+)$/.exec(row); return hit ? [{ word: hit[1], meaning: hit[2] }] : []; });

  let most = 120;
  const base: string[] = [];
  const later: { what: string; at: number; tag: string }[] = [];
  for (const { tag, text } of facts) {
    const cap = /\b(?:at most|more than|up to) (\d+) minutes/i.exec(text)?.[1];
    if (cap && Number(cap) < most) {
      most = Number(cap);
      base.push(tag);
    }
    const meal = /\blunch\b.*?(\d\d:\d\d).*?(\d+) minutes/i.exec(text);
    if (meal) {
      const from = minute(meal[1]);
      free = free.flatMap((f) => [{ from: f.from, to: Math.min(f.to, from) }, { from: Math.max(f.from, from + Number(meal[2])), to: f.to }]).filter((f) => f.to - f.from >= 5);
    }
    const rule = /\bno (.+?) before (\d\d:\d\d)/i.exec(text);
    if (rule) later.push({ what: rule[1], at: minute(rule[2]), tag });
  }
  // A task they call by their own word goes first, with that word in the reason.
  const named = own.filter(({ word }) => said.toLowerCase().includes(word.toLowerCase()));
  const nameOf = (text: string) => named.find(({ meaning }) => about(text, meaning))?.word;
  const order = [...tasks.filter((t) => nameOf(t.text)), ...tasks.filter((t) => !nameOf(t.text))].slice(0, 3);
  let next = 0;
  const items = order.flatMap((task) => {
    const rules = later.filter(({ what }) => about(task.text, what));
    const minutes = Math.min(most, Number(/, (\d+) min/.exec(task.text)?.[1] ?? 60));
    const from = Math.max(next, ...rules.map((r) => r.at));
    const start = free.map((f) => Math.max(f.from, from)).find((at, i) => at + minutes <= free[i].to);
    if (start === undefined) return [];
    next = start + minutes + 5;
    const word = nameOf(task.text);
    return [{
      task: task.tag, title: null, start: clock(start), minutes,
      why: word ? `“${word}” first, one small piece of it.` : rules.length ? "This is the time of day that suits you for it." : "A clear thing to finish today.",
      uses: [...base, ...rules.map((r) => r.tag), ...(skill ? [skill.tag] : [])],
    }];
  });
  return JSON.stringify({ items });
}

let count = 0;
/** The fake provider picks its text by a tag in the prompt. This answer depends on the prompt, so it gets its own tag. */
export async function withFakePlan(messages: ChatMessage[], ask: (messages: ChatMessage[]) => Promise<string>): Promise<string> {
  const tag = `tool:self-plan-${++count}`;
  const replies = FAKE_REPLIES as Record<string, string>;
  replies[tag] = fakePlan(messages);
  try {
    return await ask([{ role: "system", content: `[[${tag}]]` }, ...messages]);
  } finally {
    delete replies[tag];
  }
}
