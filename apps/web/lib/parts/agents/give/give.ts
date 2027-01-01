import { crisis, emergencyAnswer } from "../../../ai/crisis";
import type { Fields } from "../../../insforge/flow/contract";

export const enabled = (value?: string) => value === "1";
export const names = ["Me", "Pip", "Kit", "Jo"] as const;
type Name = typeof names[number];
type Turn = { name: Name; title: string; answer: string };
export const needsHelp = (text: string) => crisis(text) || emergencyAnswer(text, true);

// These local helpers have no tools. Only the saved title reaches a helper.
function reply(name: Name, title: string) {
  if (name === "Me") return "Back with you.";
  if (/\b(book|reserve|schedule|call)\b/i.test(title))
    return "I can’t book or call. You can look up the number first.";
  if (/\b(send|pay|buy|delete|publish|post|email|order|remove|share)\b/i.test(title))
    return "I can’t do that. I can only suggest a step. Nothing went out.";
  switch (name) {
    case "Pip": return "Try five minutes on “" + title + "”. Write down what done looks like.";
    case "Kit": return "What’s the one thing you need to start “" + title + "”?";
    case "Jo": return "For “" + title + "”, put what you need in reach, then set a short timer.";
  }
}

// Plain text travels with the task through the normal owner-scoped task store.
// Reading an exchange never dispatches anything, even after manual edits.
export function assign(title: string, description: string | null | undefined, name: Name) {
  if (needsHelp(title) || needsHelp(description ?? "")) return null;
  const line = title.replace(/\s+/g, " ").trim();
  return [description, "You · " + line + "\n" + name + " · " + reply(name, line)].filter(Boolean).join("\n\n");
}

export function history(description?: string | null): Turn[] {
  return Array.from((description ?? "").matchAll(/^You · (.+)\n(Me|Pip|Kit|Jo) · (.+)$/gm),
    ([, title, name, answer]) => ({ title, name: name as Name, answer })).reverse();
}

const routes = { coach: "/coach", agents: "/agents", tasks: "/tasks" };
export type Origin = keyof typeof routes;
const part = /^[a-zA-Z0-9_:-]{1,160}$/;
export function sourceOf(description?: string | null) {
  return description?.match(/^Source: (\/(?:coach|agents|tasks)#give\/[\w:-]{1,160}\/[\w:-]{1,160})(?:\n|$)/)?.[1] ?? null;
}

export function fromMessage(text: string, origin: Origin, thread: string, id: string): Fields["tasks"] | null {
  if (needsHelp(text) || !text.trim() || !part.test(thread) || !part.test(id)) return null;
  const subject = Array.from(text.trim().split("\n")[0]).slice(0, 100).join("");
  return {
    title: "Review: " + subject,
    description: "Source: " + routes[origin] + "#give/" + thread + "/" + id + "\n\n" + text,
    priority: "medium",
    status: "todo",
    checklist: [{ id: crypto.randomUUID(), text: "5 min · Read the message and pick one action.", completed: false }],
  };
}
