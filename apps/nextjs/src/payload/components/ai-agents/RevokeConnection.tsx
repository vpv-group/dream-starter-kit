"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Button,
  CheckboxInput,
  ConfirmationModal,
  toast,
  useModal,
} from "@payloadcms/ui";

/**
 * AI Agents → **Revoke** for one connection, behind a confirmation that
 * names the client and the person. When other people connected the same
 * client (`others`), the confirmation offers to revoke it for everyone.
 */
export function RevokeConnection({
  clientId,
  clientName,
  supabaseUserId,
  who,
  others = 0,
}: {
  clientId: string;
  clientName: string;
  supabaseUserId: string;
  who: string;
  /** How many other people hold a live connection of this client. */
  others?: number;
}) {
  const { openModal } = useModal();
  const router = useRouter();
  const checkboxId = useId();
  const [everyone, setEveryone] = useState(false);
  const slug = `mcp-revoke-${clientId}-${supabaseUserId}`;
  const forEveryone = others > 0 && everyone;

  const revoke = async () => {
    try {
      const res = await fetch("/api/cms/mcp/revoke", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          forEveryone
            ? { clientId, everyone: true }
            : { clientId, supabaseUserId },
        ),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? "Something went wrong.");
      toast.success(
        forEveryone
          ? `${clientName} can no longer sign in as anyone who connected it.`
          : `${clientName} can no longer sign in as ${who}.`,
      );
      setEveryone(false);
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Something went wrong.");
    }
  };

  return (
    <>
      <Button
        buttonStyle="secondary"
        margin={false}
        onClick={() => openModal(slug)}
        size="small"
      >
        Revoke
      </Button>
      <ConfirmationModal
        body={
          <>
            <p>
              {clientName} stops working for{" "}
              {forEveryone ? "everyone who connected it" : who}: it can't
              refresh its access again. Access it already has ends within an
              hour. To use it again, connect it again from the client.
            </p>
            {others > 0 ? (
              <CheckboxInput
                checked={everyone}
                id={checkboxId}
                label={`Also revoke it for the ${others === 1 ? "1 other person" : `${others} other people`} who connected it`}
                name="everyone"
                onToggle={() => setEveryone((value) => !value)}
              />
            ) : null}
          </>
        }
        confirmLabel={forEveryone ? "Revoke for Everyone" : "Revoke"}
        confirmingLabel="Revoking…"
        heading={`Revoke ${clientName}?`}
        modalSlug={slug}
        onCancel={() => setEveryone(false)}
        onConfirm={revoke}
      />
    </>
  );
}
