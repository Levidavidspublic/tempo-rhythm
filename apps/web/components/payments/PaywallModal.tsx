"use client";

// ============================================================================

// ============================================================================

//





import { Check, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  IS_DEV_MODE,
  MOCK_PAYMENTS,
  PAYMENT_SYSTEM_ENABLED,
  PRIVACY_URL,
  TERMS_URL,
} from "@/config/appConfig";
import { PLAN_DISPLAY } from "@/config/planDisplay";
import { POLAR_MONTHLY_PRODUCT_ID, POLAR_YEARLY_PRODUCT_ID } from "@/config/polarConfig";
import { cn } from "@/lib/utils";

export type PaywallPlanId = "free" | "monthly" | "yearly";

type PaywallModalProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;

  onMockUpgradeToPaid?: () => Promise<void> | void;

  preview?: boolean;
};

const FEATURES_FREE: string[] = ["One basic feature to get started"];

const FEATURES_PAID: string[] = [
  "Calls and alerts",
  "iOS and Android apps",
  "Over 10 monitoring options",
  "Escalation and on-call policies",
];

function getPolarProductId(plan: PaywallPlanId): string {
  if (plan === "monthly") {
    return POLAR_MONTHLY_PRODUCT_ID;
  }
  if (plan === "yearly") {
    return POLAR_YEARLY_PRODUCT_ID;
  }
  return "";
}

