import type { NextRequest } from "next/server";
import { sourcesUploadRoute } from "@/lib/server/ops/sources";
import { noWords } from "@/lib/server/help-door";

async function answer(request: NextRequest) {
  return sourcesUploadRoute(request);
}
export const POST = noWords("A file and a chat id. The coach checks the text of a file when it reads it.", answer);
