import { mcp } from "@/lib/server/ops/mcp";
import { noWords } from "@/lib/server/help-door";

export const dynamic = "force-dynamic";
function answer(request: Request) {
  return mcp(request);
}
export const POST = noWords("A program with a token calls this. No person reads the refusal.", answer);
export function GET() {
  return new Response(null, { status: 405, headers: { Allow: "POST, OPTIONS" } });
}
export const DELETE = GET;
