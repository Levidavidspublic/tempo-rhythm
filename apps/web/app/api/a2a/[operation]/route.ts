import { message } from "@/lib/server/ops/dashboard-a2a";

export function POST(request: Request) {
  if (new URL(request.url).pathname !== "/api/a2a/message:send")
    return new Response(null, { status: 404 });
  return message(request);
}
