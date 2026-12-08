"use client";

import { FileText, ImageIcon, Paperclip } from "lucide-react";

import { Button } from "@acme/ui/button";
import { toast } from "@acme/ui/toast";

import type { PortalAttachment } from "../../types";
import { fileSize } from "../../format";
import { messageOf, useAttachmentUrl } from "../../hooks/use-portal";

/** Files on a ticket or message; opens a short-lived signed link on click. */
export function AttachmentList({
  attachments,
}: {
  attachments: PortalAttachment[];
}) {
  const urlFor = useAttachmentUrl();
  if (!attachments.length)
    return <p className="text-muted-foreground text-sm">No attachments</p>;
  return (
    <ul className="space-y-2">
      {attachments.map((a) => {
        const Icon = a.mime_type.startsWith("image/")
          ? ImageIcon
          : a.mime_type === "application/pdf"
            ? FileText
            : Paperclip;
        return (
          <li key={a.id}>
            <Button
              type="button"
              variant="outline"
              className="h-auto w-full justify-start p-2 text-left font-normal"
              onClick={() => {
                // Open synchronously (popup blockers), then point it at the
                // URL. Not "noopener": window.open then returns null and the
                // current page would navigate away; drop the opener by hand.
                const win = window.open("", "_blank");
                if (win) win.opener = null;
                urlFor(a.id)
                  .then(({ url }) => {
                    if (win) win.location.href = url;
                    else window.location.href = url;
                  })
                  .catch((e: unknown) => {
                    win?.close();
                    toast.error(messageOf(e));
                  });
              }}
            >
              <Icon className="text-muted-foreground size-4 shrink-0" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">
                  {a.file_name}
                </span>
                <span className="text-muted-foreground block text-xs">
                  {fileSize(a.size_bytes)}
                </span>
              </span>
            </Button>
          </li>
        );
      })}
    </ul>
  );
}
