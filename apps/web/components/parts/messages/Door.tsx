"use client";

import { Component, lazy, Suspense, useEffect, useRef, useState, type ErrorInfo, type ReactNode } from "react";
import { Button } from "../../flow/ui";
import type { CaptureBox } from "@/lib/parts/messages/contract";

const Messages =
  process.env.NEXT_PUBLIC_TEMPO_PART_MESSAGES === "1" ? lazy(() => import("./Messages")) : null;

export class Hold extends Component<{ children: ReactNode; fail: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(_error: Error, _info: ErrorInfo) {}
  render() {
    return this.state.failed ? this.props.fail : this.props.children;
  }
}

/** Capture-only gate. Messages code loads only after a person opens this door. */
export function MessagesDoor(box: CaptureBox) {
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (wasOpen.current && !open) opener.current?.focus();
    wasOpen.current = open;
  }, [open]);
  if (!Messages) return null;
  const fail = <p role="alert">Messages could not open. You can still write here.</p>;
  if (!open)
    return (
      <Button
        ref={opener}
        aria-expanded={false}
        aria-controls="capture-messages"
        disabled={box.locked}
        onClick={() => setOpen(true)}
      >
        Open messages
      </Button>
    );
  return (
    <div id="capture-messages">
      <Button aria-expanded={true} aria-controls="capture-messages" onClick={() => setOpen(false)}>
        Close messages
      </Button>
      <Hold fail={fail}>
        <Suspense fallback={<output>Opening messages…</output>}>
          <Messages {...box} />
        </Suspense>
      </Hold>
    </div>
  );
}
