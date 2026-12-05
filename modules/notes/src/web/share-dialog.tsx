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
import { useNoteMentionables } from "../hooks/use-note-mentionables";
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
  const mentionables = useNoteMentionables(open ? note.id : undefined);
  const [email, setEmail] = useState("");
  const [query, setQuery] = useState("");
  const [copied, setCopied] = useState(false);
  /** Token URL is only returned once at create time — keep it in local state. */
  const [createdUrl, setCreatedUrl] = useState<string | null>(null);

  const appLink = useMemo(() => {
    if (typeof window === "undefined") return "";
    return `${window.location.origin}/a/notes/${note.id}`;
  }, [note.id]);

  const activeLink = links.data?.[0];
  const grantedIds = useMemo(
    () => new Set((grants.data ?? []).map((g) => g.user_id)),
    [grants.data],
  );

  const searchablePeople = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (mentionables.data ?? []).filter((p) => {
      if (grantedIds.has(p.id)) return false;
      // Name/kind search only — do not match or surface emails here.
      if (!q) return true;
      const name = (p.display_name ?? "").toLowerCase();
      const kind = (p.kind ?? "").toLowerCase();
      return name.includes(q) || kind.includes(q);
    });
  }, [mentionables.data, grantedIds, query]);

  const copy = async (text: string) => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const shareWithEmail = (value: string) => {
    void invite
      .mutateAsync({
        noteId: note.id,
        workspaceId: note.workspace_id,
        email: value,
      })
      .then(() => {
        setEmail("");
        setQuery("");
      });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Share</DialogTitle>
          <DialogDescription>
            Invite by name from this workspace, or by any email. Publish a
            view-only link when needed.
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
              <Input
                type="search"
                placeholder="Search staff, partners, or members"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Search people to share with"
              />
              <ul className="border-input max-h-40 space-y-0.5 overflow-y-auto rounded-md border p-1">
                {searchablePeople.length === 0 ? (
                  <li className="text-muted-foreground px-2 py-1.5 text-sm">
                    {mentionables.isLoading
                      ? "Loading people…"
                      : "No matching workspace people"}
                  </li>
                ) : (
                  searchablePeople.slice(0, 20).map((p) => {
                    const label = p.display_name?.trim() || "User";
                    return (
                      <li key={p.id}>
                        <Button
                          type="button"
                          variant="ghost"
                          className="h-auto w-full justify-between gap-2 rounded-sm px-2 py-1.5 text-sm font-normal"
                          disabled={invite.isPending || !p.email}
                          onClick={() => {
                            if (p.email) shareWithEmail(p.email);
                          }}
                        >
                          <span className="min-w-0 truncate">{label}</span>
                          <span className="text-muted-foreground shrink-0 text-xs capitalize">
                            {p.kind ?? "member"}
                          </span>
                        </Button>
                      </li>
                    );
                  })
                )}
              </ul>
              <div className="flex gap-2">
                <Input
                  type="email"
                  placeholder="name@company.com"
                  value={email}
                  autoComplete="off"
                  onChange={(e) => setEmail(e.target.value)}
                  aria-label="Invite by email"
                />
                <Button
                  type="button"
                  disabled={invite.isPending || !email.trim()}
                  onClick={() => shareWithEmail(email)}
                >
                  Share
                </Button>
              </div>
              {invite.isError ? (
                <p className="text-destructive text-xs">
                  {invite.error instanceof Error
                    ? invite.error.message
                    : "Could not share"}
                </p>
              ) : null}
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
