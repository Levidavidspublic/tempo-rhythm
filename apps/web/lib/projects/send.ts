import { reason, validId } from "@/lib/insforge/flow/contract";
import { validDay } from "@/lib/insforge/flow/dates";
import { tabSessionStore, TASK_DRAFT_TTL_MS } from "@/lib/task-draft-session";
import { UnconfirmedReceipt } from "./store";

export type OpenSend = Readonly<{
  id: string;
  title: string;
  doOn: string;
  projectId: string | null;
  projectName?: string;
}>;

// An existing ID is the receipt, even if the task has since changed or been removed.
export async function settleQuickAdd({ send, check, look, create }: {
  send: OpenSend;
  check: boolean;
  look: (id: string) => Promise<boolean>;
  create: (send: OpenSend) => Promise<unknown>;
}) {
  try {
    if (!check || !(await look(send.id))) await create(send);
    return { kind: "saved" } as const;
  } catch (error) {
    const code = reason(error);
    // The workspace clears drafts when access is revoked.
    if (code === "session" || code === "approval" || code === "forbidden") throw error;
    // A refusal of a retry says nothing about an earlier POST still in flight.
    if (!check && code === "validation")
      return { kind: "refused", message: "Check the task title and day." } as const;
    if (!check && code === "rate-limit")
      return { kind: "refused", message: "Please wait before trying again." } as const;
    return {
      kind: "unknown",
      message: code === "rate-limit" || (error instanceof UnconfirmedReceipt && reason(error.lookupError) === "rate-limit")
        ? "I couldn't check yet. Try Check again in a moment."
        : "",
    } as const;
  }
}

// openDrafts discards the whole expired tab before QuickAdd mounts. Reduce it to
// unconfirmed titles and days in the same account-bound draft. Never renew other drafts or retry an expired ID.
function recoverExpiredQuickAdds() {
  const store = tabSessionStore();
  const key = "tempo:flow:tab:v1";
  try {
    const raw = store?.getItem(key);
    if (!store || !raw) return;
    const { owner, savedAt, data } = JSON.parse(raw);
    const now = Date.now();
    if (!Number.isSafeInteger(savedAt) || now - savedAt < TASK_DRAFT_TTL_MS) return;
    const pages = [];
    for (const entry of JSON.parse(data).pages) {
      if (!Array.isArray(entry)) continue;
      const [scope, draft] = entry;
      if (typeof scope !== "string" || !scope.startsWith("form:add:")) continue;
      const fields = draft?.fields;
      // An unopened project may still be waiting to show its warning.
      if (fields?.expired !== "yes" && !(typeof fields?.id === "string" && validId(fields.id))) continue;
      if (typeof draft.title !== "string" || !draft.title.trim() || draft.title.length > 500) continue;
      pages.push([scope, {
        title: draft.title, body: "", inline: "", base: { title: "", body: "" },
        fields: { expired: "yes", doOn: typeof fields.doOn === "string" && validDay(fields.doOn) ? fields.doOn : "" },
      }]);
    }
    if (pages.length) store.setItem(key, JSON.stringify({ owner, savedAt: now, data: JSON.stringify({ pages }) }));
  } catch {
    // Invalid or unavailable tab storage must not block opening the workspace.
  }
}

recoverExpiredQuickAdds();
