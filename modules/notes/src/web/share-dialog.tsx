"use client";

import { useMemo, useState } from "react";
import { CopyIcon, LinkIcon } from "lucide-react";

import { Button } from "@acme/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@acme/ui/dialog";
import { Input } from "@acme/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@acme/ui/select";
import { Separator } from "@acme/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@acme/ui/tabs";

import type { Note } from "../validators/note";
import {
  useInviteNoteGrant,
  useNoteGrants,
  useRevokeNoteGrant,
} from "../hooks/use-grants";
import { useUpdateNote } from "../hooks/use-notes";
import {
  useCreateShareLink,
  useRevokeShareLink,
  useShareLinks,
} from "../hooks/use-share";

interface ShareDialogProps {
  note: Note;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function ShareDialog({ note, open, onOpenChange }: ShareDialogProps) {
  const grants = useNoteGrants(note.id);
  const invite = useInviteNoteGrant();
  const revokeGrant = useRevokeNoteGrant();
  const updateNote = useUpdateNote();
  const links = useShareLinks(note.id);
  const createLink = useCreateShareLink();
  const revokeLink = useRevokeShareLink();
  const [email, setEmail] = useState("");
  const [copied, setCopied] = useState(false);
  /** Token URL is only returned once at create time — keep it in local state. */
  const [createdUrl, setCreatedUrl] = useState<string | null>(null);

  const appLink = useMemo(() => {
    if (typeof window === "undefined") return "";
    return `${window.location.origin}/a/notes/${note.id}`;
  }, [note.id]);

  const activeLink = links.data?.[0];

  const copy = async (text: string) => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Share</DialogTitle>
          <DialogDescription>
            Invite people or publish a view-only link for this note.
          </DialogDescription>
        </DialogHeader>
        <Tabs defaultValue="share">
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="share">Share</TabsTrigger>
            <TabsTrigger value="publish">Publish</TabsTrigger>
          </TabsList>
          <TabsContent value="share" className="space-y-4 pt-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">Invite</label>
              <div className="flex gap-2">
                <Input
                  type="email"
                  placeholder="name@company.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
                <Button
                  type="button"
                  disabled={invite.isPending || !email.trim()}
                  onClick={() =>
                    void invite
                      .mutateAsync({
                        noteId: note.id,
                        workspaceId: note.workspace_id,
                        email,
                      })
                      .then(() => setEmail(""))
                  }
                >
                  Share
                </Button>
              </div>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">People with access</label>
              <ul className="max-h-32 space-y-1 overflow-y-auto text-sm">
                {(grants.data ?? []).map((g) => (
                  <li
                    key={g.id}
                    className="flex items-center justify-between gap-2 rounded-md border px-2 py-1.5"
                  >
                    <span className="truncate font-mono text-xs">
                      {g.user_id}
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        void revokeGrant.mutateAsync({
                          id: g.id,
                          noteId: note.id,
                        })
                      }
                    >
                      Remove
                    </Button>
                  </li>
                ))}
                {(grants.data ?? []).length === 0 ? (
                  <li className="text-muted-foreground text-sm">
                    Only workspace members with access can open this note.
                  </li>
                ) : null}
              </ul>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">General access</label>
              <Select
                value={note.visibility}
                onValueChange={(v) =>
                  void updateNote.mutateAsync({
                    id: note.id,
                    visibility: v as Note["visibility"],
                  })
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="private">Only people invited</SelectItem>
                  <SelectItem value="workspace">
                    Everyone in workspace
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
            <Separator />
            <div className="flex gap-2">
              <Input readOnly value={appLink} className="font-mono text-xs" />
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={() => void copy(appLink)}
                aria-label="Copy link"
              >
                <CopyIcon className="size-4" />
              </Button>
            </div>
            {copied ? (
              <p className="text-muted-foreground text-xs">
                Copied to clipboard
              </p>
            ) : null}
          </TabsContent>
          <TabsContent value="publish" className="space-y-4 pt-4">
            <p className="text-muted-foreground text-sm">
              Anyone with the published link can view this note. They cannot
              edit it.
            </p>
            {activeLink ? (
              <div className="space-y-2">
                {createdUrl ? (
                  <div className="flex gap-2">
                    <Input
                      readOnly
                      className="font-mono text-xs"
                      value={createdUrl}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      onClick={() => void copy(createdUrl)}
                    >
                      <CopyIcon className="size-4" />
                    </Button>
                  </div>
                ) : (
                  <p className="text-muted-foreground text-sm">
                    A public link is active. Create a new link to copy the URL
                    (the token is only shown once).
                  </p>
                )}
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  disabled={revokeLink.isPending}
                  onClick={() =>
                    void revokeLink
                      .mutateAsync({
                        id: activeLink.id,
                        noteId: note.id,
                      })
                      .then(() => setCreatedUrl(null))
                  }
                >
                  Revoke public link
                </Button>
              </div>
            ) : (
              <Button
                type="button"
                className="w-full"
                disabled={createLink.isPending}
                onClick={() =>
                  void createLink
                    .mutateAsync({
                      noteId: note.id,
                      workspaceId: note.workspace_id,
                      origin: window.location.origin,
                    })
                    .then((row) => {
                      if (row.url) {
                        setCreatedUrl(row.url);
                        void copy(row.url);
                      }
                    })
                }
              >
                <LinkIcon className="mr-2 size-4" />
                Create public link
              </Button>
            )}
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
