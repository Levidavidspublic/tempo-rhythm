import { afterEach, describe, expect, test } from "bun:test";
import { NextRequest } from "next/server";
import { GET } from "../app/checkout/route";
import { polarCheckoutAllowed, trialCheckoutUrl } from "./checkout";

const CHECKOUT_ENV = [
  "TEMPO_CHECKOUT_ENABLED",
  "NEXT_PUBLIC_POLAR_MONTHLY_PRODUCT_ID",
  "NEXT_PUBLIC_POLAR_YEARLY_PRODUCT_ID",
  "POLAR_ACCESS_TOKEN",
  "POLAR_SUCCESS_URL",
] as const;

const savedCheckoutEnv = Object.fromEntries(CHECKOUT_ENV.map((key) => [key, process.env[key]]));

afterEach(() => {
  for (const key of CHECKOUT_ENV) {
    const value = savedCheckoutEnv[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe("trial checkout link", () => {
  test("off by default", () => {
    expect(trialCheckoutUrl({})).toBeNull();
    expect(trialCheckoutUrl({ WHOP_PLAN_ID: "plan_abc123" })).toBeNull();
    expect(
      trialCheckoutUrl({ TEMPO_CHECKOUT_ENABLED: "1", WHOP_PLAN_ID: "plan_abc123" })
    ).toBeNull();
    expect(trialCheckoutUrl({ TEMPO_CHECKOUT_ENABLED: "true" })).toBeNull();
  });

  test("on only with the flag and a plan id of the right shape", () => {
    expect(trialCheckoutUrl({ TEMPO_CHECKOUT_ENABLED: "true", WHOP_PLAN_ID: "plan_abc123" })).toBe(
      "https://whop.com/checkout/plan_abc123"
    );
    expect(
      trialCheckoutUrl({ TEMPO_CHECKOUT_ENABLED: "true", WHOP_PLAN_ID: "prod_abc123" })
    ).toBeNull();
    expect(
      trialCheckoutUrl({ TEMPO_CHECKOUT_ENABLED: "true", WHOP_PLAN_ID: "plan_abc/../x" })
    ).toBeNull();
  });
});

describe("polar checkout gate", () => {
  const open = {
    TEMPO_CHECKOUT_ENABLED: "true",
    NEXT_PUBLIC_POLAR_MONTHLY_PRODUCT_ID: "monthly_1",
    NEXT_PUBLIC_POLAR_YEARLY_PRODUCT_ID: "yearly_1",
  };

  test("stays closed unless the flag is exactly true", () => {
    expect(polarCheckoutAllowed({}, "monthly_1")).toBe(false);
    expect(polarCheckoutAllowed({ ...open, TEMPO_CHECKOUT_ENABLED: "1" }, "monthly_1")).toBe(false);
  });

  test("accepts only one configured product id", () => {
    expect(polarCheckoutAllowed(open, "monthly_1")).toBe(true);
    expect(polarCheckoutAllowed(open, "yearly_1")).toBe(true);
    expect(polarCheckoutAllowed(open, "other_product")).toBe(false);
    expect(polarCheckoutAllowed(open, "monthly_1,yearly_1")).toBe(false);
    expect(polarCheckoutAllowed(open, "")).toBe(false);
    expect(polarCheckoutAllowed(open, null)).toBe(false);
  });
});

describe("GET /checkout", () => {
  test("returns 404 when the flag is off", async () => {
    delete process.env.TEMPO_CHECKOUT_ENABLED;
    const response = await GET(new NextRequest("http://localhost/checkout?products=monthly_1"));
    expect(response.status).toBe(404);
  });

  test("returns 404 for an unknown product even when the flag is on", async () => {
    process.env.TEMPO_CHECKOUT_ENABLED = "true";
    process.env.NEXT_PUBLIC_POLAR_MONTHLY_PRODUCT_ID = "monthly_1";
    process.env.POLAR_ACCESS_TOKEN = "test-token";
    process.env.POLAR_SUCCESS_URL = "http://localhost/success";
    const response = await GET(new NextRequest("http://localhost/checkout?products=other_product"));
    expect(response.status).toBe(404);
  });

  test("returns 404 when the product is allowed but the server token is missing", async () => {
    process.env.TEMPO_CHECKOUT_ENABLED = "true";
    process.env.NEXT_PUBLIC_POLAR_MONTHLY_PRODUCT_ID = "monthly_1";
    delete process.env.POLAR_ACCESS_TOKEN;
    const response = await GET(new NextRequest("http://localhost/checkout?products=monthly_1"));
    expect(response.status).toBe(404);
  });
});
