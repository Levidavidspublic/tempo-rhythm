"use client";

import { usePathname } from "next/navigation";
import { betaRoute } from "@/components/flow/routes";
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

import { Suspense } from "react";
import { EntryFrame } from "@/components/auth/EntryFrame";

// Load Flow only on the beta surface. Public pages retain the OTP and admission UI.
const FlowEntry = lazy(async () => ({
  default: (await import("@/components/flow/Auth")).LiveFlow,
}));

export function BetaEntry({ access, children }: { access: string; children: ReactNode }) {
  const path = usePathname();
  return createElement(
    BetaAccess.Provider,
    { value: access },
    betaRoute(path)
      ? createElement(
          Suspense,
          { fallback: createElement(EntryFrame, { path }) },
          createElement(FlowEntry, { path })
        )
      : children
  );
}
