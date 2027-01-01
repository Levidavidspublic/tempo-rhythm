"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { TpIconSprite } from "@/components/tempo/TpIcon";
import { Skeleton } from "@/components/ui/skeleton";
import { EntryWave } from "./EntryWave";
import { HelpNow } from "./HelpNow";
import "./access.css";

/** The sign-in card as the live site shows it: its words, its paint and its size. */
export function SignInCard({
  title,
  guidance,
  apart = false,
  children,
}: {
  title: string;
  guidance: ReactNode;
  /** The card's own gap also between the title and the line under it. */
  apart?: boolean;
  children: ReactNode;
}) {
  return (
    // One column that never grows with a long button, so that large text cannot push the help line off the screen.
    <div className="tp-auth-stack grid-cols-1">
      <HelpNow />
      <div className="tp-auth-card" data-component="AuthCard" data-live-paint="">
        {/* Outside the app shell, so the card brings the icon sprite itself. */}
        <TpIconSprite />
        <a className="tp-auth-card__brand" href="/">
          Tempo
        </a>
        <div className={apart ? "contents" : undefined}>
          <h1 className="tp-auth-card__title">{title}</h1>
          <p className="tp-auth-card__lede">{guidance}</p>
        </div>
        {children}
      </div>
    </div>
  );
}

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
