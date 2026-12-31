import { exchange } from "@/lib/server/ops/crew";
import { rpc } from "@/lib/server/ops/connect";
import { noWords } from "@/lib/server/help-door";
type Context = { params: Promise<{ id: string }> };
export async function GET(request: Request, { params }: Context) {
  return exchange(request, rpc, undefined, (await params).id);
}
async function answer(request: Request, { params }: Context) {
  const { id } = await params;
  if (!id.endsWith(":cancel")) return new Response(null, { status: 404 });
  return exchange(request, rpc, undefined, id.slice(0, -7));
}
export const POST = noWords("An agent with a token cancels a task here.", answer);
