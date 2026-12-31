import { message } from "@/lib/server/ops/dashboard-a2a";
import { noWords } from "@/lib/server/help-door";

function answer(request: Request) {
  if (new URL(request.url).pathname !== "/api/a2a/message:send")
    return new Response(null, { status: 404 });
  return message(request);
}
export const POST = noWords("An agent with a token calls this. No person reads the refusal.", answer);
