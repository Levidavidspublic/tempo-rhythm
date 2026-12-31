import { mcp } from "@/lib/server/ops/mcp";
import { rpcRefuses, takesWords } from "@/lib/server/help-door";

export const dynamic = "force-dynamic";
function answer(request: Request) {
  return mcp(request);
}
export const POST = takesWords(answer, undefined, rpcRefuses);
export function GET() {
  return new Response(null, { status: 405, headers: { Allow: "POST, OPTIONS" } });
}
export const DELETE = GET;
