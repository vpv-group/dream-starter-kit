"use client";

import type { SaveButtonClientProps } from "payload";
import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Button,
  ConfirmationModal,
  PopupList,
  SaveButton,
  toast,
  useAuth,
  useConfig,
  useDocumentInfo,
  useForm,
  useFormFields,
  useModal,
} from "@payloadcms/ui";

import { priceChanges } from "./price-change";

const PRICE_MODAL = "billing-plan-price-change";
const COLLECTION = "mod-billing-plans";

function useIsAdmin(): boolean {
  const { user } = useAuth<{ roles?: string[] | null }>();
  return (user?.roles ?? []).includes("admin");
}

/**
 * Plans → **Save** (the collection's `SaveButton`). When the plan is already
 * synced and its price, currency, billing type or interval changed, saving
 * creates a new price at each payment provider, so it asks first; otherwise
 * it is Payload's own Save button.
 */
export function PlanSaveButton(props: SaveButtonClientProps) {
  const { id, savedDocumentData } = useDocumentInfo();
  const { submit } = useForm();
  const { openModal } = useModal();
  const pricingType = useFormFields(([f]) => f.pricingType?.value);
  const unitAmount = useFormFields(([f]) => f.unitAmount?.value);
  const currency = useFormFields(([f]) => f.currency?.value);
  const interval = useFormFields(([f]) => f.interval?.value);
  const intervalCount = useFormFields(([f]) => f.intervalCount?.value);
  const skipSync = useFormFields(([f]) => f.skipSync?.value);

  const saved = (savedDocumentData ?? {}) as Record<string, unknown>;
  const changes =
    id != null && saved.syncStatus === "synced" && skipSync !== true
      ? priceChanges(saved, {
          pricingType,
          unitAmount,
          currency,
          interval,
          intervalCount,
        })
      : [];

  if (changes.length === 0) return <SaveButton {...props} />;

  return (
    <>
      <Button
        buttonStyle="primary"
        className="kit-plan-save"
        id="action-save"
        margin={false}
        onClick={() => openModal(PRICE_MODAL)}
        size="medium"
      >
        {props.label ?? "Save"}
      </Button>
      <ConfirmationModal
        body={
          <p>
            You changed {listOf(changes)}. Saving creates a new price with your
            payment providers and stops selling the old one. Existing
            subscribers keep their current price.
          </p>
        }
        confirmLabel="Save New Price"
        confirmingLabel="Saving…"
        heading="Create a new price?"
        modalSlug={PRICE_MODAL}
        onConfirm={async () => {
          await submit();
        }}
      />
    </>
  );
}

function listOf(items: string[]): string {
  const lower = items.map((item) => item.toLowerCase());
  if (lower.length <= 1) return `the ${lower[0] ?? "price"}`;
  return `the ${lower.slice(0, -1).join(", ")} and ${lower.at(-1) ?? ""}`;
}

/**
 * Plans ⋯ → **Resync with Payment Providers** (`editMenuItems`): saves the
 * plan again, which pushes it to every installed provider, then says how it
 * went. Admins only; hidden while the plan has Skip Sync on.
 */
export function PlanResyncMenuItem() {
  const admin = useIsAdmin();
  const { id, savedDocumentData } = useDocumentInfo();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const {
    config: {
      routes: { api: apiRoute },
    },
  } = useConfig();
  const saved = (savedDocumentData ?? {}) as { skipSync?: boolean | null };
  if (!admin || id == null || saved.skipSync) return null;

  const resync = async () => {
    setBusy(true);
    const url = `${apiRoute}/${COLLECTION}/${id}`;
    try {
      const res = await fetch(`${url}?depth=0`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      if (!res.ok) throw new Error("The plan could not be saved.");
      const after = await fetch(`${url}?depth=0`, { credentials: "include" });
      const plan = (await after.json()) as {
        syncStatus?: string | null;
        syncError?: string | null;
      };
      if (plan.syncStatus === "synced") {
        toast.success("Plan synced with your payment providers.");
      } else if (plan.syncStatus === "error") {
        toast.error(plan.syncError ?? "The sync failed.");
      } else {
        toast.info("No payment provider is connected, so nothing was synced.");
      }
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <PopupList.Button disabled={busy} onClick={() => void resync()}>
      Resync with Payment Providers
    </PopupList.Button>
  );
}
