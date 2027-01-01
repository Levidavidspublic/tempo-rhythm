"use client";

import Link from "next/link";
import { PRIVACY_URL, TERMS_URL } from "@/config/appConfig";
import { SignInForm } from "./SignInForm";

export type SignUpFormProps = {
  variant?: "page" | "modal";
  nextPath?: string;
  disabled?: boolean;
  onSuccess?: () => void;
  onSwitchToSignIn?: () => void;
};

export function SignUpForm({
  variant = "modal",
  nextPath,
  disabled,
  onSuccess,
  onSwitchToSignIn,
}: SignUpFormProps) {
  return (
    <SignInForm
      variant={variant}
      nextPath={nextPath}
      disabled={disabled}
      flow="sign-up"
      onSuccess={onSuccess}
      onSwitch={onSwitchToSignIn}
    >
      {/* Restore the Europe gate (G-1) before admitting anyone in Europe. */}
      <p>Tempo is open only to invited testers in Israel. Testers are 18 or older.</p>
      <p className="text-sm">
        By continuing you agree to the{" "}
        <Link href={TERMS_URL} target="_blank" rel="noopener noreferrer" className="underline">
          Terms of Service
        </Link>{" "}
        and{" "}
        <Link href={PRIVACY_URL} target="_blank" rel="noopener noreferrer" className="underline">
          Privacy Policy
        </Link>
        .
      </p>
    </SignInForm>
  );
}
