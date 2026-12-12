import { type ReactNode, Suspense } from "react";
import { DATA_BACKEND } from "@/lib/backend-flag";
import GoogleSignIn from "./GoogleSignIn";

export default function SignInLayout({ children }: { children: ReactNode }) {
  if (
    DATA_BACKEND !== "insforge" ||
    process.env.NEXT_PUBLIC_INSFORGE_GOOGLE_ENABLED !== "true" ||
    !process.env.INSFORGE_OAUTH_REDIRECT_URL
  ) {
    return children;
  }

  return (
    <Suspense fallback={null}>
      <GoogleSignIn>{children}</GoogleSignIn>
    </Suspense>
  );
}
