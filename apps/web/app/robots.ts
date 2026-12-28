import type { MetadataRoute } from "next";
import { BETA_SITE_PAGES } from "@/lib/rootEntry";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: BETA_SITE_PAGES.map(path => path + "$"), disallow: "/" },
    sitemap: "https://tempoflow.dev/sitemap.xml",
  };
}
