"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Help } from "./Help";

export function HelpDoor({ failure = false, reveal = false }: { failure?: boolean; reveal?: boolean }) {
  const [open, setOpen] = useState(false);
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!reveal) return;
    const frame = requestAnimationFrame(() => row.current?.scrollIntoView({ block: "nearest" }));
    return () => cancelAnimationFrame(frame);
  }, [reveal]);
  const door = (
    <Dialog open={open} onOpenChange={setOpen}>
      {failure && <output><small>If you need help now, help is available.</small></output>}
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="touch"
          aria-label="Help is available"
          style={{ minHeight: 44, display: "inline-flex", flexWrap: "wrap", flexShrink: 1,
            gap: "0 0.25em", padding: "2px 4px", fontSize: "0.875rem", fontWeight: 400 }}
        >
          <span>Help</span><span className="help-suffix">is available</span>
        </Button>
      </DialogTrigger>
      <DialogContent showCloseButton={false} aria-describedby={undefined}>
        <DialogTitle className="sr-only">Help is available</DialogTitle>
        <Help close={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
  return reveal ? <div ref={row}>{door}</div> : door;
}
