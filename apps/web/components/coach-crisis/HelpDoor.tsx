"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Help } from "./Help";

export function HelpDoor({ failure = false }: { failure?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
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
          <span>Help is</span><span>available</span>
        </Button>
      </DialogTrigger>
      <DialogContent showCloseButton={false} aria-describedby={undefined}>
        <DialogTitle className="sr-only">Help is available</DialogTitle>
        <Help close={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}
