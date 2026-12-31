import { z } from "zod";
import {
  generateToken,
  hashToken,
  isTokenShaped,
  parseBearer,
} from "@/convex/lib/mcp/token";
import { crisis, conversationRoute } from "../../ai/crisis";
import { doseReply } from "../../ai/dose";
import type { Rpc, Input } from "./connect";
import { CORRECTED, DEPTH, GAP, HALF } from "./crew-limits";
import { stopEverything } from "./flow/stop-all";

export function enabled() {
  return process.env.NEXT_PUBLIC_TEMPO_CREW === "1";
}

const id = z.uuid();
const text = z
  .string()
  .min(1)
  .max(4000)
  .refine((s) => !!s.trim());
const offer = {
  to: id,
  goal: text,
  deliverable: z.string().min(1).max(200),
  minutes: z.number().int().min(1).max(10080),
  cents: z.number().int().min(0).max(1000000).default(0),
  format: z.enum(["document", "slides", "chart"]).default("document"),
};
const ownerCommand = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("morning"), journal: z.boolean().optional(), zone: z.string().max(80) }),
  z.strictObject({ op: z.literal("schedule"), zone: z.string().max(80), time: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/) }),
  z.strictObject({ op: z.literal("unschedule") }),
  z.strictObject({ op: z.literal(["list", "stopAll"]) }),
  z.strictObject({
    op: z.literal(["approve", "release", "cancel", "revoke", "stopRepeat"]),
    id,
  }),
  z.strictObject({
    op: z.literal("cap"),
    cap: z.number().int().min(0).max(1000000),
  }),
  z.strictObject({
    op: z.literal("register"),
    name: z.string().trim().min(1).max(60),
    kind: z.enum(["outside", "agents", "rooms", "jobs", "coach"]),
    delegate: z.boolean().default(false),
  }),
  z.strictObject({
    op: z.literal("offer"),
    ...offer,
    project: z.string().min(1).max(100),
    instructions: z.string().max(2000),
    file: z.string().max(4000),
    daily: z.boolean(),
  }),
]);
const data = z.discriminatedUnion("op", [
  z.strictObject({
    skill: z.literal("crew"),
    op: z.literal("offer"),
    ...offer,
    id: id.optional(),
  }),
  z.strictObject({
    skill: z.literal("crew"),
    op: z.literal("finish"),
    id,
    result: text,
  }),
  z.strictObject({
    skill: z.literal("crew"),
    op: z.literal(["get", "cancel"]),
    id,
  }),
  z.strictObject({ skill: z.literal("crew"), op: z.literal("inbox") }),
]);
const envelope = z.object({
  message: z.object({
    messageId: z.string().min(1).max(128),
    role: z.literal("ROLE_USER"),
    parts: z.tuple([z.object({ data })]),
    taskId: id.optional(),
    contextId: z.string().min(1).max(128).optional(),
  }),
  configuration: z
    .object({ pushNotificationConfig: z.never().optional() })
    .optional(),
});

