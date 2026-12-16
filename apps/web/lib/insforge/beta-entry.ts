"use client";

import { useSelectedLayoutSegments } from "next/navigation";
import { createContext, createElement, lazy, type ReactNode, useContext } from "react";

// A server-side import alone still puts this eager Convex client in the layout's browser
// entrypoint. Keep the import inside the client boundary and evaluate it only for the app.
const LazyProviders = lazy(async () => ({
  default: (await import("@/components/providers/providers")).Providers,
}));

// The server component boundary already wraps the exported component in React.lazy.
export function AppProviders({ children }: { children: ReactNode }) {
  return createElement(LazyProviders, { children });
}

const BetaAccess = createContext<string | null>(null);

/** Display state for sign-in only. The proxy authorizes every protected request independently. */
export function useBetaAccess() {
  return useContext(BetaAccess);
}

/**
 * The normal (tempo) layout calls Convex hooks even on migrated pages. Render the InsForge
 * screen directly and keep the public routes outside the authenticated session provider.
 */
export function BetaEntry({
  access,
  today,
  children,
}: {
  access: string;
  today: ReactNode;
  children: ReactNode;
}) {
  const segments = useSelectedLayoutSegments();
  const isToday = segments[0] === "(tempo)" && segments[1] === "today";
  return createElement(BetaAccess.Provider, { value: access }, isToday ? today : children);
}
