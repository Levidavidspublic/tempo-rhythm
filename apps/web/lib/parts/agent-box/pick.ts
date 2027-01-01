export type Agent = { id: string; name: string };
const subjects = {
  code: /\b(code|coding|programming|typescript|javascript|python|bug|debug|refactor|software|function|tests?)\b|קוד|באג/i,
  research: /\b(research|investigate|compare|sources|look up)\b|מחקר/i,
  writing: /\b(write|rewrite|draft|edit|summari[sz]e|proofread|translate)\b|לנסח|לכתוב/i,
  design: /\b(design|logo|illustration|graphics)\b|עיצוב/i,
  planning: /\b(plan|organize|organise|stuck|start|focus|prioriti[sz]e|help|steps?)\b|לתכנן|להתחיל/i,
};
type Topic = keyof typeof subjects;
const specialists: Record<Topic, RegExp> = {
  code: /\b(codex|coder|developer|programmer|code|coding|software)\b/i,
  research: /\b(research|researcher|analyst)\b/i,
  writing: /\b(writer|editor|writing|translator)\b/i,
  design: /\b(design|designer|illustrator)\b/i,
  planning: /\b(planner|planning)\b/i,
};
const actions = [
  [/\b(book|reserve|schedule|call)\b|לקבוע תור|להזמין תור/i, /\b(booking|scheduler|appointments)\b/i, "appointments"],
  [/\b(send|email|mail|message|reply|forward)\b|שלח/i, /\b(email|mail|messaging)\b/i, "messages"],
  [/\b(publish|post|upload|share)\b|פרסם/i, /\b(publishing|publisher|social)\b/i, "publishing"],
  [/\b(pay|buy|purchase|order|spend)\b|לשלם/i, /\b(payments|purchasing)\b/i, "payments"],
  [/\b(delete|remove|erase)\b|מחק/i, /\b(files|cleanup)\b/i, "files"],
] as const;

export const coach = { id: "coach", name: "Coach" };
export const task = { id: "task", name: "Keep it as a task" };

// The owner’s crew list contains connected recipients only. A label can suggest
// one specialty. It never grants access or becomes instructions to a model.
export function roster(rows: unknown): Agent[] {
  if (!Array.isArray(rows)) return [];
  return rows.flatMap(row => row?.kind === "outside" && row.connected !== false && row.canReceive !== false &&
    typeof row.id === "string" && typeof row.name === "string" && row.name.trim()
    ? [{ id: row.id, name: Array.from(row.name).slice(0, 200).join("") }] : []);
}

export function pick(text: string, agents: Agent[], hint?: string) {
  const action = actions.find(([pattern]) => pattern.test(text));
  const topics = Object.keys(subjects) as Topic[];
  const topic = topics.find(key => subjects[key].test(text)) ?? topics.find(key => key === hint);
  const match = action ? action[1] : topic && specialists[topic];
  const fits = match ? agents.filter(agent => {
    const labels = [...Object.values(specialists), ...actions.map(row => row[1])];
    return match.test(agent.name) && labels.filter(label => label.test(agent.name)).length === 1;
  }) : [];
  if (action) return {
    choices: [...fits, task],
    reason: fits.length ? "it handles " + action[2] : "No connected agent can do this.",
    ask: false,
  };
  const first = hint === "budget" ? coach : fits[0] ?? coach;
  return {
    choices: [first, ...[coach, ...agents].filter(a => a.id !== first.id), task],
    reason: hint === "budget" ? "the Coach budget is used up today" :
      fits.length ? "it’s about " + topic : topic ? "it can help with " + topic : "there’s no clear match",
    ask: !topic && !hint,
  };
}
