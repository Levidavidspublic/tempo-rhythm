// The model selects actions. Only these server-owned instructions can reach a run.
const checklist = "Draft a checklist from the details you shared";
const tools = {
  tempo: ["Look for useful details in your chats and sources", "Summarize the details you shared"],
  knowledge: [
    "List options and trade-offs",
    "Identify questions still to answer",
    "Put the steps in order",
    "Group related ideas",
  ],
  proposal: [
    checklist,
    "Draft two small actions",
    "Write a draft message for you to review",
    "Outline a page for you to review",
    "Draft a schedule for you to review",
  ],
};
const allowed = new Set(Object.values(tools).flat());

export const planningInstructions = `Plan one to five steps toward a draft page.
Your only tools are matching Tempo chats and sources, your own general knowledge and
writing a page proposal for review. No web, live information or outside apps.
Choose exact strings from this list by tool: ${JSON.stringify(tools)}.
If the goal or completion criteria need unavailable tools, name each in missing
(web or apps) and offer a checklist using the person's information instead.
Return {"steps":["..."],"missing":[]}. Never put the limitation in a step.`;

const web = /\b(web|internet|online|browse|google search|https?|(?:current|live|latest|today’s|today's)\b.{0,40}\b(?:listings|prices|news|rates|weather|availability)|(?:find|search for)\b.{0,40}\blistings)\b/i;
const apps = /\b(gmail|slack|whatsapp|outlook|google calendar|book a|my calendar|my inbox)\b|(?:^|\bplease |\band )send\b/i;

export function planLimits(request: string) {
  // A floor for obvious requests even if the model overlooks the missing tool.
  let needsWeb = web.test(request);
  let needsApps = apps.test(request);
  let rejected = false;

  function check(steps: unknown, missing: unknown) {
    if (Array.isArray(missing)) {
      needsWeb ||= missing.includes("web");
      needsApps ||= missing.some((name) => name !== "web");
    }
    const plan: string[] = [];
    let retry = false;
    for (const step of Array.isArray(steps) ? steps : []) {
      if (typeof step === "string" && allowed.has(step.trim())) {
        plan.push(step.trim());
      } else {
        retry = true;
        rejected = true;
        const description = JSON.stringify(step);
        needsWeb ||= web.test(description);
        needsApps ||= apps.test(description) || (!web.test(description) && typeof step === "object");
      }
    }
    return { plan, retry };
  }

  function finish(plan: string[]) {
    if (!needsWeb && !needsApps && !rejected) return { plan };
    const reason = needsWeb && needsApps ? "I can’t look things up online or use other apps."
      : needsWeb ? "I can’t look things up online."
      : needsApps ? "I can’t use other apps."
      : "I can’t do that step with the tools I have.";
    if (!plan.length || (!rejected && !plan.includes(checklist) && plan.length < 5))
      plan.push(checklist);
    return { plan, limitation: `${reason} I can make a checklist from what you know.` };
  }

  return { check, finish };
}
