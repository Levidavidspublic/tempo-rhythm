"use client";

import styles from "@/components/auth/entry-display.module.css";

import { type ReactNode, useEffect, useState } from "react";
import { SignUpForm } from "@/components/auth/SignUpForm";
import { useBetaAccess } from "@/lib/insforge/beta-entry";

/** The private beta has no Convex client, and page.tsx needs one. So the beta's own page is chosen here. */
export default function SignUpLayout({ children }: { children: ReactNode }) {
  return useBetaAccess() === null ? children : <OpenSignUp />;
}

/** Open sign-up. The proxy shows it to signed-out visitors only, and everyone starts by waiting. */
function OpenSignUp() {
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  return (
    <main className={`tp-auth ${styles.entry}`} id="main" dir="ltr" lang="en">
      <SignUpForm variant="page" nextPath="/today" disabled={!hydrated} />
    </main>
  );
}
