import type { ReactNode } from "react";
import { liveViewport } from "@/lib/live-viewport";

export const viewport = liveViewport;

/** Keeps the paint of the live site on this page. See packages/ui/src/theme/live-paint.css. */
export default function PrivacyLayout({ children }: { children: ReactNode }) {
  return (
    <div className="contents" data-live-paint="">
      {children}
    </div>
  );
}
