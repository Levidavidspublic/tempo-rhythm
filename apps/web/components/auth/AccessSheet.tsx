"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { EntryWave } from "./EntryWave";
import { HelpNow } from "./HelpNow";
import "./access.css";

export function AccessSheet({
  title,
  guidance,
  waiting,
  children,
}: {
  title: string;
  guidance: ReactNode;
  waiting?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="access">
      <Button variant="ghost" size="touch" asChild>
        <a href="/">
          <span className="access-mark" aria-hidden="true" />
          <span className="font-serif text-xl">Tempo Flow</span>
        </a>
      </Button>
      <HelpNow />
      <Card
        className="access-sheet wrap-anywhere"
        data-component="AuthCard"
        data-testid={waiting ? "approval-waiting" : undefined}
      >
        <div className="access-intro">
          <h1>{title}</h1>
          <div className="access-note">{guidance}</div>
          <EntryWave />
        </div>
        <div className="access-actions grid min-w-0 gap-4">{children}</div>
      </Card>
    </div>
  );
}

export function AccessLoading({ leaving = false }: { leaving?: boolean }) {
  return (
    <AccessSheet title="One moment…" guidance={leaving ? "Signing out…" : "Opening Tempo…"}>
      <output>{leaving ? "Closing your session…" : "Checking your sign-in…"}</output>
      <Skeleton className="h-4 w-4/5 animate-none" />
      <Skeleton className="h-4 w-3/5 animate-none" />
    </AccessSheet>
  );
}
