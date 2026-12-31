import type { ReactNode } from "react";

/** Keeps the paint of the live site on this page. See app/live-paint.css. */
export default function PrivacyLayout({ children }: { children: ReactNode }) {
  return (
    <div className="contents" data-live-paint="">
      {children}
    </div>
  );
}
