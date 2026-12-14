/**
 * The "$1 trial" checkout link on the coming-soon page (Whop hosted checkout).
 *
 * Off by default. The link shows only when TEMPO_CHECKOUT_ENABLED is exactly "true" AND a Whop
 * plan id is set. With either missing, the page shows the waitlist only.
 */
type Env = Record<string, string | undefined>;

const PLAN_ID_SHAPE = /^plan_[A-Za-z0-9]+$/;

/** The Whop checkout link for the trial plan, or null when the flag is off or the plan id is missing or malformed. */
export function trialCheckoutUrl(env: Env = process.env): string | null {
  if (env.TEMPO_CHECKOUT_ENABLED?.trim() !== "true") {
    return null;
  }
  const planId = env.WHOP_PLAN_ID?.trim();
  if (!planId || !PLAN_ID_SHAPE.test(planId)) {
    return null;
  }
  return `https://whop.com/checkout/${planId}`;
}

const POLAR_PRODUCT_SHAPE = /^[A-Za-z0-9_-]{1,128}$/;

/**
 * Whether this request may open a Polar checkout.
 * Off unless TEMPO_CHECKOUT_ENABLED is exactly "true" and `products` is one configured product id.
 */
export function polarCheckoutAllowed(env: Env, products: string | null): boolean {
  if (env.TEMPO_CHECKOUT_ENABLED?.trim() !== "true") {
    return false;
  }
  const requested = products?.trim() ?? "";
  if (!POLAR_PRODUCT_SHAPE.test(requested)) {
    return false;
  }
  const allowed = [
    env.NEXT_PUBLIC_POLAR_MONTHLY_PRODUCT_ID,
    env.NEXT_PUBLIC_POLAR_YEARLY_PRODUCT_ID,
  ].flatMap((id) => {
    const trimmed = id?.trim() ?? "";
    return POLAR_PRODUCT_SHAPE.test(trimmed) ? [trimmed] : [];
  });
  return allowed.includes(requested);
}
