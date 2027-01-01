import type { Viewport } from "next";

/** The browser bar on the public pages, in the paint of the live site (packages/ui/src/theme/live-paint.css). */
export const liveViewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F3EEE4" },
    { media: "(prefers-color-scheme: dark)", color: "#161412" },
  ],
};