export default function PaywallModal({
  open,
  onOpenChange,
  onMockUpgradeToPaid,
  preview,
}: PaywallModalProps) {
  const router = useRouter();
  const [selectedPlan, setSelectedPlan] = useState<PaywallPlanId>("yearly");
  const [error, setError] = useState<string>("");

  const isPreviewMode = Boolean(preview && IS_DEV_MODE);

  const handleBack = () => {
    onOpenChange(false);
    router.back();
  };

  const continueLabel = useMemo(() => {
    if (selectedPlan === "free") {
      return "Continue for free";
    }
    return "Continue";
  }, [selectedPlan]);

  const handleContinue = async () => {
    setError("");

    if (selectedPlan === "free") {
      onOpenChange(false);
      return;
    }

    if (isPreviewMode || !PAYMENT_SYSTEM_ENABLED) {
      setError(
        "Payments are off in preview mode. Enable them in appConfig.ts after setup."
      );

      if (MOCK_PAYMENTS && onMockUpgradeToPaid) {
        await onMockUpgradeToPaid();
        onOpenChange(false);
      }

      return;
    }

    const productId = getPolarProductId(selectedPlan);
    if (!productId) {
      setError(
        "The selected plan has no Polar product ID. Set NEXT_PUBLIC_POLAR_MONTHLY_PRODUCT_ID or NEXT_PUBLIC_POLAR_YEARLY_PRODUCT_ID."
      );
      return;
    }

    const checkoutUrl = new URL("/checkout", window.location.origin);
    checkoutUrl.searchParams.set("products", productId);
    window.location.href = checkoutUrl.toString();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>

      <DialogContent
        className="sm:max-w-3xl bg-linear-to-br from-background via-paper to-background border-input p-0"
        hideCloseButton={!isPreviewMode}
      >
        <div className="rounded-2xl bg-background/40 backdrop-blur-sm p-6" dir="ltr">
          <DialogHeader className="mb-6">
            <div className="flex items-center justify-between">

              <button
                type="button"
                onClick={handleBack}
                className="flex items-center gap-1 text-muted-foreground hover:text-foreground transition"
                aria-label="Back"
              >
                <ChevronRight className="h-5 w-5" />
                <span className="text-sm">Back</span>
              </button>
              <DialogTitle className="text-3xl font-bold text-foreground text-center flex-1">
                Choose a plan for your team
              </DialogTitle>

              <div className="w-16" />
            </div>
            <p className="text-muted-foreground text-center mt-2">Upgrade or cancel at any time.</p>
          </DialogHeader>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">

            <PlanCard
              planId="free"
              title={PLAN_DISPLAY.free.title}
              subtitle={PLAN_DISPLAY.free.subtitle}
              selectedPlan={selectedPlan}
              onSelect={setSelectedPlan}
              features={FEATURES_FREE}
            />

            <PlanCard
              planId="monthly"
              title={PLAN_DISPLAY.monthly.title}
              subtitle={PLAN_DISPLAY.monthly.subtitle}
              priceLine={PLAN_DISPLAY.monthly.priceLine}
              selectedPlan={selectedPlan}
              onSelect={setSelectedPlan}
              features={FEATURES_PAID}
            />

            <PlanCard
              planId="yearly"
              title={PLAN_DISPLAY.yearly.title}
              subtitle={PLAN_DISPLAY.yearly.subtitle}
              priceLine={PLAN_DISPLAY.yearly.priceLine}
              selectedPlan={selectedPlan}
              onSelect={setSelectedPlan}
              features={FEATURES_PAID}
              isRecommended={true}
            />
          </div>

          {isPreviewMode && (
            <div className="mt-5 rounded-lg border border-caution/40 bg-caution/10 px-4 py-3 text-sm text-caution">
              Purchases are disabled in preview mode.
            </div>
          )}

          {error && (
            <div className="mt-4 rounded-lg border border-primary/40 bg-primary/10 px-4 py-3 text-sm text-primary">
              {error}
            </div>
          )}

          <div className="mt-6">
            <button
              type="button"
              onClick={handleContinue}
              className="w-full rounded-xl bg-linear-to-r from-primary to-[var(--tp-seal)] px-6 py-4 font-bold text-primary-foreground shadow-md transition-all hover:from-[var(--tp-seal)] hover:to-primary focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2 focus:ring-offset-background"
            >
              {continueLabel}
            </button>

            <p className="mt-3 text-center text-xs text-muted-foreground">
              Example money-back guarantee. You can customize this text.
            </p>
          </div>

          <div className="mt-6 flex items-center justify-center gap-6 text-sm">
            <Link
              href={TERMS_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="text-muted-foreground hover:text-foreground transition-colors"
            >
              Terms of use
            </Link>
            <span className="text-muted-foreground">•</span>
            <Link
              href={PRIVACY_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="text-muted-foreground hover:text-foreground transition-colors"
            >
              Privacy
            </Link>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

type PlanCardProps = {
  planId: PaywallPlanId;
  title: string;
  subtitle: string;
  priceLine?: string;
  features: string[];
  selectedPlan: PaywallPlanId;
  onSelect: (plan: PaywallPlanId) => void;
  isRecommended?: boolean;
};

function PlanCard({
  planId,
  title,
  subtitle,
  priceLine,
  features,
  selectedPlan,
  onSelect,
  isRecommended,
}: PlanCardProps) {
  const isSelected = selectedPlan === planId;

  return (
    <button
      type="button"
      onClick={() => onSelect(planId)}
      className={cn(
        "relative rounded-2xl border bg-background/40 p-5 text-right transition",
        "hover:bg-background/55",
        isSelected ? "border-primary/80 ring-1 ring-primary/30" : "border-input"
      )}
    >
      {isRecommended && (
        <div className="absolute -top-3 right-4 rounded-full bg-primary px-3 py-1 text-xs font-bold text-primary-foreground">
          Recommended
        </div>
      )}

      <div
        className={cn(
          "absolute left-4 top-4 flex h-6 w-6 items-center justify-center rounded-full border",
          isSelected ? "border-primary bg-primary" : "border-input"
        )}
        aria-hidden="true"
      >
        {isSelected ? <Check className="h-4 w-4 text-primary-foreground" /> : null}
      </div>

      <div className="mb-3">
        <div className="text-lg font-bold text-foreground">{title}</div>
        <div className="mt-1 text-sm text-muted-foreground">{subtitle}</div>

        {priceLine ? (
          <div className="mt-3 text-3xl font-extrabold text-foreground">{priceLine}</div>
        ) : null}
      </div>

      <div className="mt-4 space-y-3">
        {features.map((feature) => (
          <div key={feature} className="flex items-center gap-3">
            <Check className="h-4 w-4 text-primary" />
            <div className="text-sm text-foreground">{feature}</div>
          </div>
        ))}
      </div>
    </button>
  );
}
