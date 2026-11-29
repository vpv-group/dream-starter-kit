"use client";

import { useRouter } from "next/navigation";
import { Button, ConfirmationModal, toast, useModal } from "@payloadcms/ui";

/**
 * AI Agents → **Revoke** for one connection, behind a confirmation that
 * names the client and the person.
 */
export function RevokeConnection({
  clientId,
  clientName,
  supabaseUserId,
  who,
}: {
  clientId: string;
  clientName: string;
  supabaseUserId: string;
  who: string;
}) {
  const { openModal } = useModal();
  const router = useRouter();
  const slug = `mcp-revoke-${clientId}-${supabaseUserId}`;

  const revoke = async () => {
    try {
      const res = await fetch("/api/cms/mcp/revoke", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientId, supabaseUserId }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? "Something went wrong.");
      toast.success(`${clientName} can no longer sign in as ${who}.`);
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
          <p>
            {clientName} stops working for {who}: it can't refresh its access
            again. Access it already has ends within an hour. To use it again,
            connect it again from the client.
          </p>
        }
        confirmLabel="Revoke"
        confirmingLabel="Revoking…"
        heading={`Revoke ${clientName}?`}
        modalSlug={slug}
        onConfirm={revoke}
      />
    </>
  );
}
