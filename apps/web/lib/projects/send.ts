import { reason } from "@/lib/insforge/flow/contract";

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
    switch (reason(error)) {
      case "validation":
        return { kind: "refused", message: "Check the task title and day." } as const;
      case "rate-limit":
        return { kind: "refused", message: "Please wait before trying again." } as const;
      case "session":
      case "approval":
      case "forbidden":
        throw error; // The workspace clears drafts when access is revoked.
      default:
        return { kind: "unknown" } as const;
    }
  }
}
