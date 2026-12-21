import type { NextRequest } from "next/server";
import { roomsRoute } from "@/lib/server/ops/rooms";

export async function POST(request: NextRequest) {
  return roomsRoute(request);
}
