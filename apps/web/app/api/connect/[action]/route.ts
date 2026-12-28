import type { NextRequest } from "next/server";
import { connect } from "@/lib/server/ops/connect";

export async function POST(request: NextRequest, context: { params: Promise<{ action: string }> }) {
  return connect(request, (await context.params).action);
}
