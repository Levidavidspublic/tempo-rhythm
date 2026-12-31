import { concern } from "../../../ai/crisis";
import { medicineFree, namesMedicine, sentencesIn } from "../../../ai/dose";
import { retiredGuard, withoutRetired } from "../../../ai/retired-guard";
import { isChatId } from "../../../conversationHistory";
import {
  parseChips,
  type SourceChip,
  type SourceContext,
  searchContext,
} from "../../../sources/search";
import { helpFor } from "../../help-door";
import type { Input, Rpc } from "../connect";

async function fingerprint(text: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes), (x) => x.toString(16).padStart(2, "0")).join("");
}

// Keep no second copy of a private document. Only the server's retrieval rows
// can supply a passage, never a quote, title or URL in the generated answer.
export async function snapshots(chips: SourceChip[], context: SourceContext) {
  return Promise.all(
    chips.map(async (chip) => {
      const item = context.items.find(
        (i) => i.ref === chip.ref && i.id === chip.id && i.kind === chip.kind
      );
      return item ? { ...chip, digest: await fingerprint(item.text) } : chip;
    })
  );
}

export function webAddress(raw: unknown) {
  if (typeof raw !== "string") return;
  try {
    const url = new URL(raw);
    if (url.protocol === "https:" && !url.username && !url.password) return url.href;
  } catch {
    return;
  }
}

export async function answers(u: string, a: Input, db: Rpc) {
  // The reason is read first. Whatever is refused for its length, its id or its words brings the help line along.
  const help = a.reason === undefined ? null : helpFor(JSON.stringify(a.reason));
  const refused = { ok: false, ...(help && { help }) };
  const id = a.id;
  if (!isChatId(id)) return refused;
  if (a.op === "answerVote") {
    const { vote, reason = "" } = a;
    if (
      (vote !== -1 && vote !== 0 && vote !== 1) ||
      typeof reason !== "string" ||
      reason.length > 240 ||
      (reason && vote !== -1) ||
      concern(reason) === "clear"
    )
      return refused;
    const saved = await db("part_answers", {
      u,
      op: "vote",
      a: { id, vote, reason: reason || null },
    });
    return saved.ok === true ? { ok: true } : refused;
  }
  if (a.op !== "answerSources") return { ok: false };
  const data = await db("part_answers", { u, op: "sources", a: { id } });
  if (!data.ok || !Array.isArray(data.sources)) return { ok: false };
  const rows: Input[] = data.sources;
  const { wordings } = await retiredGuard(() => db("flow_coach", { u, op: "retired", a: {} }))();
  if (!wordings) throw Error("Sources unavailable");
  const question = typeof data.question === "string" ? data.question : "";
  const context = await searchContext(u, question, String(data.chat), {
    db: async (name, args) => {
      const raw = await db(name, args);
      return {
        hits: Array.isArray(raw.hits) ? medicineFree(withoutRetired(raw.hits, wordings)) : [],
      };
    },
  });
  const items = withoutRetired(context.items, wordings);
  const details = [];
  for (const chip of parseChips(rows)) {
    const row = rows.find((r) => r?.ref === chip.ref && r.id === chip.id);
    if (!row) continue;
    for (const item of items) {
      if (item.id !== chip.id || item.kind !== chip.kind) continue;
      const passage =
        item.kind === "knowledge"
          ? sentencesIn(item.text)
              .map((s) => s.text)
              .filter((s) => !namesMedicine(s))
              .join(" ")
          : item.text;
      if (!passage || (row.digest && row.digest !== (await fingerprint(passage)))) continue;
      details.push({
        ...chip,
        passage,
        verified: !!row.digest,
        date: typeof row.date === "number" ? row.date : undefined,
        url: chip.kind === "link" ? webAddress(row.url) : undefined,
      });
      break;
    }
  }
  return { ok: true, details };
}
