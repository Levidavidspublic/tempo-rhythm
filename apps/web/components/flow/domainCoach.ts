import { conversationDose, crisis } from "@/lib/ai/crisis";
import { readDial } from "@/lib/ai/coach-dial";
import { stuckStep } from "@/lib/ai/coach-stuck";
import type { ChatMessage } from "@/lib/ai/provider";

// Only a fixed category reaches the coach. The selected task, surrounding
// records, domain name and search words stay out of the model and history.
const first = (linked: boolean) => (linked ? "Read the page title." : "Open the task.");

export type CoachStep = "first" | "next" | "smaller";

export function domainStep(
  linkedPage: boolean,
  ask?: (messages: ChatMessage[]) => Promise<string>,
  request: CoachStep = "first"
) {
  const next = request === "next";
  const smaller = request === "smaller";
  const steps = {
    first: first(linkedPage),
    next: linkedPage ? "Read the top line." : "Read the task title.",
    smaller: linkedPage ? "Read a word." : "Find the task title.",
  };
  const stub = async () => JSON.stringify({ step: steps[request], minutes: 1 });
  return stuckStep(
    {
      dial: readDial(undefined),
      task: { title: linkedPage ? "Review a linked page" : "Start an open task" },
      text: "",
      done: next ? [first(linkedPage)] : [],
      tooBig: smaller ? [first(linkedPage)] : [],
    },
    ask ?? stub
  );
}

// Inspect only the selected task and step target, locally. A help signal in
// either always takes priority. Never send their words to the stub.
export function coachGuard(
  title: string,
  description = "",
  page?: { title: string; text?: string }
) {
  const parts = [title, description, title + "\n" + description];
  if (page) {
    const text = page.text ?? "";
    parts.push(page.title, text, page.title + "\n" + text);
  }
  if (parts.some((part) => crisis(part))) return "help";
  if (parts.some((part) => conversationDose(part))) return "medicine";
  return "ready";
}

// A selected route can pass through several pages. Check each separately
// so unrelated words never form a new sentence across record boundaries.
export function routeGuard(records: readonly { title: string; text?: string }[]) {
  let medicine = false;
  for (const record of records) {
    const signal = coachGuard(record.title, record.text);
    if (signal === "help") return signal;
    if (signal === "medicine") medicine = true;
  }
  return medicine ? "medicine" : "ready";
}
