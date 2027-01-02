// The planner and the approval screen describe the same tools.
const tools = {
  tempo: {
    description: "use your Tempo chats and sources",
    steps: {
      lookup: "Look for useful details in your chats and sources",
      summarize: "Summarize the details you shared",
    },
  },
  knowledge: {
    description: "draw on what I know",
    steps: {
      options: "List options and trade-offs",
      questions: "Identify questions still to answer",
      order: "Put the steps in order",
      group: "Group related ideas",
    },
  },
  proposal: {
    description: "write drafts for you to review",
    steps: {
      checklist: "Draft a checklist from the details you shared",
      actions: "Draft two small actions",
      message: "Write a draft message for you to review",
      outline: "Outline a page for you to review",
      schedule: "Draft a schedule for you to review",
    },
  },
};

export const capabilities = `I can ${tools.tempo.description}, ${tools.knowledge.description}, and ${tools.proposal.description}. I can’t go online, use other apps, pay, send messages or open files you haven’t shared.`;
export const actions = { ...tools.tempo.steps, ...tools.knowledge.steps, ...tools.proposal.steps };
export type PlanStep = string | { action: string; text: string }; // Older runs have text only.
const byText = new Map(Object.entries(actions).map(([action, text]) => [text, { action, text }]));
export function approvedStep(text: string) {
  const step = byText.get(text);
  if (!step) throw new Error("Unknown job step");
  return step;
}

const reasons = {
  web: "I can’t look things up online.",
  payments: "I can’t make payments.",
  files: "I can’t open files you haven’t shared.",
  messages: "I can’t send messages or email.",
  apps: "I can’t use other apps.",
};
export const planningInstructions = `Plan one to five steps toward a draft page.
${capabilities}
Choose exact step text strings from these tools: ${JSON.stringify(tools)}.
If the goal or completion criteria need unavailable tools, name each in missing
(${Object.keys(reasons).join(", ")}) and offer a checklist using the person's information instead.
Return {"steps":["..."],"missing":[]}. Never put the limitation in a step.`;

export function planLimits() {
  // Retain explicit tool IDs across the retry. Free text never identifies a tool.
  const gaps = new Set<keyof typeof reasons>();
  let rejected = false;

  function record(name: unknown) {
    if (typeof name === "string" && Object.hasOwn(reasons, name)) {
      gaps.add(name as keyof typeof reasons);
    }
  }

  function check(steps: unknown, missing: unknown) {
    for (const name of Array.isArray(missing) ? missing : [missing]) record(name);
    const plan: string[] = [];
    let retry = false;
    for (const step of Array.isArray(steps) ? steps : []) {
      if (typeof step === "string" && byText.has(step.trim())) {
        plan.push(step.trim());
      } else {
        retry = true;
        if (step && typeof step === "object" && "action" in step) record(step.action);
      }
    }
    rejected ||= retry;
    return { plan, retry };
  }

  function finish(plan: string[]) {
    const checklist = actions.checklist;
    if (rejected && !plan.length) plan.push(checklist);
    if (!gaps.size) return { plan, limitation: capabilities };
    if (!rejected && !plan.includes(checklist) && plan.length < 5) plan.push(checklist);
    const reason = [...gaps].map(key => reasons[key]).join(" ");
    return { plan, limitation: `${capabilities}\n${reason} I can make a checklist from what you know.` };
  }

  return { check, finish };
}
