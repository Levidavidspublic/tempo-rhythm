/** Convex HTTP actions live on `.convex.site`; the client URL is `.convex.cloud`. */
export function resolveMcpTarget(env: Record<string, string | undefined>): string | null {
  const site = env.CONVEX_SITE_URL?.trim();
  if (site) return `${site.replace(/\/+$/, "")}/mcp`;
  const cloud = env.NEXT_PUBLIC_CONVEX_URL?.trim();
  if (!cloud || !cloud.includes(".convex.cloud")) return null;
  return `${cloud.replace(/\/+$/, "").replace(".convex.cloud", ".convex.site")}/mcp`;
}
