"use client";

import styles from "@/components/auth/entry-display.module.css";
import { useConvexAuth } from "convex/react";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { getPostAuthDestination } from "@/components/auth/SignInForm";
import { AccessLoading } from "@/components/auth/AccessSheet";
import { SignUpForm } from "@/components/auth/SignUpForm";

export default function SignUpPage() {
  const { isAuthenticated, isLoading } = useConvexAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = getPostAuthDestination(searchParams.get("next"));

  useEffect(() => {
    if (!isLoading && isAuthenticated) {
      router.replace(nextPath);
    }
  }, [isAuthenticated, isLoading, nextPath, router]);

  if (isLoading) return <AccessLoading />;

  if (isAuthenticated) {
    return null;
  }

  return (
    // English-only page: keep it left to right even when the app language is Hebrew.
    <main className={`tp-auth ${styles.entry}`} id="main" dir="ltr" lang="en">
      <SignUpForm variant="page" nextPath={nextPath} />
    </main>
  );
}
