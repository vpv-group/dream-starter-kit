"use client";

import { useState } from "react";
import {
  Eye,
  EyeOff,
  Globe,
  Lock,
  Mail,
  MoreHorizontal,
  Send,
  Trash2,
} from "lucide-react";

import { cn } from "@acme/ui";
import { Badge } from "@acme/ui/badge";
import { Button } from "@acme/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@acme/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@acme/ui/dropdown-menu";
import { Label } from "@acme/ui/label";
import { Skeleton } from "@acme/ui/skeleton";
import { Switch } from "@acme/ui/switch";
import { Textarea } from "@acme/ui/textarea";
import { toast } from "@acme/ui/toast";

import type { CaseComment } from "../../hooks/use-crm";
import { formatDateTime } from "../../data/format";
import {
  memberName,
  messageOf,
  useAddCaseComment,
  useCaseComments,
  useLookupTitles,
  useMembers,
  useRecord,
  useUpdateCaseComment,
  useUserId,
  useWorkspaceStatus,
} from "../../hooks/use-crm";
import { OwnerCell } from "./primitives";

const MAX = 4000;

/**
 * The Case Feed: comments on a case. "Visible to client" publishes a comment
 * (Salesforce IsPublished): the customer sees it in the client portal and is
 * notified. Unpublished comments are internal notes for staff.
 */
export function CaseFeed({
  caseId,
  canWrite,
}: {
  caseId: string;
  canWrite: boolean;
}) {
  const comments = useCaseComments(caseId);
  const add = useAddCaseComment(caseId);
  // Comments from the client (portal, email) are signed with the case's contact.
  const record = useRecord("case", caseId);
  const contactId =
    (record.data?.contact_id as string | null | undefined) ?? null;
  const customerName = useLookupTitles("contact", [contactId]).get(
    contactId ?? "",
  );
  const [body, setBody] = useState("");
  const [publish, setPublish] = useState(false);
  const trimmed = body.trim();

  const submit = () => {
    if (!trimmed || trimmed.length > MAX) return;
    add.mutate(
      { body: trimmed, publish },
      {
        onSuccess: () => {
          setBody("");
          toast.success(
            publish ? "Reply sent to the customer." : "Internal note added.",
          );
        },
        onError: (e) => toast.error(messageOf(e)),
      },
    );
  };

  return (
    <Card variant="framed">
      <CardHeader>
        <CardTitle>Feed</CardTitle>
        <CardDescription>
          Replies visible to the client appear in their portal; internal notes
          stay with staff.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {canWrite ? (
          <form
            className={cn(
              "space-y-2 rounded-lg border p-3",
              publish && "border-info/40 bg-info-subtle/40",
            )}
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            <Textarea
              aria-label={publish ? "Reply to the customer" : "Internal note"}
              placeholder={
                publish
                  ? "Write a reply to the customer…"
                  : "Add an internal note…"
              }
              rows={3}
              maxLength={MAX}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                  e.preventDefault();
                  submit();
                }
              }}
            />
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2">
                <Switch
                  id={`publish-${caseId}`}
                  checked={publish}
                  onCheckedChange={setPublish}
                />
                <Label htmlFor={`publish-${caseId}`} className="text-sm">
                  Visible to client
                </Label>
              </div>
              <span className="text-muted-foreground text-xs tabular-nums">
                {body.length > MAX - 400 ? `${body.length}/${MAX}` : null}
              </span>
              <Button
                type="submit"
                size="sm"
                className="ml-auto"
                disabled={!trimmed || add.isPending}
              >
                {publish ? <Send /> : <Lock />}
                {publish ? "Send reply" : "Add note"}
              </Button>
            </div>
          </form>
        ) : null}

        {comments.isLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
        ) : comments.isError ? (
          <p className="text-destructive text-sm">
            {messageOf(comments.error)}
          </p>
        ) : (comments.data ?? []).length === 0 ? (
          <p className="text-muted-foreground py-6 text-center text-sm">
            No comments yet.
          </p>
        ) : (
          <ol className="space-y-3">
            {[...(comments.data ?? [])].reverse().map((c) => (
              <CommentItem
                key={c.id}
                caseId={caseId}
                comment={c}
                canWrite={canWrite}
                customerName={customerName}
              />
            ))}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}

function CommentItem({
  caseId,
  comment,
  canWrite,
  customerName,
}: {
  caseId: string;
  comment: CaseComment;
  canWrite: boolean;
  customerName?: string;
}) {
  const members = useMembers();
  const me = useUserId();
  const role = useWorkspaceStatus().data?.role;
  const update = useUpdateCaseComment(caseId);
  const author = comment.created_by
    ? members.byId.get(comment.created_by)
    : undefined;
  const fromCustomer =
    !author && (comment.origin === "portal" || comment.origin === "email");
  const canEdit =
    canWrite &&
    (comment.created_by === me || role === "admin" || role === "manager");

  const run = (input: Parameters<typeof update.mutate>[0], message: string) =>
    update.mutate(input, {
      onSuccess: () => toast.success(message),
      onError: (e) => toast.error(messageOf(e)),
    });

  return (
    <li
      className={cn(
        "rounded-lg border p-3",
        fromCustomer && "bg-muted/40",
        !comment.is_published && !fromCustomer && "border-dashed",
      )}
    >
      <div className="flex items-center gap-2 text-sm">
        {author ? (
          <OwnerCell member={author} />
        ) : (
          <span className="font-medium">
            {fromCustomer
              ? (customerName ?? "Customer")
              : memberName(undefined)}
          </span>
        )}
        <span className="text-muted-foreground text-xs">
          {formatDateTime(comment.created_at)}
        </span>
        <span className="ml-auto flex items-center gap-1">
          {comment.origin === "portal" ? (
            <Badge variant="neutral">
              <Globe />
              Portal
            </Badge>
          ) : comment.origin === "email" ? (
            <Badge variant="neutral">
              <Mail />
              Email
            </Badge>
          ) : null}
          {comment.is_published ? (
            <Badge variant="info">
              <Eye />
              Visible to client
            </Badge>
          ) : (
            <Badge variant="neutral">
              <Lock />
              Internal
            </Badge>
          )}
          {canEdit ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-7"
                  aria-label="Comment actions"
                >
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {comment.is_published ? (
                  <DropdownMenuItem
                    onSelect={() =>
                      run(
                        { id: comment.id, is_published: false },
                        "Hidden from the client.",
                      )
                    }
                  >
                    <EyeOff />
                    Hide from client
                  </DropdownMenuItem>
                ) : (
                  <DropdownMenuItem
                    onSelect={() =>
                      run(
                        { id: comment.id, is_published: true },
                        "Now visible to the client.",
                      )
                    }
                  >
                    <Eye />
                    Make visible to client
                  </DropdownMenuItem>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="text-destructive"
                  onSelect={() =>
                    run({ id: comment.id, deleted: true }, "Comment deleted.")
                  }
                >
                  <Trash2 />
                  Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </span>
      </div>
      <p className="mt-2 text-sm whitespace-pre-wrap">{comment.comment_body}</p>
    </li>
  );
}
