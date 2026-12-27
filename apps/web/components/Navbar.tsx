"use client";

import { useAuthActions } from "@convex-dev/auth/react";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { Bug, Home, LogOut, Trash2, User } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import PaywallModal from "@/components/payments/PaywallModal";
import SignInModal from "@/components/SignInModal";
import SignUpModal from "@/components/SignUpModal";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  APP_ENV,
  IS_DEV_MODE,
  MOCK_PAYMENTS,
  PAYMENT_SYSTEM_ENABLED,
  PAYWALL_ENABLED,
} from "@/config/appConfig";
import { api } from "@/convex/_generated/api";

export default function Navbar() {
  const { isAuthenticated, isLoading } = useConvexAuth();
  const { signOut } = useAuthActions();
  const user = useQuery(api.users.getCurrentUser);
  const [isOpen, setIsOpen] = useState(false);
  const [showSignInModal, setShowSignInModal] = useState(false);
  const [showSignUpModal, setShowSignUpModal] = useState(false);
  const [showPaywallModal, setShowPaywallModal] = useState(false);
  const [isDebugOpen, setIsDebugOpen] = useState(false);
  const [showLogoutDialog, setShowLogoutDialog] = useState(false);
  const [logoutStep, setLogoutStep] = useState<"main" | "deleteConfirm">("main");
  const [isDeleteLoading, setIsDeleteLoading] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const debugRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }

      if (debugRef.current && !debugRef.current.contains(event.target as Node)) {
        setIsDebugOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const displayName = user?.fullName || user?.email?.split("@")[0] || "User";
  const updateUserType = useMutation(api.users.updateUserType);
  const deleteMyAccount = useMutation(api.users.deleteMyAccount); // Delete account (Convex)

  const openLogoutDialog = () => {
    setIsOpen(false);
    setLogoutStep("main");
    setShowLogoutDialog(true);
  };

  const confirmSignOut = async () => {
    await signOut();
    setShowLogoutDialog(false);
  };

  const goToDeleteConfirm = () => {
    setIsOpen(false);
    setLogoutStep("deleteConfirm");
    setShowLogoutDialog(true);
  };

  const confirmDeleteAccount = async () => {
    setIsDeleteLoading(true);
    try {
      await deleteMyAccount();

      await signOut();
      setShowLogoutDialog(false);

    } catch (_error) {


    } finally {
      setIsDeleteLoading(false);
    }
  };

  return (
    <nav className="border-b border-border sticky top-0 z-50 backdrop-blur-sm bg-background/95">
      <div className="container mx-auto px-6 py-4">
        <div className="flex justify-between items-center">

          <div className="flex max-w-[70vw] flex-wrap items-center gap-x-4 gap-y-2 sm:max-w-none sm:gap-x-6">
            <Link
              href="/"
              className="text-2xl hover:scale-110 transition-transform"
              aria-label="Home"
            >
              <Home className="w-6 h-6 text-foreground" />
            </Link>
            {[
              { href: "/dashboard", label: "Dashboard" },
              { href: "/tasks", label: "Tasks" },
              { href: "/notes", label: "Notes" },
              { href: "/calendar", label: "Calendar" },
              { href: "/coach", label: "Coach" },
              { href: "/habits", label: "Habits" },
              { href: "/goals", label: "Goals" },
              { href: "/settings", label: "Settings" },
              { href: "/analytics", label: "Analytics" },
            ].map(({ href, label }) => (
              <Link
                key={href}
                href={href}
                className="text-sm font-medium text-foreground/80 hover:text-foreground transition-colors hover:underline underline-offset-4 decoration-2"
              >
                {label}
              </Link>
            ))}
          </div>

          <div className="mr-auto flex items-center gap-3">

            {IS_DEV_MODE && (
              <div className="relative" ref={debugRef}>
                <Button
                  variant="ghost"
                  onClick={() => setIsDebugOpen((v) => !v)}
                  className="h-10 w-10 rounded-lg bg-caution/20 border border-caution/50 hover:bg-caution/30 hover:border-caution/70"
                  aria-label="Debug console"
                >
                  <Bug className="h-5 w-5 text-caution" />
                </Button>

                <div
                  className={[
                    "absolute left-0 mt-2 w-80 overflow-hidden rounded-xl border border-primary/30 bg-background/95 shadow-xl backdrop-blur-sm transition-all",
                    isDebugOpen ? "max-h-[480px] opacity-100" : "max-h-0 opacity-0",
                  ].join(" ")}
                >
                  <div className="p-4" dir="ltr">
                    <div className="mb-3 flex items-center justify-between">
                      <div className="text-sm font-bold text-foreground">Debug console</div>
                      <div className="text-xs text-muted-foreground">{APP_ENV}</div>
                    </div>

                    <div className="mb-4 space-y-1 text-xs text-foreground">
                      <DebugRow label="Paywall enabled" value={PAYWALL_ENABLED ? "Yes" : "No"} />
                      <DebugRow
                        label="Payments enabled"
                        value={PAYMENT_SYSTEM_ENABLED ? "Yes" : "No"}
                      />
                      <DebugRow label="Mock Payments" value={MOCK_PAYMENTS ? "Yes" : "No"} />
                      <DebugRow
                        label="Account type"
                        value={user ? (user.userType === "paid" ? "Premium" : "Free") : "Signed out"}
                      />
                    </div>

                    <div className="space-y-2">
                      <button
                        type="button"
                        onClick={() => setShowSignInModal(true)}
                        className="w-full rounded-lg border border-input bg-paper/60 px-3 py-2 text-right text-sm text-foreground transition hover:border-primary/40"
                      >
                        Preview sign-in
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowSignUpModal(true)}
                        className="w-full rounded-lg border border-input bg-paper/60 px-3 py-2 text-right text-sm text-foreground transition hover:border-primary/40"
                      >
                        Preview registration
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowPaywallModal(true)}
                        className="w-full rounded-lg border border-input bg-paper/60 px-3 py-2 text-right text-sm text-foreground transition hover:border-primary/40"
                      >
                        Preview paywall
                      </button>

                      {MOCK_PAYMENTS && (
                        <button
                          type="button"
                          onClick={async () => {
                            await updateUserType({ userType: "paid" });
                          }}
                          className="w-full rounded-lg border border-primary/40 bg-primary/10 px-3 py-2 text-right text-sm text-primary transition hover:bg-primary/15"
                        >
                          Test a Premium upgrade
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {isLoading ? (
              <div className="w-8 h-8 rounded-full bg-background animate-pulse" />
            ) : isAuthenticated ? (
              <div className="relative" ref={dropdownRef}>
                <Button
                  variant="ghost"
                  onClick={() => setIsOpen(!isOpen)}
                  className="flex items-center gap-2 hover:bg-accent rounded-lg px-3 py-2 h-auto"
                >
                  <div className="w-8 h-8 rounded-full bg-primary flex items-center justify-center">
                    <User className="w-4 h-4 text-primary-foreground" />
                  </div>
                  <span className="text-sm font-medium text-foreground">Hello, <bdi>{displayName}</bdi></span>
                </Button>

                {isOpen && (
                  <Card className="absolute left-0 mt-2 w-72 shadow-lg border-border z-50">
                    <CardContent className="p-0">
                      <div className="px-4 py-4 border-b border-border bg-muted/50">
                        <p className="text-sm font-semibold text-foreground mb-1">{displayName}</p>
                        <p className="text-xs text-muted-foreground truncate">{user?.email}</p>
                      </div>

                      <div className="p-2 space-y-1">
                        <Button
                          variant="ghost"
                          onClick={openLogoutDialog}
                          className="w-full justify-start px-3 py-2 text-right hover:bg-destructive/10 text-destructive rounded-md"
                        >
                          <LogOut className="w-4 h-4 ml-2" />
                          <span className="text-sm font-medium">Sign out</span>
                        </Button>

                        <Button
                          variant="ghost"
                          onClick={goToDeleteConfirm}
                          className="w-full justify-start px-3 py-2 text-right hover:bg-destructive/20 text-destructive rounded-md border border-destructive/30"
                        >
                          <Trash2 className="w-4 h-4 ml-2" />
                          <span className="text-sm font-medium">Delete account</span>
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                )}
              </div>
            ) : (
              <Button
                onClick={() => setShowSignInModal(true)}
                className="bg-linear-to-r from-primary to-[var(--tp-seal)] hover:from-[var(--tp-seal)] hover:to-primary text-primary-foreground font-medium px-6 py-2 rounded-lg shadow-md transition-all"
              >
                Sign in
              </Button>
            )}
          </div>
        </div>
      </div>

      <SignInModal
        open={showSignInModal}
        onOpenChange={setShowSignInModal}
        onSwitchToSignUp={() => setShowSignUpModal(true)}
      />

      <SignUpModal
        open={showSignUpModal}
        onOpenChange={setShowSignUpModal}
        onSwitchToSignIn={() => setShowSignInModal(true)}
      />

      <PaywallModal open={showPaywallModal} onOpenChange={setShowPaywallModal} preview={true} />

      <Dialog
        open={showLogoutDialog}
        onOpenChange={(open) => {
          setShowLogoutDialog(open);
          if (!open) {
            setLogoutStep("main");
          }
        }}
      >
        <DialogContent className="sm:max-w-lg bg-linear-to-br from-background via-paper to-background border-input p-0">
          <div className="rounded-2xl bg-paper/50 backdrop-blur-sm p-8" dir="ltr">
            {logoutStep === "main" ? (
              <>
                <DialogHeader className="mb-6">
                  <DialogTitle className="text-2xl font-bold text-foreground text-center">
                    Sign out
                  </DialogTitle>
                  <p className="text-muted-foreground text-center mt-2">
                    Sign out of your account? You can also delete your account permanently.
                  </p>
                </DialogHeader>

                <div className="mb-6 rounded-xl border border-input bg-background/40 p-4 text-right">
                  <div className="text-sm text-muted-foreground">Signed in as</div>
                  <div className="mt-1 text-base font-semibold text-foreground">{displayName}</div>
                  <div className="mt-1 text-xs text-muted-foreground truncate">{user?.email || ""}</div>
                </div>

                <div className="space-y-3">
                  <button
                    type="button"
                    onClick={confirmSignOut}
                    className="w-full rounded-xl bg-linear-to-r from-primary to-[var(--tp-seal)] px-6 py-3 font-bold text-primary-foreground shadow-md transition-all hover:from-[var(--tp-seal)] hover:to-primary focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2 focus:ring-offset-background"
                  >
                    Sign out
                  </button>

                  <button
                    type="button"
                    onClick={goToDeleteConfirm}
                    className="w-full rounded-xl border-2 border-destructive bg-danger-wash px-6 py-3 font-bold text-destructive transition hover:bg-destructive/15"
                  >
                    Delete account
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowLogoutDialog(false)}
                    className="w-full rounded-xl border border-input bg-background/40 px-6 py-3 font-semibold text-foreground transition hover:border-primary/30"
                  >
                    Cancel
                  </button>
                </div>
              </>
            ) : (
              <>
                <DialogHeader className="mb-6">
                  <DialogTitle className="text-2xl font-bold text-foreground text-center">
                    Confirm account deletion
                  </DialogTitle>
                  <p className="text-foreground text-center mt-2 leading-relaxed">
                    This will permanently delete your account and its data.
                    <br />
                    You cannot recover the data after deletion.
                  </p>
                </DialogHeader>

                <div className="space-y-3">
                  <button
                    type="button"
                    onClick={confirmDeleteAccount}
                    disabled={isDeleteLoading}
                    className="w-full rounded-xl bg-destructive px-6 py-3 font-bold text-destructive-foreground transition hover:bg-destructive disabled:opacity-60"
                  >
                    {isDeleteLoading ? "Deleting account…" : "Yes, delete my account"}
                  </button>

                  <button
                    type="button"
                    onClick={() => setLogoutStep("main")}
                    className="w-full rounded-xl border border-input bg-background/40 px-6 py-3 font-semibold text-foreground transition hover:border-primary/30"
                  >
                    Back
                  </button>
                </div>
              </>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </nav>
  );
}

function DebugRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between">
      <div className="text-foreground">{value}</div>
      <div className="text-muted-foreground">{label}</div>
    </div>
  );
}
