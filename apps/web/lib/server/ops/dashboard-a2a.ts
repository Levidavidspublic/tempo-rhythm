import { enabled, exchange } from "./crew";
import { z } from "zod";
import {
  generateToken,
  hashToken,
  isTokenShaped,
  parseBearer,
  tokenDisplayPrefix,
} from "@/convex/lib/mcp/token";
import { checked } from "../../dashboards/definition";
import { readWords, takesWords } from "../help-door";
import { type Rpc, rpc } from "./connect";

// A2A 1.0, HTTP+JSON. Dashboard messages remain synchronous.
export function agentCard(origin: string) {
  return {
    name: enabled() ? "Tempo agents and dashboards" : "Tempo dashboards",
    version: "1.0.0",
    description: "Send one data part with a skill. Only the owner can approve a proposal.",
    supportedInterfaces: [
      {
        url: new URL("/api/a2a", origin).href,
        protocolBinding: "HTTP+JSON",
        protocolVersion: "1.0",
      },
    ],
    capabilities: { streaming: false, pushNotifications: false },
    defaultInputModes: ["application/json"],
    defaultOutputModes: ["application/json"],
    securitySchemes: { room: { httpAuthSecurityScheme: { scheme: "Bearer" } } },
    securityRequirements: [{ schemes: { room: { list: [] } } }],
    skills: [
      ...(enabled() ? [{
        id: "crew",
        name: "Work together",
        tags: ["tasks", "drafts"],
        description:
          "Send one data part with skill crew. Use op inbox for assigned IDs, get or cancel with id, finish with id and result, or offer with to (agent ID), goal, deliverable, minutes, optional cents and parent id. Poll tasks/{id}. The owner reviews each delivery.",
      }] : []),
      {
        id: "read",
        name: "Read a dashboard",
        description:
          'Send {"skill":"read"} for the shared layout and version. No underlying records.',
        tags: ["dashboard", "read"],
      },
      {
        id: "propose",
        name: "Propose a dashboard",
        description:
          "Send skill propose and a definition with name, purpose, layout and blocks. Each block needs kind, source and settings.limit.",
        tags: ["dashboard", "proposal"],
      },
      {
        id: "change",
        name: "Propose a change",
        description:
          "Send skill change, the version you read and a replacement definition for review.",
        tags: ["dashboard", "proposal"],
      },
    ],
  };
}
const content = z.discriminatedUnion("skill", [
  z.strictObject({ skill: z.literal("read") }),
  z.strictObject({ skill: z.literal("propose"), definition: z.unknown() }),
  z.strictObject({
    skill: z.literal("change"),
    definition: z.unknown(),
    version: z.number().int().positive(),
  }),
]);
const send = z.object({
  message: z.object({
    messageId: z.string().min(1).max(128),
    role: z.literal("ROLE_USER"),
    contextId: z.string().min(1).max(128).optional(),
    taskId: z.never().optional(),
    parts: z.tuple([
      z.strictObject({
        data: content,
        mediaType: z.literal("application/json").optional(),
        metadata: z.record(z.string(), z.unknown()).optional(),
      }),
    ]),
  }),
  configuration: z
    .object({
      acceptedOutputModes: z.array(z.string()).optional(),
      pushNotificationConfig: z.never().optional(),
    })
    .optional(),
});
function problem(status: number, title: string, type = "about:blank", extra = {}) {
  const headers = new Headers({
    "cache-control": "private, no-store",
    "content-type": "application/problem+json",
  });
  if (status === 401) headers.set("www-authenticate", 'Bearer realm="tempo-dashboards"');
  if (status === 429) headers.set("retry-after", "60");
  return Response.json({ type, title, status, ...extra }, { status, headers });
}
// The existing connector hashes unmodified planner tokens. A separate input domain
// keeps a dashboard bearer out of the planner and a planner bearer out of dashboards.
const scopedHash = (token: string) => hashToken("A2A:" + token);
export async function issueDashboardToken() {
  const token = generateToken();
  return { token, hash: await scopedHash(token), prefix: tokenDisplayPrefix(token) };
}
async function credential(request: Request) {
  const token = parseBearer(request.headers.get("authorization"));
  return token && isTokenShaped(token) ? scopedHash(token) : null;
}
async function answerMessage(request: Request, db: Rpc = rpc, identify = credential) {
  if (request.headers.has("origin") || request.headers.has("cookie"))
    return problem(403, "Use an agent connection");
  const h = await identify(request);
  if (!h) return problem(401, "Agent token required");
  const version =
    request.headers.get("A2A-Version") ?? new URL(request.url).searchParams.get("A2A-Version");
  if (!/^1\.0(?:\.\d+)?$/.test(version ?? ""))
    return problem(
      400,
      "Unsupported protocol version",
      "https://a2a-protocol.org/errors/version-not-supported",
      { supportedVersions: ["1.0"] }
    );
  if (!/^application\/(?:a2a\+)?json(?:;|$)/i.test(request.headers.get("content-type") ?? ""))
    return problem(415, "JSON required");
  const raw = await readWords(request, 16384);
  if (raw === null) return problem(413, "Message too large");
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return problem(400, "Invalid JSON");
  }
  const candidate = value as { message?: { parts?: { data?: { skill?: unknown } }[] } };
  if (candidate?.message?.parts?.[0]?.data?.skill === "crew")
    return enabled() ? exchange(request, db, value) : problem(404, "Unavailable");
  const body = send.safeParse(value).data;
  if (!body) return problem(400, "Expected one dashboard data part");
  const modes = body.configuration?.acceptedOutputModes;
  if (modes?.length && !modes.includes("application/json"))
    return problem(
      400,
      "Only JSON is available",
      "https://a2a-protocol.org/errors/content-type-not-supported"
    );
  const { messageId, contextId, parts } = body.message;
  const command = parts[0].data;
  const definition = command.skill === "read" ? null : checked(command.definition);
  if (command.skill !== "read" && !definition) return problem(400, "Invalid dashboard");
  try {
    const out = await db("dashboard_message", {
      h,
      op: command.skill,
      a: { messageId, definition, version: command.skill === "change" ? command.version : null },
    });
    if (typeof out.status === "number") return problem(out.status, "Dashboard request declined");
    const data =
      command.skill === "read"
        ? { definition: checked(out.definition), version: out.version }
        : { proposalId: out.id, status: "pending" };
    if (command.skill === "read" ? !data.definition : !data.proposalId)
      return problem(503, "Dashboard unavailable");
    return Response.json(
      {
        message: {
          messageId: crypto.randomUUID(),
          contextId: contextId ?? crypto.randomUUID(),
          role: "ROLE_AGENT",
          parts: [{ data, mediaType: "application/json" }],
        },
      },
      {
        headers: {
          "cache-control": "private, no-store",
          "content-type": "application/a2a+json",
          "A2A-Version": "1.0",
        },
      }
    );
  } catch {
    return problem(503, "Dashboard unavailable");
  }
}
export const message = takesWords(answerMessage);
