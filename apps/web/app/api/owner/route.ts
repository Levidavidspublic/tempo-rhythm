import { version } from "../../../package.json";
import { NextRequest } from "next/server";
import { noWords } from "../../../lib/server/help-door";
import type { Snapshot } from "../../../lib/parts/owner/data";

export const dynamic = "force-dynamic";

function closed() {
  return new Response("Not found", { status: 404, headers: { "cache-control": "no-store" } });
}

async function read(headers: Headers, api = false) {
  if (process.env.NEXT_PUBLIC_TEMPO_PART_OWNER !== "1") return null;
  try {
    const { ownerRoom } = await import("../../../lib/server/ops/parts/owner");
    const { readInsforgeEntryIdentity } = await import("../../../lib/insforge/server-session");
    const { SESSION_REQUEST_HEADER } = await import("../../../lib/insforge/session-header");
    const { AGENT_COOKIE } = await import("../../../lib/access/visit");
    const input = new Headers(headers);
    input.delete("content-length");
    if (!api) {
      input.set(SESSION_REQUEST_HEADER, "1");
      input.set("content-type", "application/json");
    }
    // No caller-supplied operation or arguments reach the database.
    const request = new NextRequest("https://example.invalid/api/owner", {
      method: "POST",
      headers: input,
      body: JSON.stringify({ op: "read" }),
    });
    if (request.cookies.has(AGENT_COOKIE) || input.has("authorization")) return null;
    // Verify the ordinary session without recording an agent visit. ownerRoom rejects agent identities.
    const response = await ownerRoom(request, undefined, (req) => readInsforgeEntryIdentity(req), {
      NODE_ENV: process.env.NODE_ENV,
      NEXT_PUBLIC_TEMPO_PART_OWNER: process.env.NEXT_PUBLIC_TEMPO_PART_OWNER,
      NEXT_PUBLIC_TEMPO_PART_FEEDBACK: process.env.NEXT_PUBLIC_TEMPO_PART_FEEDBACK,
      TEMPO_OWNER_ID: process.env.TEMPO_OWNER_ID,
    });
    if (!response.ok) return null;
    const data: Snapshot = await response.json();
    const { report } = await import("../../../lib/parts/switchboard/catalog");
    const built = process.env.TEMPO_BUILD_PARTS?.split(",");
    const rows = report(process.env);
    return {
      version,
      commit: data.versions.Here,
      counts: {
        Waiting: data.people.length,
        "Active today": data.today,
        "Active this week": data.week,
        "Link failures today": data.linkFailures,
      },
      parts: rows.map(({ name, flag, on }) => ({ name, on: built?.includes(flag) ?? on })),
      missing: [
        ...new Set(
          rows.flatMap((row) =>
            row.checks.filter((check) => !check.set && !check.optional).map((check) => check.name)
          )
        ),
      ].sort(),
    };
  } catch {
    return null;
  }
}

async function post(request: NextRequest) {
  if (process.env.NEXT_PUBLIC_TEMPO_PART_OWNER !== "1") return closed();
  try {
    const { readBodyLimited } = await import("../../../lib/server/read-body");
    const body = await readBodyLimited(request, 2048);
    if (!body || JSON.parse(body)?.op !== "read") return closed();
    const data = await read(request.headers, true);
    if (data) return Response.json(data, { headers: { "cache-control": "private, no-store" } });
  } catch {
    return closed();
  }
  return closed();
}

// Share the server read with both views without adding a route export or making an HTTP round trip.
export const POST = Object.assign(noWords("One fixed read, nothing else is accepted.", post), { read });
export { closed as GET, closed as PUT, closed as PATCH, closed as DELETE, closed as OPTIONS };
