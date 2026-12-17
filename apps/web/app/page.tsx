import type { Metadata } from "next";
import { LandingPage } from "@/components/marketing-pages/LandingPage";
import { getLandingCopy } from "@/lib/landing-copy";

/**
 * Public marketing page.
 * @source docs/design/claude-export/design-system/landing.html
 * @auth public for signed-out visitors. Signed-in "/" is redirected to /today.
 */
export const metadata: Metadata = getLandingCopy("en").meta;

export default function Page() {
  return <LandingPage />;
}
