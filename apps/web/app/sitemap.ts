import type { MetadataRoute } from "next";
import { BETA_SITE_PAGES } from "@/lib/rootEntry";

export default function sitemap(): MetadataRoute.Sitemap {
  return BETA_SITE_PAGES.map(path => ({ url: `https://tempoflow.dev${path}` }));
}
