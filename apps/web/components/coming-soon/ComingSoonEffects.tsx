"use client";

import { useEffect } from "react";

/**
 * The behaviour of the design export's inline script, kept the same:
 * - cards with .tf-play start their scene once, when they scroll into view;
 * - the pointer moves the layered art a few pixels (fine pointers only);
 * - the three demo tabs switch on click. They never move by themselves.
 * Motion is skipped under prefers-reduced-motion. Renders nothing.
 */
export function ComingSoonEffects() {
  useEffect(() => {
    const root = document.querySelector<HTMLElement>(".tf-root");
    if (!root) {
      return;
    }
    // During startup the router can replace the URL after a native jump.
    // The browser keeps :target. Restore only this page's known destination,
    // preserving the click's history entry so Back still takes one step.
    if (!window.location.hash && root.querySelector("#top:target")) {
      window.history.replaceState(null, "", "#top");
    }
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const cleanups: Array<() => void> = [];

    const scenes = root.querySelectorAll(".tf-play");
    if ("IntersectionObserver" in window) {
      const observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (entry.isIntersecting) {
              entry.target.classList.add("tf-on");
              observer.unobserve(entry.target);
            }
          }
        },
        { threshold: 0.35 }
      );
      for (const scene of scenes) {
        observer.observe(scene);
      }
      cleanups.push(() => observer.disconnect());
    } else {
      for (const scene of scenes) {
        scene.classList.add("tf-on");
      }
    }

    if (!reduce && window.matchMedia("(pointer: fine)").matches) {
      let frame = 0;
      let x = 0;
      let y = 0;
      /** Stores the pointer position (-1 to 1) and writes it to the page once per animation frame. */
      const onMove = (event: PointerEvent) => {
        x = (event.clientX / window.innerWidth) * 2 - 1;
        y = (event.clientY / window.innerHeight) * 2 - 1;
        if (frame) {
          return;
        }
        frame = requestAnimationFrame(() => {
          frame = 0;
          root.style.setProperty("--mx", x.toFixed(3));
          root.style.setProperty("--my", y.toFixed(3));
        });
      };
      root.addEventListener("pointermove", onMove);
      cleanups.push(() => {
        root.removeEventListener("pointermove", onMove);
        cancelAnimationFrame(frame);
      });
    }

    const panels = root.querySelectorAll<HTMLElement>("[data-step]");
    const tabs = root.querySelectorAll<HTMLButtonElement>("[data-go]");
    /** Shows one demo step and marks its tab as selected. */
    const go = (next: number) => {
      for (const panel of panels) {
        panel.hidden = Number(panel.dataset.step) !== next;
      }
      for (const tab of tabs) {
        tab.setAttribute("aria-selected", Number(tab.dataset.go) === next ? "true" : "false");
      }
    };
    for (const tab of tabs) {
      const onClick = () => go(Number(tab.dataset.go));
      tab.addEventListener("click", onClick);
      tab.disabled = false;
      cleanups.push(() => tab.removeEventListener("click", onClick));
    }

    return () => {
      for (const cleanup of cleanups) {
        cleanup();
      }
    };
  }, []);

  return null;
}
