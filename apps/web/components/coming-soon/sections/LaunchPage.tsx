"use client";

import { type ReactNode, useLayoutEffect, useRef } from "react";
export function LaunchPage({ children }: { children: ReactNode }) {
  const page = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const root = page.current;
    if (!root) return;
    // The closing link lands directly on the same labelled form, including on phones.
    const join = root.querySelector<HTMLAnchorElement>('#signin a[href="#top"]');
    const email = root.querySelector<HTMLInputElement>("#tf-email-hero");
    if (join && email) {
      email.dir = "ltr";
      join.hash = email.id;
    }
  }, []);

  return (
    <div ref={page} className="tf-page tf-launch" data-tempo-flow="">
      {children}
    </div>
  );
}
