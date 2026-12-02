import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { fileURLToPath } from "node:url";
import { updateUserType } from "../users";
import {
  assertClientMaySetUserType,
  isMockPaymentsEnabled,
} from "./subscriptionGuards";

describe("web mock payment control", () => {
  const configPath = fileURLToPath(new URL("../../apps/web/config/appConfig.ts", import.meta.url));

  test.each([
    ["development", true],
    ["production", false],
    ["test", false],
  ] as const)("is development-only with NODE_ENV=%s", (environment, enabled) => {
    const result = Bun.spawnSync(
      [
        process.execPath,
        "--no-env-file",
        "-e",
        `import { MOCK_PAYMENTS } from ${JSON.stringify(configPath)}; console.log(MOCK_PAYMENTS);`,
      ],
      { env: { NODE_ENV: environment } },
    );
    expect(result.exitCode).toBe(0);
    expect(result.stdout.toString().trim()).toBe(String(enabled));
  });
});

describe("subscriptionGuards", () => {
  const originalMockPayments = process.env.MOCK_PAYMENTS;
  const originalConvexSiteUrl = process.env.CONVEX_SITE_URL;

  beforeEach(() => {
    process.env.CONVEX_SITE_URL = "http://127.0.0.1:3211";
  });

  afterEach(() => {
    if (originalMockPayments === undefined) {
      delete process.env.MOCK_PAYMENTS;
    } else {
      process.env.MOCK_PAYMENTS = originalMockPayments;
    }
    if (originalConvexSiteUrl === undefined) {
      delete process.env.CONVEX_SITE_URL;
    } else {
      process.env.CONVEX_SITE_URL = originalConvexSiteUrl;
    }
  });

  test("isMockPaymentsEnabled is true only when env is exactly 'true'", () => {
    process.env.MOCK_PAYMENTS = "true";
    expect(isMockPaymentsEnabled()).toBe(true);

    process.env.MOCK_PAYMENTS = "false";
    expect(isMockPaymentsEnabled()).toBe(false);

    delete process.env.MOCK_PAYMENTS;
    expect(isMockPaymentsEnabled()).toBe(false);
  });

  test("assertClientMaySetUserType allows free downgrades without mock payments", () => {
    delete process.env.MOCK_PAYMENTS;
    expect(() => assertClientMaySetUserType("free")).not.toThrow();
  });

  test("assertClientMaySetUserType blocks paid upgrades unless mock payments enabled", () => {
    delete process.env.MOCK_PAYMENTS;
    expect(() => assertClientMaySetUserType("paid")).toThrow(/RevenueCat/i);

    process.env.MOCK_PAYMENTS = "true";
    expect(() => assertClientMaySetUserType("paid")).not.toThrow();
  });

  test.each([
    ["a cloud deployment", "https://production-example.convex.site"],
    ["an unknown deployment", undefined],
    ["a malformed deployment URL", "invalid"],
  ] as const)("updateUserType rejects a mock paid upgrade for %s", async (_label, siteUrl) => {
    if (siteUrl === undefined) {
      delete process.env.CONVEX_SITE_URL;
    } else {
      process.env.CONVEX_SITE_URL = siteUrl;
    }
    process.env.MOCK_PAYMENTS = "true";

    // The guard must reject before the handler tries to resolve or update an account.
    const ctx = {
      auth: {
        getUserIdentity: () => {
          throw new Error("The mutation reached account lookup");
        },
      },
    };
    const mutation = updateUserType as unknown as {
      _handler: (context: typeof ctx, args: { userType: "paid" }) => Promise<unknown>;
    };
    await expect(mutation._handler(ctx, { userType: "paid" })).rejects.toThrow(/RevenueCat/i);
  });
});
