"use client";

import { useEffect, useEffectEvent, useState } from "react";
import { Card } from "@/components/ui/card";
import type { Screen } from "../routes";
import { Button } from "../ui";

const breakMs = 10 * 60 * 1000;

type Place = { screen: Screen; id?: string };
type LastWords = { accountId: string; words: string; place: Place };

export type ReturnCueProps = {
  accountId: string;
  last: LastWords | null;
  enabled: boolean;
  onContinue: (place: Place) => void;
  onEnabledChange: (enabled: boolean) => void;
};

export function ReturnCue({ accountId, last, enabled, ...actions }: ReturnCueProps) {
  if (!enabled || !accountId || last?.accountId !== accountId || !last.words.trim()) return null;
  // Reset the break synchronously, even if the caller reuses the shell across accounts.
  return <AccountCue key={accountId} last={last} {...actions} />;
}

// Only overflowing text needs its own keyboard stop.
function watchOverflow(node: HTMLParagraphElement | null) {
  if (!node) return;
  const observer = new ResizeObserver(() => {
    node.tabIndex = node.scrollHeight > node.clientHeight ? 0 : -1;
  });
  observer.observe(node);
  return () => observer.disconnect();
}

function AccountCue({
  last,
  onContinue,
  onEnabledChange,
}: Pick<ReturnCueProps, "onContinue" | "onEnabledChange"> & { last: LastWords }) {
  const [state, setState] = useState<"waiting" | LastWords | "off">("waiting");
  // Take the latest words and their destination together, once per break.
  const show = useEffectEvent(() => setState(last));

  useEffect(() => {
    if (state !== "waiting") return;
    // A tab can blur, hide and freeze on the same trip away. Count it once.
    let lastActive = Date.now();
    let away = document.hidden;
    function leave() {
      if (!away) lastActive = Date.now();
      away = true;
    }
    // Leave the original target under a second tap. If it starts within the
    // double-tap window, keep the layout still through release, even on a hold.
    let reveal: number | undefined;
    function pause() {
      window.clearTimeout(reveal);
    }
    function settle() {
      pause();
      reveal = window.setTimeout(show, 500);
    }
    function back(event?: Event) {
      if (document.hidden) return;
      // Wall time includes sleep. A backwards jump starts a fresh interval.
      const now = Date.now();
      if (now - lastActive >= breakMs) {
        // A press can focus the window before the browser picks its click target.
        // Wait for the completed click or another input before moving the page.
        if (event?.type === "focus") return;
        if (event instanceof MouseEvent && event.type === "click" && event.detail > 0) {
          settle();
          const press = { ...options, capture: true };
          window.addEventListener("pointerdown", pause, press);
          window.addEventListener("pointerup", settle, press);
          window.addEventListener("pointercancel", settle, press);
          window.addEventListener("blur", settle, options);
        } else show();
      }
      lastActive = now;
      away = false;
    }
    function visibility() {
      if (document.hidden) leave();
      else back();
    }
    function hover(event: PointerEvent) {
      if (event.pointerType === "mouse" && !event.buttons && document.hasFocus()) back();
    }
    const events = ["focus", "pageshow", "click", "keydown", "input", "wheel"];
    const controller = new AbortController();
    const options = { signal: controller.signal, passive: true };
    for (const event of events) window.addEventListener(event, back, options);
    window.addEventListener("pointermove", hover, options);
    window.addEventListener("blur", leave, options);
    window.addEventListener("pagehide", leave, options);
    document.addEventListener("visibilitychange", visibility, options);
    return () => {
      pause();
      controller.abort();
    };
  }, [state]);

  if (state === "off") return null;
  return (
    <div aria-live="polite" className={state === "waiting" ? "sr-only" : undefined}>
      {state !== "waiting" && (
        <Card className="gap-3 px-4 py-3.5">
          <p ref={watchOverflow} style={{ maxBlockSize: "min(6lh, 25dvh)", overflowY: "auto" }}>
            You wrote “<bdi className="whitespace-pre-wrap">{state.words}</bdi>”.
          </p>
          <div className="line">
            <Button
              onClick={() => {
                setState("waiting");
                onContinue(state.place);
              }}
            >
              Go on
            </Button>
            <Button className="quiet-button" onClick={() => setState("waiting")}>
              Leave it
            </Button>
            <Button
              className="link"
              onClick={() => {
                setState("off");
                onEnabledChange(false);
              }}
            >
              Turn off return cues
            </Button>
          </div>
        </Card>
      )}
    </div>
  );
}
