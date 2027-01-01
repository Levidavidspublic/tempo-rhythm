import type { MetadataRoute } from "next";
import { BETA_SITE_PAGES, BETA_SWITCHED_PATHS } from "@/lib/rootEntry";
import { betaPagesOpen } from "@/lib/surface";

// Reads the server setting when it is asked, not when it is built.
export const dynamic = "force-dynamic";

export default function robots(): MetadataRoute.Robots {
  if (process.env.TEMPO_BUILD_TEST_SITE === "1") return { rules: { userAgent: "*", disallow: "/" } };
  const open = betaPagesOpen();
  const pages = BETA_SITE_PAGES.filter(path => open || !BETA_SWITCHED_PATHS.includes(path));
  return {
    rules: { userAgent: "*", allow: pages.map(path => path + "$"), disallow: "/" },
    ...(open && { sitemap: "https://tempoflow.dev/sitemap.xml" }),
  };
}
