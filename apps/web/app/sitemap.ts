import type { MetadataRoute } from "next";
import { launchLanguages, launchUrl } from "@/lib/seo";

export default function sitemap(): MetadataRoute.Sitemap {
  return [{ url: launchUrl, alternates: { languages: launchLanguages } }];
}
