import type { MetadataRoute } from "next";
import { launchUrl } from "@/lib/seo";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: "*", allow: "/" },
      {
        userAgent: [
          "GPTBot",
          "OAI-SearchBot",
          "ChatGPT-User",
          "PerplexityBot",
          "Google-Extended",
          "ClaudeBot",
          "Claude-SearchBot",
        ],
        allow: "/",
      },
    ],
    sitemap: `${launchUrl}sitemap.xml`,
  };
}
