"use client";

import { createContext, createElement, type ReactNode, useState } from "react";

/** These pages stay as they are on the live site. The new look begins behind the sign-in. The start page itself has no
 *  entry: on the live site it has a frame of its own. Empty this list to give them the new look as well. */
export const frontPages = "^/(?:coming-soon|contact|privacy|terms|changelog|pricing|sign-in|sign-up)(?:/|$)";
export const keepsLivePaint = (path: string) => new RegExp(frontPages).test(path);

// The background and the document must start in the same look, even if a
// rewrite gives the server and browser different pathnames.
export const InitialGlass = createContext<boolean | null>(null);

/** Next supplies the pathname during server rendering. Keep this initial attribute
 * stable through hydration and navigation, when PageLook owns the current choice. */
export function LookDocument({ backend, inviteBeta, className, children }: {
  backend: string;
  inviteBeta: boolean;
  className: string;
  children: ReactNode;
}) {
  // Keep the standalone Look fixture independent of the Next runtime.
  const { usePathname } = require("next/navigation") as typeof import("next/navigation");
  const path = usePathname();
  // Only the beta rewrites "/" to this page inside the providers.
  const [glass] = useState(() => (inviteBeta && path === "/coming-soon") || !keepsLivePaint(path));
  return createElement("html", {
    lang: "en",
    dir: "ltr",
    "data-backend": backend,
    "data-look": glass ? "glass" : "paper",
    // Only an exact 1 is on.
    ...(process.env.NEXT_PUBLIC_TEMPO_PART_NEWLOOK === "1" && { "data-newlook": "" }),
    className,
    suppressHydrationWarning: true,
  }, createElement(InitialGlass.Provider, { value: glass }, children));
}
