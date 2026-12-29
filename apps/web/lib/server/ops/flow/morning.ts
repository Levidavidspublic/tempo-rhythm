import { crisis, emergencyAnswer } from "../../../ai/crisis";
import { doseSentence } from "../../../ai/dose";
import type { TeamWork } from "../../../harness/team";
import type { Rpc } from "../connect";
import { flowSql } from "./proposals";

type Reading = { source: string; items?: string[] };
type Outside = { source: string; text: string | null };
export type CrewWork = TeamWork & {
  crewBrief?: { morning?: boolean; journal?: boolean; goal: string; deliverable: string; instructions?: string; file?: string };
  outside?: Outside[];
};

function helpFor(items: string[]) {
  for (const item of items) {
    if (emergencyAnswer(item)) return item.trim();
    for (const line of item.split(/[\r\n]+/u)) {
      if (crisis(line)) return doseSentence("emergency", line);
    }
    if (crisis(item)) return doseSentence("emergency", item);
  }
}

function excerpt(text: string, limit: number) {
  const chars = Array.from(text);
  return chars.length <= limit ? text : chars.slice(0, limit - 1).join("") + "…";
}

export async function collect(sources: string[], read: (source: string) => Promise<string[]>) {
  return Promise.all(sources.map(async (source): Promise<Reading> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const items = await Promise.race([
        read(source),
        new Promise<never>((_, reject) => { timer = setTimeout(reject, 5000); }),
      ]);
      const help = helpFor(items);
      return { source, items: help ? [help] : items.map(item => excerpt(item, 120)) };
    } catch {
      return { source };
    } finally {
      clearTimeout(timer);
    }
  }));
}

// No tool calls or prompt interpolation. An outside line can only appear as attributed text.
export function order(readings: Reading[], outside: Outside[]) {
  const sources = [...readings, ...outside.map(({source,text}) => ({
    source: "Outside · " + source, items: text ? [text] : undefined,
  }))];
  const missing = sources.filter(r => !r.items).map(r => r.source);
  const help = helpFor(sources.flatMap(r => r.items ?? []));
  const seen = new Set<string>();
  const entries = sources.flatMap(({source,items}) => (items ?? []).map(item => {
    const text = excerpt(item, 180).replace(/\s+/gu, " ").trim();
    return { source, text, reply: /[?？]$/u.test(text), needs: source === "Tasks" || /[?？]$/u.test(text) };
  })).filter(({text}) => {
    const key = text.normalize("NFC").toLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  // Keep the leading item from each source ahead of additional items from the same source.
  const first = new Set<string>();
  const ranked = entries.map(e => {
    const rank = Number(first.has(e.source)) * 4 + (e.needs ? 0 : 1);
    first.add(e.source);
    return { ...e, rank };
  });
  return { missing, help, items: help ? [] : ranked.sort((a,b) => a.rank-b.rank).slice(0,4) };
}

export function write({missing,items,help}: ReturnType<typeof order>) {
  if (help) return help;
  const lines = items.map(({source,text,needs,reply},i) =>
    [i === 0 ? "First" : needs ? "Needs you" : "Update", source, text].join(" · ") +
    (reply ? "\nDraft reply · Thanks for asking. I’ll check and get back to you." : ""));
  if (!lines.length) lines.push("No priorities found in the available sources.");
  if (missing.length) lines.push("Missing · " + missing.join(", "));
  return lines.join("\n");
}

export async function crewStep(db: Rpc, work: CrewWork) {
  const { owner, id, lease, results, crewBrief: brief } = work;
  if (!brief) throw Error("Missing brief");
  const call = (op: string, extra: object) => flowSql(db,"flow_jobs",owner,op,{id,lease,...extra});
  let result = results.at(-1);
  if (!brief.morning) {
    // Rebuild from the approved brief even on a retry. The checkpoint allows 6,000
    // characters while the final page allows 12,000.
    result = [brief.deliverable, "Purpose", brief.goal, brief.instructions, brief.file,
      "Review the details and confirm the next step."].filter(Boolean).join("\n");
    if (!results.length) await call("_save", {result: result.length <= 6000 ? result :
      "Draft assembled. Review the complete goal, instructions and shared text in the draft."});
  } else if (results.length < work.plan.length) {
    if (!results.length) {
      const readings = await collect(brief.journal === false ? ["Tasks","Calendar"] : ["Tasks","Calendar","Jobs"], async source =>
        (await call("_read",{source})).items as string[]);
      result = JSON.stringify(readings);
    } else if (results.length === 1) {
      result = JSON.stringify(order(JSON.parse(results[0]),work.outside ?? []));
    } else {
      result = write(JSON.parse(results[1]));
    }
    await call("_save",{result});
    if (results.length + 1 < work.plan.length) return;
  }
  await call("_finish",{body:result});
}
