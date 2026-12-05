const LOCAL_DEPLOYMENT_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"]);

/** Mock upgrades require an explicit opt-in on a local Convex deployment. */
export function isMockPaymentsEnabled(): boolean {
  const siteUrl = process.env.CONVEX_SITE_URL;
  if (process.env.MOCK_PAYMENTS !== "true" || !siteUrl) {
    return false;
  }

  // Convex supplies this runtime URL for the deployment executing the mutation.
  try {
    const site = new URL(siteUrl);
    return site.protocol === "http:" && LOCAL_DEPLOYMENT_HOSTS.has(site.hostname);
  } catch {
    return false;
  }
}

export function assertClientMaySetUserType(userType: "free" | "paid"): void {
  if (userType === "paid" && !isMockPaymentsEnabled()) {
    throw new Error("Paid upgrades must go through RevenueCat checkout.");
  }
}
