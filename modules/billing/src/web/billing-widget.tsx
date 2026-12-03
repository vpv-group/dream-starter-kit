"use client";

import { Suspense, useEffect } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";

import type { ModWidgetProps } from "@acme/mod-kit/react";
import { Button } from "@acme/ui/button";
import { DashboardWidgetCard } from "@acme/ui/dashboard-widget";
import { toast } from "@acme/ui/toast";

import { usePremium } from "../index";

function BillingWidgetInner({ size }: { size: ModWidgetProps["size"] }) {
  const premium = usePremium();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const checkout = searchParams.get("checkout");

  // Surface the Stripe Checkout result and refresh the subscription on success.
  useEffect(() => {
    if (checkout === "success") {
      toast.success("Subscription active — welcome to Pro!");
      void queryClient.invalidateQueries({ queryKey: ["subscription"] });
    } else if (checkout === "cancelled") {
      toast("Checkout cancelled.");
    }
  }, [checkout, queryClient]);

  const action = premium.isLoading ? undefined : premium.isPremium ? (
    <Button asChild variant="outline" size="sm">
      <Link href="/billing">Manage billing</Link>
    </Button>
  ) : (
    <Button asChild size="sm">
      <Link href="/pricing">Upgrade</Link>
    </Button>
  );

  return (
    <DashboardWidgetCard
      label="Plan"
      value={premium.isLoading ? "—" : premium.isPremium ? "Pro" : "Free"}
      action={action}
    >
      {size !== "1x1" && !premium.isLoading ? (
        <p className="text-muted-foreground text-sm">
          {premium.isPremium
            ? "You have full access. Change your plan, payment method or invoices in Billing."
            : "Upgrade for full access to premium content and features."}
        </p>
      ) : undefined}
    </DashboardWidgetCard>
  );
}

/**
 * Dashboard widget: plan status + upgrade/manage CTA (+ checkout toast).
 * 2x1 adds a line about what the plan gives.
 */
export function BillingWidget({ size = "1x1" }: Partial<ModWidgetProps>) {
  return (
    <Suspense>
      <BillingWidgetInner size={size} />
    </Suspense>
  );
}