function help(input: Input) {
  const texts = [
    "goal",
    "result",
    "instructions",
    "file",
    "deliverable",
    "project",
    "name",
  ].map((field) => input[field]).filter((s): s is string => typeof s === "string" && !!s);
  // Danger in any field wins over medicine in an earlier one.
  const danger = texts.find((s) => crisis(s));
  if (danger) return doseReply("emergency", danger);
  for (const s of texts) {
    const own = conversationRoute(s, []).own;
    if (own) return own;
  }
}
const digest = (token: string) => hashToken("Tempo crew:" + token);
export async function control(
  u: string,
  raw: unknown,
  db: Rpc,
): Promise<Input> {
  // Help comes first, also for a text that is too long or has a wrong field beside it.
  const advice = help(raw && typeof raw === "object" ? (raw as Input) : {});
  if (advice) return { status: 422, help: advice };
  const a = ownerCommand.safeParse(raw).data;
  if (!a) return { status: 400 };
  if (a.op === "stopAll") {
    const { failed, jobs, message } = await stopEverything(db, u, true);
    return failed ? { status: failed, help: HALF } : { jobs, message };
  }
  const token = a.op === "register" ? generateToken() : undefined;
  // One spelling for one project. The database compares the names and refuses an empty one.
  const command = a.op === "offer" ? { ...a, project: a.project.normalize().replace(/\s+/g, " ").trim() } : a;
  const out = await db("crew", {
    u,
    h: null,
    op: a.op,
    a: token ? { ...command, digest: await digest(token) } : command,
  });
  if (a.op === "offer" && out.status === 409 && out.gap) return { status: 409, help: GAP };
  if (a.op === "offer" && out.corrected) return { ...out, message: CORRECTED };
  return token && out.id ? { ...out, token } : out;
}
const headers = {
  "cache-control": "private, no-store",
  "A2A-Version": "1.0",
  "content-type": "application/a2a+json",
};
const json = (value: unknown) => Response.json(value, { headers });
function error(status: number, title: string, type = "about:blank") {
  return Response.json(
    { type, title, status },
    {
      status,
      headers: {
        ...headers,
        "content-type": "application/problem+json",
        ...(status === 401 ? { "WWW-Authenticate": "Bearer" } : {}),
      },
    },
  );
}
export async function exchange(
  request: Request,
  db: Rpc,
  raw?: unknown,
  taskId?: string,
) {
  if (!enabled()) return error(404, "Unavailable");
  if (request.headers.has("origin") || request.headers.has("cookie"))
    return error(403, "Agent connection required");
  const token = parseBearer(request.headers.get("authorization"));
  if (!token || !isTokenShaped(token))
    return error(401, "Agent token required");
  const version =
    request.headers.get("A2A-Version") ??
    new URL(request.url).searchParams.get("A2A-Version");
  if (!/^1\.0(?:\.\d+)?$/.test(version ?? ""))
    return error(
      400,
      "Unsupported version",
      "https://a2a-protocol.org/errors/version-not-supported",
    );
  const msg = envelope.safeParse(raw).data?.message;
  const a = taskId
    ? data.safeParse({
        skill: "crew",
        op: request.method === "GET" ? "get" : "cancel",
        id: taskId,
      }).data
    : msg?.parts[0].data;
  if (!a || (msg?.taskId && (!("id" in a) || a.id !== msg.taskId)))
    return error(400, "Invalid agent message");
  const advice = help(a);
  if (advice) return error(422, advice);
  try {
    const hashed = await digest(token);
    const out = await db("crew", {
      u: null,
      h: hashed,
      op: a.op,
      a: { ...a, messageId: msg?.messageId, contextId: msg?.contextId },
    });
    if (typeof out.status === "number") {
      // Only the last agent of a full chain gets this sentence.
      if (out.status === 409 && out.depth) return error(409, DEPTH);
      return error(
        out.status,
        "Task unavailable",
        out.status === 404
          ? "https://a2a-protocol.org/errors/task-not-found"
          : "about:blank",
      );
    }
    if (a.op === "inbox")
      return json({
        message: {
          messageId: crypto.randomUUID(),
          role: "ROLE_AGENT",
          parts: [{ data: { ids: out.ids } }],
        },
      });
    const state =
      out.state === "review" || out.state === "return"
        ? "INPUT_REQUIRED"
        : out.state === "waiting"
          ? "WORKING"
          : String(out.state).toUpperCase();
    const task = {
      id: out.id,
      contextId: out.contextId ?? out.id,
      status: { state: "TASK_STATE_" + state },
      metadata: { brief: out.brief, due: out.due, phase: out.state },
      ...(out.answer
        ? { artifacts: [{ artifactId: out.id, parts: [{ text: out.answer }] }] }
        : {}),
    };
    return json(taskId ? task : { task });
  } catch {
    return error(503, "Unavailable");
  }
}
