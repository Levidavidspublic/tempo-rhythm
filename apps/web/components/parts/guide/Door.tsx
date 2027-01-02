"use client";
import { Component, type ComponentType, type ReactNode, useEffect, useState, useSyncExternalStore } from "react";
import { size, watch } from "@/lib/parts/guide/shown";
import type { GuideProps } from "./Guide";

// Whatever goes wrong with the figure stays here. The page beside it never notices.
class Quiet extends Component<{ children: ReactNode }, { broken: boolean }> {
  state = { broken: false };
  static getDerivedStateFromError() {
    return { broken: true };
  }
  render() {
    return this.state.broken ? null : this.props.children;
  }
}

/** Loads nothing while he is away, and waits for the page itself when he is here. */
export default function Door(props: GuideProps) {
  const shown = useSyncExternalStore(watch, size, () => "gone" as const);
  const [Guide, set] = useState<ComponentType<GuideProps>>();
  const wanted = shown !== "gone";
  useEffect(() => {
    if (!wanted || Guide) return;
    let current = true;
    const load = () => void import("./Guide").then((part) => { if (current) set(() => part.default); }, () => {});
    const later = () => { timer = window.setTimeout(load, 600); };
    let timer = 0;
    if (document.readyState === "complete") later();
    else window.addEventListener("load", later, { once: true });
    return () => {
      current = false;
      window.clearTimeout(timer);
      window.removeEventListener("load", later);
    };
  }, [wanted, Guide]);
  return wanted && Guide ? <Quiet><Guide {...props} /></Quiet> : null;
}
