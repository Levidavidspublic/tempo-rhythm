import { mcp } from "@/lib/server/ops/mcp";

export const dynamic = "force-dynamic";
export function POST(request: Request) {
  return mcp(request);
}
export function GET() {
  return new Response(null, { status: 405, headers: { Allow: "POST, OPTIONS" } });
}
export const DELETE = GET;
