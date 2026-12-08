"use client";

import { useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Plus } from "lucide-react";

import { Button } from "@acme/ui/button";

import { usePortalMe, useThreads } from "../../hooks/use-portal";
import { PORTAL_PATHS } from "../../paths";
import {
  ConversationsLayout,
  NewThreadDialog,
  ThreadPane,
} from "../components/conversations";
import { ErrorAlert, PageHeader } from "../components/primitives";

const href = (id: string) => `${PORTAL_PATHS.messages}/${id}`;

/** Messages: conversations with the team (`?new=1` opens a new one). */
export function PortalMessages({ selectedId }: { selectedId: string | null }) {
  const threads = useThreads();
  // Member preview / staff client view: read-only (011, 013).
  const readOnly = !!usePortalMe().data?.preview;
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const [creating, setCreating] = useState(params.get("new") === "1");

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Messages"
        description="Questions and conversations with our team."
        actions={
          readOnly ? null : (
            <Button onClick={() => setCreating(true)}>
              <Plus />
              New message
            </Button>
          )
        }
      />
      {threads.isError ? (
        <ErrorAlert
          title="We couldn't load your messages."
          error={threads.error}
          onRetry={() => void threads.refetch()}
        />
      ) : (
        <ConversationsLayout
          threads={threads.data ?? []}
          loading={threads.isLoading}
          selectedId={selectedId}
          hrefFor={href}
          listHeader={
            <div className="text-sm font-semibold">Conversations</div>
          }
          renderPane={(id) => (
            <ThreadPane id={id} backHref={PORTAL_PATHS.messages} />
          )}
        />
      )}
      <NewThreadDialog
        open={creating && !readOnly}
        onOpenChange={(o) => {
          setCreating(o);
          if (!o && params.get("new")) router.replace(pathname);
        }}
        hrefFor={href}
      />
    </div>
  );
}
