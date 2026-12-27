"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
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
    <div className="access flex min-h-dvh flex-col items-start gap-4 p-3 text-foreground">
      <Button variant="ghost" size="touch" asChild>
        <a href="/">
          <span className="access-mark" aria-hidden="true" />
          <span className="font-serif text-xl">Tempo Flow</span>
        </a>
      </Button>
      <Card
        className="access-sheet wrap-anywhere shadow-float"
        data-component="AuthCard"
        data-testid={waiting ? "approval-waiting" : undefined}
      >
        <h1 className="font-serif text-3xl font-medium md:text-4xl">{title}</h1>
        <div className="access-note">
          <span className="access-mascot" aria-hidden="true" />
          <div className="font-serif text-xl leading-snug md:text-2xl">{guidance}</div>
        </div>
        <div className="grid min-w-0 gap-4">{children}</div>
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
