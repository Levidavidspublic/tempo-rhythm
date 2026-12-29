import { conversationDose, crisis } from "@/lib/ai/crisis";
import { readDial } from "@/lib/ai/coach-dial";
import { stuckStep } from "@/lib/ai/coach-stuck";
import type { ChatMessage } from "@/lib/ai/provider";

// Only a fixed category reaches the coach. The selected task, surrounding
// records, domain name and search words stay out of the model and history.
const first = (linked: boolean) => (linked ? "Read the page title." : "Open the task.");

export function domainStep(
  linkedPage: boolean,
  ask?: (messages: ChatMessage[]) => Promise<string>,
  next = false
) {
  const stub = async () =>
    JSON.stringify({
      step: next
        ? linkedPage ? "Read the top line." : "Read the task title."
        : first(linkedPage),
      minutes: 1,
    });
  return stuckStep(
    {
      dial: readDial(undefined),
      task: { title: linkedPage ? "Review a linked page" : "Start an open task" },
      text: "",
      done: next ? [first(linkedPage)] : [],
      tooBig: [],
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
