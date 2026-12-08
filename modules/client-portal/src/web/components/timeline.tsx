"use client";

import { Mail } from "lucide-react";

import { cn } from "@acme/ui";
import { Badge } from "@acme/ui/badge";

import { formatDateTime, timeAgo } from "../../format";
import { PersonAvatar } from "./primitives";
import { TextWithLinks } from "./text-with-links";

export interface TimelineEntry {
  id: string;
  at: string;
  authorKind: "client" | "staff" | "system";
  authorName: string | null;
  body: string | null;
  via?: string;
  subject?: string | null;
  /** Staff-only note (staff with All workspaces). */
  internal?: boolean;
  /** Is this the viewer's own message (aligns right in chat layouts). */
  own?: boolean;
}

/**
 * A conversation, oldest first (ported from one-portal's ticket activity:
 * avatar, author, time, body). Staff are marked "Support"; e-mail replies
 * carry an e-mail badge.
 */
export function Timeline({
  entries,
  emptyText = "No replies yet.",
}: {
  entries: TimelineEntry[];
  emptyText?: string;
}) {
  if (!entries.length)
    return (
      <p className="text-muted-foreground py-6 text-center text-sm">
        {emptyText}
      </p>
    );
  return (
    <ol className="relative space-y-5">
      {entries.map((e, i) => (
        <li key={e.id} className="relative flex gap-3">
          {i < entries.length - 1 ? (
            <span
              aria-hidden
              className="bg-border absolute top-9 bottom-[-1.25rem] left-4 w-px"
            />
          ) : null}
          <PersonAvatar
            name={
              e.authorName ?? (e.authorKind === "staff" ? "Support" : "You")
            }
            kind={e.authorKind}
          />
          <div
            className={cn(
              "min-w-0 flex-1 rounded-lg border p-3",
              e.authorKind === "staff" && !e.internal && "bg-muted/40",
              e.internal &&
                "border-warning/40 bg-warning-subtle/40 border-dashed",
            )}
          >
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
              <span className="font-medium">
                {e.authorName ?? (e.authorKind === "staff" ? "Support" : "You")}
              </span>
              {/* The badge marks a named teammate as staff; an unnamed one
                  already reads "Support". */}
              {e.authorKind === "staff" && e.authorName ? (
                <Badge variant="info" className="h-5">
                  Support
                </Badge>
              ) : null}
              {e.internal ? (
                <Badge variant="warning" className="h-5">
                  Internal
                </Badge>
              ) : null}
              {e.via === "email" ? (
                <Badge variant="neutral" className="h-5">
                  <Mail />
                  Email
                </Badge>
              ) : null}
              <time
                dateTime={e.at}
                title={formatDateTime(e.at)}
                className="text-muted-foreground ml-auto text-xs"
              >
                {timeAgo(e.at)}
              </time>
            </div>
            {e.subject ? (
              <div className="text-muted-foreground mt-1 text-xs">
                {e.subject}
              </div>
            ) : null}
            <TextWithLinks text={e.body} className="mt-2" />
          </div>
        </li>
      ))}
    </ol>
  );
}
