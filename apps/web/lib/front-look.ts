"use client";

import { createElement, type ReactNode, useState } from "react";

/** These pages stay as they are on the live site. The new look begins behind the sign-in. The start page itself has no
 *  entry: on the live site it has a frame of its own. Empty this list to give them the new look as well. */
export const frontPages = "^/(?:coming-soon|contact|privacy|terms|changelog|pricing|sign-in|sign-up)(?:/|$)";
export const keepsLivePaint = (path: string) => new RegExp(frontPages).test(path);

/** Next supplies the pathname during server rendering. Keep this initial attribute
 * stable through hydration and navigation, when PageLook owns the current choice. */
export function LookDocument({ backend, className, children }: {
  backend: string;
  className: string;
  children: ReactNode;
}) {
  // Keep the standalone Look fixture independent of the Next runtime.
  const { usePathname } = require("next/navigation") as typeof import("next/navigation");
  const path = usePathname();
  const [look] = useState(() => keepsLivePaint(path) ? "paper" : "glass");
  return createElement("html", {
    lang: "en",
    dir: "ltr",
    "data-backend": backend,
    "data-look": look,
    className,
    suppressHydrationWarning: true,
  }, children);
}
