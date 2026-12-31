import { describe, expect, mock, test } from "bun:test";
import { NextRequest } from "next/server";
import { betaProxy } from "../proxy";
import { aboutAmitWords } from "./about-amit-words";
import { pricingWords } from "./pricing-words";

const origin = "https://tempoflow.dev";

function request(path: string, method = "GET", headers?: Record<string, string>) {
  return new NextRequest(origin + path, { method, headers });
}

describe("public visitor pages", () => {
  test("the three exact addresses answer signed out on GET and HEAD and read no session", async () => {
    const read = mock(async () => null);
    for (const path of ["/about", "/about/amit", "/pricing"]) {
      for (const method of ["GET", "HEAD"]) {
        const response = await betaProxy(request(path, method), read);
        expect(response.headers.get("x-middleware-next")).toBe("1");
        expect(response.status).toBe(200);
      }
    }
    expect(read).not.toHaveBeenCalled();
  });

  test("closed addresses and methods stay closed", async () => {
    const read = mock(async () => null);
    const closed = [
      "/checkout",
      "/success",
      "/billing",
      "/premium",
      "/upgrade",
      "/plans",
      "/subscription",
      "/settings/billing",
      "/api/checkout",
      "/pricing/",
      "/pricing/x",
      "/PRICING",
      "//pricing",
      "/pricing%2F",
      "/pricing;x",
      "/about/amit/x",
      "/about/other",
      "/about/",
    ];
    for (const path of closed) {
      for (const method of ["GET", "HEAD", "POST"]) {
        const response = await betaProxy(request(path, method), read);
        expect(response.headers.get("x-middleware-next")).not.toBe("1");
        expect(response.ok).toBe(false);
      }
    }
    expect((await betaProxy(request("/pricing", "POST"), read)).status).toBe(404);
    expect((await betaProxy(request("/pricing", "GET", { "next-action": "x" }), read)).status).toBe(404);
    expect((await betaProxy(request("/pricing", "GET", { "x-nextjs-data": "1" }), read)).status).toBe(404);
    const query = await betaProxy(request("/pricing?next=/checkout"), read);
    expect(query.headers.get("x-middleware-next")).toBe("1");
  });

  test("the two word files keep the existing page words", () => {
    expect(aboutAmitWords.title).toBe("Hi, I’m Amit Levin.");
    expect(aboutAmitWords.contactMe).toBe("Contact me");
    expect(pricingWords.heroClear).toBe("Clear prices.");
    expect(pricingWords.priceFree).toBe("$0");
    expect(pricingWords.priceUnavailable).toBe("Unavailable");
    expect(pricingWords.noCheckout).toBe("No checkout");
  });
});
