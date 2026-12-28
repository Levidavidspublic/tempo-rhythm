import { readDial } from "@/lib/ai/coach-dial";
import { stuckStep } from "@/lib/ai/coach-stuck";
import type { ChatMessage } from "@/lib/ai/provider";

// Only a fixed category reaches the coach. The selected task, surrounding
// records, domain name and search words stay out of the model and history.
const stub = async (messages: ChatMessage[]) =>
  JSON.stringify({
    step: messages.some((m) => m.role === "user" && m.content.includes("linked page"))
      ? "Read the page title."
      : "Open the task.",
    minutes: 1,
  });

export function domainStep(
  linkedPage: boolean,
  ask: (messages: ChatMessage[]) => Promise<string> = stub
) {
  return stuckStep(
    {
      dial: readDial(undefined),
      task: { title: linkedPage ? "Review a linked page" : "Start an open task" },
      text: "",
      done: [],
      tooBig: [],
    },
    ask
  );
}
