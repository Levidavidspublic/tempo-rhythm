import type { Metadata } from "next";
import { ComingSoon } from "@/components/coming-soon/ComingSoon";
import { trialCheckoutUrl } from "@/lib/checkout";
import { frontWords } from "@/lib/front-words";
import { publicPageMetadata } from "@/lib/public-metadata";

/**
 * Coming-soon page.
 * @source design export: public-coming-soon.html (phone: mobile/public-coming-soon.html)
 * @auth public. On the coming-soon surface (live) this is what "/" shows; see lib/surface.ts.
 */
export const metadata: Metadata = publicPageMetadata({
  title: "Tempo Flow - Coming soon",
  description: frontWords.description,
  path: "/",
});

// Reads the checkout flag when the page is requested, not when it is built.
export const dynamic = "force-dynamic";

/** Renders the page; the trial link is passed only when the checkout flag is on. */
export default function Page() {
  return <ComingSoon trialHref={trialCheckoutUrl()} />;
}
