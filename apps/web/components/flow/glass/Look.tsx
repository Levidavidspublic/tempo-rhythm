"use client";
import { watchReplies } from "./Bubble";
import { useContext, useEffect, useState, useSyncExternalStore } from "react";
import { Lens } from "./Lens";
import { Sea } from "./Sea";
import { movement } from "./movement";
import { InitialGlass, keepsLivePaint } from "../../../lib/front-look";

const stillKey = "tempo.still-background";
let sessionStill: boolean | undefined;
function read() {
  if (sessionStill !== undefined) return sessionStill;
  try {
    return localStorage.getItem(stillKey) === "true";
  } catch {
    return false;
  }
}
const listeners = new Set<() => void>();
function subscribe(update: () => void) {
  listeners.add(update);
  return () => { listeners.delete(update); };
}
function notify() {
  for (const listener of listeners) listener();
}
function useStill() {
  return useSyncExternalStore(subscribe, read, () => false);
}
export function BackgroundSetting() {
  const still = useStill();
  return (
    <label className="still-background">
      <input
        type="checkbox"
        checked={still}
        onChange={(event) => {
          const value = event.currentTarget.checked;
          sessionStill = value;
          try {
            localStorage.setItem(stillKey, String(value));
          } catch {
            /* Session only. */
          }
          notify();
        }}
      />{" "}
      Still background
    </label>
  );
}

/** `path`: where the person is now, from the router. */
export function Look({ path }: { path?: string | null }) {
  const initialGlass = useContext(InitialGlass);
  const [glass, setGlass] = useState(initialGlass ?? !keepsLivePaint(path ?? ""));
  useEffect(() => (glass ? watchReplies() : undefined), [glass]);
  const still = useStill();
  useEffect(() => {
    const root = document.documentElement;
    const solid = matchMedia("(prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)");
    const display = () => root.toggleAttribute("data-solid", solid.matches);
    display();
    solid.addEventListener("change", display);
    const update = () => {
      const query = new URLSearchParams(location.search).get("look");
      let choice = query;
      // The address only shows a look. It must not decide for the next visit on a shared browser.
      if (query !== "paper" && query !== "glass" && keepsLivePaint(path ?? location.pathname)) choice = "paper";
      else if (query !== "paper" && query !== "glass") {
        try {
          choice = localStorage.getItem("tempo.look");
        } catch {
          /* The URL also works without storage. */
        }
      }
      root.dataset.look = choice === "paper" ? "paper" : "glass";
      setGlass(choice !== "paper");
    };
    update();
    for (const [key, value] of Object.entries(movement))
      root.style.setProperty(
        "--water-" + key,
        typeof value === "number" ? value + "ms" : value,
      );
    window.addEventListener("popstate", update);
    return () => {
      solid.removeEventListener("change", display);
      window.removeEventListener("popstate", update);
    };
  }, [path]);
  return glass ? (
    <>
      <Sea still={still} />
      <Lens />
    </>
  ) : null;
}
