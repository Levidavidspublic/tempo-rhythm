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
  calls: "I can’t make phone calls.",
  apps: "I can’t use other apps.",
};
export const planningInstructions = `Plan one to five steps toward a draft page.
${capabilities}
Choose exact step text strings from these tools: ${JSON.stringify(tools)}.
If the goal or completion criteria need unavailable tools, name each in missing
(${Object.keys(reasons).join(", ")}) and offer a checklist using the person's information instead.
Return {"steps":["..."],"missing":[]}. Never put the limitation in a step.`;

export function planLimits(request: string) {
  const gaps = new Set<keyof typeof reasons>();
  let rejected = false;

  function detect(text: string) {
    if (/\b(web|internet|online|browse|google(?! calendar)|https?|(?:current|live|latest|today’s|today's)\b.{0,40}\b(?:listings|prices|news|rates|weather|availability)|(?:find|search for)\b.{0,40}\blistings)\b/i.test(text))
      gaps.add("web");
    if (/\b(pay|payments?|rent|bills?)\b/i.test(text)) gaps.add("payments");
    if (/\b(files?|pdf|open|from my computer)\b/i.test(text)) gaps.add("files");
    if (/\b(e?mails?|messages?|texts?|send|sending)\b/i.test(text) &&
        !/\b(draft|write)\b.*\bfor me to send\b/i.test(text)) gaps.add("messages");
    if (/\b(call|phone|dial)\b/i.test(text)) gaps.add("calls");
    if (/\b(gmail|slack|whatsapp|outlook|calendar|my inbox)\b/i.test(text)) gaps.add("apps");
  }
  detect(request);

  function check(steps: unknown, missing: unknown) {
    for (const name of Array.isArray(missing) ? missing : []) {
      if (typeof name === "string" && Object.hasOwn(reasons, name)) gaps.add(name as keyof typeof reasons);
      else {
        rejected = true;
        if (typeof name === "string") detect(name);
      }
    }
    const plan: string[] = [];
    let retry = false;
    for (const step of Array.isArray(steps) ? steps : []) {
      if (typeof step === "string" && byText.has(step.trim())) {
        plan.push(step.trim());
      } else {
        retry = true;
        rejected = true;
        // A field named "text" is not a request to send a message.
        if (typeof step === "string") detect(step);
        else if (step && typeof step === "object") {
          for (const value of Object.values(step)) {
            if (typeof value === "string") detect(value);
          }
        }
      }
    }
    return { plan, retry };
  }

  function finish(plan: string[]) {
    if (!gaps.size && !rejected) return { plan, limitation: capabilities };
    const reason = [...gaps].map(key => reasons[key]).join(" ") || "I can’t do that step with the tools I have.";
    const checklist = actions.checklist;
    if (!plan.length || (!rejected && !plan.includes(checklist) && plan.length < 5))
      plan.push(checklist);
    return { plan, limitation: `${capabilities}\n${reason} I can make a checklist from what you know.` };
  }

  return { check, finish };
}
