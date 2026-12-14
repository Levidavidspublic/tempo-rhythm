import { Checkout } from "@polar-sh/nextjs";
import type { NextRequest } from "next/server";
import { polarCheckoutAllowed } from "@/lib/checkout";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest): Promise<Response> {
  const products = request.nextUrl.searchParams.get("products");
  if (!polarCheckoutAllowed(process.env, products)) {
    return new Response(null, { status: 404 });
  }
  const accessToken = process.env.POLAR_ACCESS_TOKEN;
  const successUrl = process.env.POLAR_SUCCESS_URL;
  if (!accessToken || !successUrl) {
    return new Response(null, { status: 404 });
  }
  return Checkout({
    accessToken,
    successUrl,
    server: "sandbox",
    theme: "dark",
  })(request);
}
