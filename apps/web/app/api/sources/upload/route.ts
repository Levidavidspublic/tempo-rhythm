import type { NextRequest } from "next/server";
import { sourcesUploadRoute } from "@/lib/server/ops/sources";

export async function POST(request: NextRequest) {
  return sourcesUploadRoute(request);
}
