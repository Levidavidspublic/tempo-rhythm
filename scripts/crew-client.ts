// Server-side adapter for the existing crew skill. The caller owns transport
// and authentication. All operations use the beta-supported message route.
import { z } from "zod";

type Offer = {
  to: string;
  goal: string;
  deliverable: string;
  minutes: number;
  format?: "document" | "slides" | "chart";
  cents?: number;
  id?: string;
};
const taskReply = z.object({
  task: z.object({
    id: z.uuid(),
    contextId: z.string(),
    status: z.object({ state: z.string() }),
    metadata: z.object({
      phase: z.enum([
        "review",
        "working",
        "waiting",
        "return",
        "completed",
        "failed",
        "canceled",
      ]),
      due: z.string(),
      brief: z.object({
        id: z.uuid().optional(),
        goal: z.string(),
        deliverable: z.string(),
        to: z.uuid(),
        minutes: z.number(),
        cents: z.number(),
        format: z.string(),
        project: z.string().optional(),
        file: z.string().optional(),
        instructions: z.string().optional(),
      }),
    }),
    artifacts: z
      .tuple([
        z.object({
          artifactId: z.uuid(),
          parts: z.tuple([z.object({ text: z.string() })]),
        }),
      ])
      .optional(),
  }),
});
const inboxReply = z.object({
  message: z.object({
    role: z.literal("ROLE_AGENT"),
    parts: z.tuple([z.object({ data: z.object({ ids: z.array(z.uuid()) }) })]),
  }),
});

export class CrewProblem extends Error {
  constructor(
    readonly status: number,
    readonly help?: string,
  ) {
    super(help ?? "Agent request failed (" + status + ")");
  }
}

export function crewClient(
  post: (path: string, init: RequestInit) => Promise<Response>,
) {
  async function send(
    op: string,
    fields: Partial<Offer> & { result?: string },
    messageId: string,
  ) {
    const response = await post("/api/a2a/message:send", {
      method: "POST",
      cache: "no-store",
      credentials: "omit",
      redirect: "error",
      headers: { "A2A-Version": "1.0", "Content-Type": "application/a2a+json" },
      body: JSON.stringify({
        message: {
          role: "ROLE_USER",
          messageId,
          taskId: fields.id,
          parts: [{ data: { ...fields, skill: "crew", op } }],
        },
      }),
    });
    const body: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const help =
        response.status === 422
          ? z.object({ title: z.string() }).safeParse(body).data?.title
          : undefined;
      throw new CrewProblem(response.status, help);
    }
    return body;
  }
  async function task(
    op: "offer" | "get" | "cancel" | "finish",
    fields: Partial<Offer> & { result?: string },
    messageId: string = crypto.randomUUID(),
  ) {
    const parsed = taskReply.safeParse(await send(op, fields, messageId));
    if (!parsed.success) throw new CrewProblem(502);
    const { id, contextId, metadata, artifacts, status } = parsed.data.task;
    const { phase, brief, due } = metadata;
    const state =
      phase === "review" || phase === "return"
        ? "INPUT_REQUIRED"
        : phase === "waiting"
          ? "WORKING"
          : phase.toUpperCase();
    if (
      status.state !== "TASK_STATE_" + state ||
      (op !== "offer" && id !== fields.id) ||
      (op === "offer" &&
        (brief.id !== fields.id ||
          brief.to !== fields.to ||
          brief.goal !== fields.goal ||
          brief.deliverable !== fields.deliverable ||
          brief.minutes !== fields.minutes ||
          brief.format !== (fields.format ?? "document") ||
          brief.cents !== (fields.cents ?? 0))) ||
      (artifacts && (phase !== "completed" || artifacts[0].artifactId !== id))
    )
      throw new CrewProblem(502);
    return {
      id,
      contextId,
      phase,
      brief,
      due,
      result: artifacts?.[0].parts[0].text,
    };
  }
  return {
    async inbox() {
      const parsed = inboxReply.safeParse(
        await send("inbox", {}, crypto.randomUUID()),
      );
      if (!parsed.success) throw new CrewProblem(502);
      return parsed.data.message.parts[0].data.ids;
    },
    // Retain the same message ID when retrying an unconfirmed proposal.
    offer: (brief: Offer, messageId: string) => task("offer", brief, messageId),
    get: (id: string) => task("get", { id }),
    cancel: (id: string) => task("cancel", { id }),
    finish: (id: string, result: string) => task("finish", { id, result }),
  };
}
