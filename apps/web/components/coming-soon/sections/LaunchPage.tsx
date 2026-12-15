"use client";

import { type ReactNode, useLayoutEffect, useRef } from "react";
import { hebrew, keynote } from "./launch-hebrew";

/**
 * Follow the Zen export's ?lang=he text map. The sections are static server
 * markup, including the hidden form feedback and demo panels. Keep their
 * elements, event handlers and per-word animation ranges intact.
 */
function showHebrew(root: HTMLElement) {
  document.documentElement.lang = "he";
  document.documentElement.dir = "rtl";
  document.title = "Tempo Flow — בקרוב";

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.nodeValue ?? "";
    const key = text.trim();
    if (Object.hasOwn(hebrew, key)) node.nodeValue = text.replace(key, hebrew[key]);
  }
  root.querySelectorAll(".tf-word").forEach((span, index) => {
    span.textContent = keynote[index] ?? "";
  });
  for (const element of root.querySelectorAll("[aria-label]")) {
    const key = element.getAttribute("aria-label");
    if (key && Object.hasOwn(hebrew, key)) element.setAttribute("aria-label", hebrew[key]);
  }
  for (const link of root.querySelectorAll<HTMLAnchorElement>('a[lang="he"]')) {
    link.lang = "en";
    link.href = "/?lang=en";
    link.textContent = "English";
  }
  for (const element of root.querySelectorAll<HTMLElement>("[style]")) {
    const { style } = element;
    if (style.fontFamily && !element.closest('[dir="ltr"]')) {
      style.fontFamily = style.fontFamily.includes("Newsreader")
        ? "'Frank Ruhl Libre',serif"
        : "Assistant,sans-serif";
    }
    if (style.letterSpacing) style.letterSpacing = "normal";
  }
}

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
    if (new URLSearchParams(window.location.search).get("lang") === "he") {
      showHebrew(root);
    }
  }, []);

  return (
    <div ref={page} className="tf-page tf-launch" data-tempo-flow="">
      {children}
    </div>
  );
}
