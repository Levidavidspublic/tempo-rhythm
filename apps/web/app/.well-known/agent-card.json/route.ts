import { agentCard } from "@/lib/server/ops/dashboard-a2a";

export function GET(request: Request) {
  return Response.json(agentCard(new URL(request.url).origin), {
    headers: { "cache-control": "no-store" },
  });
}
