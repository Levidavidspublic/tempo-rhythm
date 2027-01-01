import { reason, validId } from "@/lib/insforge/flow/contract";
import { validDay } from "@/lib/insforge/flow/dates";
import { lookIn } from "@/lib/self/look";
import { tabSessionStore, TASK_DRAFT_TTL_MS } from "@/lib/task-draft-session";

export type OpenSend = Readonly<{
  id: string;
  title: string;
  doOn: string;
  /** A time on that day, when the person chose one. */
  dueAt?: number | null;
  projectId: string | null;
  projectName?: string;
}>;

export const unconfirmedMessage = "I can't tell yet if this was saved.";

// An existing ID is the receipt, even if the task has since changed or been removed.
export async function settleQuickAdd({ send, check, look, create, refreshAccount }: {
  refreshAccount?: () => Promise<void>;
  send: OpenSend;
  check: boolean;
  look: (id: string) => Promise<boolean>;
  create: (send: OpenSend) => Promise<unknown>;
}) {
  try {
    if (!check || !(await look(send.id))) await create(send);
    return { kind: "saved" } as const;
  } catch (error) {
    const denied = (e: unknown) => ["session", "approval", "forbidden"].includes(reason(e));
    if (denied(error)) await refreshAccount?.().catch((accountError) => {
      if (denied(accountError)) throw accountError;
    });
    return {
      kind: "unknown",
      message: reason(error) === "rate-limit"
        ? "I couldn't check yet. Try Check again in a moment."
        : unconfirmedMessage,
    } as const;
  }
}

// openDrafts discards the whole expired tab before QuickAdd mounts. Reduce it to
// unconfirmed sends and their queued text in the same account-bound draft. Never renew other drafts or retry an expired ID.
function recoverExpiredQuickAdds() {
  const store = tabSessionStore();
  const key = "tempo:flow:tab:v1";
  try {
    const raw = store && lookIn(store, key);
    if (!store || !raw) return;
    const { owner, session, savedAt, data } = JSON.parse(raw);
    const now = Date.now();
    if (!Number.isSafeInteger(savedAt) || now - savedAt < TASK_DRAFT_TTL_MS) return;
    const pages = [];
    for (const entry of JSON.parse(data).pages) {
      if (!Array.isArray(entry)) continue;
      const [scope, draft] = entry;
      if (typeof scope !== "string" || !scope.startsWith("form:add:")) continue;
      const fields = draft?.fields;
      const waiting = typeof fields?.waiting === "string" ? fields.waiting : "";
      const next = typeof fields?.next === "string" ? fields.next : "";
      // An unopened project may still be waiting to show its warning.
      const expired = fields?.expired === "yes" || (typeof fields?.id === "string" && validId(fields.id));
      if (!expired && !waiting && !next) continue;
      if (typeof draft.title !== "string" || (expired && !draft.title.trim()) || draft.title.length > 500) continue;
      pages.push([scope, {
        title: draft.title, body: "", inline: "", base: { title: "", body: "" },
        fields: {
          expired: expired ? "yes" : "", waiting, next,
          ...(expired && typeof fields.sentTitle === "string" ? { sentTitle: fields.sentTitle } : {}),
          ...(expired && typeof fields.time === "string" ? { time: fields.time } : {}),
          ...(waiting && typeof fields.waitingDays === "string" ? { waitingDays: fields.waitingDays } : {}),
          doOn: typeof fields.doOn === "string" && validDay(fields.doOn) ? fields.doOn : "",
        },
      }]);
    }
    if (pages.length) store.setItem(key, JSON.stringify({ owner, session, savedAt: now, data: JSON.stringify({ pages }) }));
  } catch {
    // Invalid or unavailable tab storage must not block opening the workspace.
  }
}

recoverExpiredQuickAdds();
