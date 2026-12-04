"use client";

import { useEffect, useState } from "react";
import {
  Button,
  CopyToClipboard,
  PopupList,
  useAuth,
  useConfig,
  useDocumentInfo,
  useFormFields,
} from "@payloadcms/ui";

import {
  billingSupportUrl,
  formatMoney,
  stripeDashboardLookupUrl,
  stripeSubscriptionUrl,
} from "./commerce-links";

/**
 * Billing's record actions under Commerce (PLAN §11.12, decisions Q4/Q5):
 * Manage in Billing on a subscription (and on a user's Subscriptions tab),
 * ⋯ Open in Stripe, a code column with a copy button on Coupons, a money
 * column on Subscriptions, and the "Was …" hint under a plan's price.
 */

const STAFF_ROLES = ["admin", "editor"];

function useIsStaff(): boolean {
  const { user } = useAuth<{ roles?: string[] | null }>();
  return (user?.roles ?? []).some((role) => STAFF_ROLES.includes(role));
}

/** The Supabase id of a CMS user, read as the signed-in staff member. */
function useSupabaseUserId(userId: unknown): string | null {
  const {
    config: {
      routes: { api: apiRoute },
    },
  } = useConfig();
  const id =
    typeof userId === "string" || typeof userId === "number"
      ? String(userId)
      : userId && typeof userId === "object" && "id" in userId
        ? String(userId.id)
        : null;
  const [loaded, setLoaded] = useState<{
    id: string;
    supabaseUserId: string | null;
  } | null>(null);
  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    void fetch(`${apiRoute}/users/${id}?depth=0&select[supabaseUserId]=true`, {
      credentials: "include",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((doc: { supabaseUserId?: string | null } | null) => {
        if (!cancelled) {
          setLoaded({ id, supabaseUserId: doc?.supabaseUserId ?? null });
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [apiRoute, id]);
  return loaded?.id === id ? loaded.supabaseUserId : null;
}

/**
 * Subscriptions → **Manage in Billing** (`beforeDocumentControls`): opens
 * the member's account in billing's support view, where staff grant,
 * extend or revoke no-charge plans. Paid changes stay in the provider.
 */
export function ManageInBillingButton() {
  const staff = useIsStaff();
  const user = useFormFields(([fields]) => fields.user?.value);
  const supabaseUserId = useSupabaseUserId(user);
  if (!staff || !supabaseUserId) return null;
  return (
    <Button
      buttonStyle="secondary"
      el="anchor"
      margin={false}
      newTab
      size="medium"
      url={billingSupportUrl(supabaseUserId)}
    >
      Manage in Billing
    </Button>
  );
}

/**
 * Users → Subscriptions tab → **Manage in Billing**: the same link for the
 * user being edited (a UI field above the list).
 */
export function UserManageInBilling() {
  const staff = useIsStaff();
  const supabaseUserId = useFormFields(
    ([fields]) => fields.supabaseUserId?.value,
  );
  if (!staff || typeof supabaseUserId !== "string" || !supabaseUserId) {
    return null;
  }
  return (
    <div className="kit-panel__actions">
      <Button
        buttonStyle="secondary"
        el="anchor"
        margin={false}
        newTab
        size="small"
        url={billingSupportUrl(supabaseUserId)}
      >
        Manage in Billing
      </Button>
    </div>
  );
}

/** Subscriptions ⋯ → **Open in Stripe**, for a subscription Stripe sold. */
export function OpenInStripeMenuItem() {
  const staff = useIsStaff();
  const provider = useFormFields(([fields]) => fields.provider?.value);
  const providerId = useFormFields(
    ([fields]) => fields.providerSubscriptionId?.value,
  );
  const { id } = useDocumentInfo();
  if (
    !staff ||
    id == null ||
    provider !== "stripe" ||
    typeof providerId !== "string" ||
    !providerId
  ) {
    return null;
  }
  return (
    <PopupList.Button
      onClick={() => {
        const tab = window.open("about:blank", "_blank");
        if (tab) tab.opener = null;
        void fetch(stripeDashboardLookupUrl(providerId), {
          credentials: "include",
        })
          .then((res) => (res.ok ? res.json() : null))
          .then((body: { url?: string } | null) => body?.url)
          .catch(() => undefined)
          .then((url) => {
            const target = url ?? stripeSubscriptionUrl(providerId);
            if (tab) tab.location.href = target;
            else window.open(target, "_blank", "noopener,noreferrer");
          });
      }}
    >
      Open in Stripe
    </PopupList.Button>
  );
}

/** Coupons list → Code cell, with a copy button (touch-friendly). */
export function CouponCodeCell({ cellData }: { cellData?: unknown }) {
  if (typeof cellData !== "string" || !cellData) return <span>—</span>;
  return (
    <span className="kit-copy-cell">
      <code>{cellData}</code>
      <CopyToClipboard value={cellData} />
    </span>
  );
}

/** Subscriptions list → Amount cell: cents as money. */
export function MoneyCell({ cellData }: { cellData?: unknown }) {
  return (
    <span>{typeof cellData === "number" ? formatMoney(cellData) : "—"}</span>
  );
}

/**
 * Plans → under Price: "Was 49900. Saving creates a new price." when a
 * synced plan's price changed (the Save button asks too).
 */
export function PlanPriceHint() {
  const { savedDocumentData } = useDocumentInfo();
  const value = useFormFields(([fields]) => fields.unitAmount?.value);
  const saved = (savedDocumentData ?? {}) as {
    unitAmount?: number | null;
    syncStatus?: string | null;
    currency?: string | null;
  };
  const current = typeof value === "string" ? Number(value) : value;
  if (
    saved.syncStatus !== "synced" ||
    typeof saved.unitAmount !== "number" ||
    typeof current !== "number" ||
    !Number.isFinite(current) ||
    current === saved.unitAmount
  ) {
    return null;
  }
  return (
    <p className="kit-panel__muted kit-price-hint">
      Was {saved.unitAmount} (
      {formatMoney(saved.unitAmount, saved.currency ?? "usd")}). Saving creates
      a new price with your payment providers.
    </p>
  );
}
