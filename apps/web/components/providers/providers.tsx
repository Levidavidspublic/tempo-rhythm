"use client";

import { ConvexAuthNextjsProvider } from "@convex-dev/auth/nextjs";
import { ConvexReactClient, useConvexAuth } from "convex/react";
import { usePathname } from "next/navigation";
import type React from "react";
import { useState } from "react";
import { FlowEntry } from "@/components/flow/Auth";
import { resolve } from "@/components/flow/routes";
import { DATA_BACKEND, type DataBackend } from "@/lib/backend-flag";
import { InsforgeSessionProvider } from "@/lib/insforge/session";
import { useClearTabStateOnSignOut } from "@/lib/tab-state";

// אתחול לקוח Convex עם כתובת השרת
const convex = new ConvexReactClient(process.env.NEXT_PUBLIC_CONVEX_URL!);

interface ProvidersProps {
  children: React.ReactNode;
}

/** TEMPO-IF-007 (#1868): the InsForge session is mounted only when the backend switch is `insforge`. */
export function mountsInsforgeSession(backend: DataBackend): boolean {
  return backend === "insforge";
}

/** Wraps `children` in the InsForge session provider for `insforge`; any other backend gets them unchanged. */
export function withInsforgeSession(backend: DataBackend, children: React.ReactNode) {
  return mountsInsforgeSession(backend) ? (
    <InsforgeSessionProvider>{children}</InsforgeSessionProvider>
  ) : (
    children
  );
}

// רכיב ספקים (Providers) העוטף את האפליקציה
// מספק את הקונטקסט של Convex Auth לכל הרכיבים בתוך האפליקציה
export function Providers({ children: app }: ProvidersProps) {
  const children = withInsforgeSession(DATA_BACKEND, app);
  const path = usePathname();
  const [practice, setPractice] = useState(false);
  const match = resolve(path);
  const legacy = (
    <ConvexAuthNextjsProvider client={convex}>
      <ClearTabStateOnSignOut />
      {children}
    </ConvexAuthNextjsProvider>
  );
  if (match && (DATA_BACKEND === "insforge" || practice || path === "/sign-in")) {
    return (
      <FlowEntry
        path={path}
        screen={match.screen}
        legacy={DATA_BACKEND === "insforge" ? undefined : legacy}
        onPractice={() => setPractice(true)}
        onLeave={() => setPractice(false)}
      />
    );
  }
  return legacy;
}

/** Signing out clears this tab's kept brain dump and task draft (lib/tab-state.ts). Renders nothing. */
function ClearTabStateOnSignOut() {
  useClearTabStateOnSignOut(useConvexAuth());
  return null;
}
