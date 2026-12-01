"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  ChevronsUpDown,
  Eye,
  Layers,
  Mail,
  Plus,
  Search,
  Settings,
} from "lucide-react";

import {
  labelLower,
  labelPlural,
  labelWithArticle,
  useSetActiveOrg,
  useSetWorkspaceView,
  useStaffCreateWorkspace,
  useStaffWorkspaces,
  useWorkspaceView,
  workspaceErrorMessage,
} from "@acme/app";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@acme/ui/command";
import { toast } from "@acme/ui/toast";

import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { Field, FieldDescription, FieldLabel } from "~/components/ui/field";
import { Input } from "~/components/ui/input";
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "~/components/ui/sidebar";
import { Spinner } from "~/components/ui/spinner";

export interface SwitcherWorkspace {
  id: string;
  name: string;
  logoUrl: string | null;
  role: "owner" | "admin" | "member";
}

/** Mirrors lib/workspaces/server.ts → ACTIVE_ORG_COOKIE (a hint, server-validated). */
const ACTIVE_ORG_COOKIE = "active_org";
const ONE_YEAR = 60 * 60 * 24 * 365;

const ROLE_LABEL = { owner: "Owner", admin: "Admin", member: "Member" };

function rememberActiveOrg(id: string): void {
  document.cookie = `${ACTIVE_ORG_COOKIE}=${id}; path=/; max-age=${ONE_YEAR}; samesite=lax`;
}

function WorkspaceMark({
  name,
  logoUrl,
  className,
}: {
  name: string;
  logoUrl: string | null;
  className?: string;
}) {
  if (logoUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={logoUrl}
        alt=""
        aria-hidden
        className={`rounded-md object-cover ${className ?? "size-8"}`}
      />
    );
  }
  return (
    <span
      aria-hidden
      className={`bg-sidebar-primary text-sidebar-primary-foreground flex shrink-0 items-center justify-center rounded-md text-sm font-semibold ${className ?? "size-8"}`}
    >
      {(name.trim()[0] ?? "?").toUpperCase()}
    </span>
  );
}

/**
 * The ONE workspace switcher (docs/WORKSPACES.md → The workspace switcher):
 * shadcn "team switcher" (SidebarMenu + DropdownMenu) at the top of the app
 * sidebar.
 *
 * - Everyone (Teams/Both): their workspaces, pending invitations, Create a
 *   workspace, and Workspace settings (Settings → Members at /workspace).
 * - Staff (any account model) also get **Find a client…** (every workspace,
 *   searchable — `staff_workspaces`), **New client workspace…**
 *   (`staff_create_workspace`) and **All {plural}**. What staff pick is the
 *   staff workspace view (`view_org`), which modules read with
 *   `useCurrentWorkspace()`; it scopes the UI only — RLS still decides.
 */
export function WorkspaceSwitcher({
  workspaces,
  activeId,
  email,
  workspaceLabel,
  pendingInvites = [],
  workspaceMode = true,
  isStaff = false,
  staffViewLogoUrl = null,
}: {
  workspaces: SwitcherWorkspace[];
  activeId: string | null;
  email: string;
  workspaceLabel: string;
  /** Invites to my email I haven't joined — "Join {name}" items. */
  pendingInvites?: { invitationId: string; orgName: string }[];
  /** Teams/Both: members create and switch workspaces. */
  workspaceMode?: boolean;
  /** Staff: the client sections (any account model). */
  isStaff?: boolean;
  /** Logo of the workspace staff are viewing (server-provided). */
  staffViewLogoUrl?: string | null;
}) {
  const router = useRouter();
  const { isMobile } = useSidebar();
  const setActive = useSetActiveOrg();
  const view = useWorkspaceView();
  const setView = useSetWorkspaceView();
  const [finding, setFinding] = useState(false);
  const [creating, setCreating] = useState(false);
  const lower = labelLower(workspaceLabel);
  const plural = labelPlural(workspaceLabel);

  // Members: their active workspace. Staff: what they're viewing (null =
  // all), which follows their own workspaces too when they pick one.
  const active = workspaces.find((w) => w.id === activeId) ?? null;
  const viewedMine = workspaces.find((w) => w.id === view.orgId) ?? null;
  const current = isStaff
    ? view.orgId
      ? {
          id: view.orgId,
          name: view.name ?? "",
          logoUrl: viewedMine?.logoUrl ?? staffViewLogoUrl,
          subtitle: viewedMine
            ? ROLE_LABEL[viewedMine.role]
            : "Viewing as staff",
        }
      : null
    : active
      ? {
          id: active.id,
          name: active.name,
          logoUrl: active.logoUrl,
          subtitle: ROLE_LABEL[active.role],
        }
      : null;

  async function switchTo(id: string, name?: string) {
    if (!isStaff && id === activeId) return;
    try {
      await setActive.mutateAsync(id);
    } catch {
      toast.error(`Couldn't switch ${lower}. Please try again.`);
      return;
    }
    rememberActiveOrg(id);
    if (isStaff) {
      await viewClient(id, name);
      return;
    }
    router.refresh();
  }

  async function viewClient(id: string | null, name?: string) {
    try {
      await setView(id, name);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't switch.");
    }
  }

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton
              size="lg"
              className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
              aria-label={`Switch ${lower}`}
              data-slot="workspace-switcher"
            >
              {current ? (
                <WorkspaceMark name={current.name} logoUrl={current.logoUrl} />
              ) : isStaff ? (
                <span
                  aria-hidden
                  className="bg-sidebar-accent text-sidebar-accent-foreground flex size-8 shrink-0 items-center justify-center rounded-md"
                >
                  <Layers className="size-4" />
                </span>
              ) : (
                <WorkspaceMark name={email} logoUrl={null} />
              )}
              <div className="grid flex-1 text-left text-sm leading-tight">
                <span className="truncate font-medium">
                  {current?.name ??
                    (isStaff ? `All ${labelLower(plural)}` : "Personal")}
                </span>
                <span className="text-muted-foreground truncate text-xs">
                  {current?.subtitle ?? email}
                </span>
              </div>
              <ChevronsUpDown className="ml-auto size-4" />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            className="w-(--radix-dropdown-menu-trigger-width) min-w-56 rounded-lg"
            align="start"
            side={isMobile ? "bottom" : "right"}
            sideOffset={4}
          >
            <DropdownMenuLabel className="text-muted-foreground truncate font-mono text-xs uppercase">
              {email}
            </DropdownMenuLabel>
            {workspaces.map((w) => {
              const selected = isStaff
                ? view.orgId === w.id
                : w.id === activeId;
              return (
                <DropdownMenuItem
                  key={w.id}
                  className="gap-2 p-2"
                  onSelect={() => void switchTo(w.id, w.name)}
                >
                  <WorkspaceMark
                    name={w.name}
                    logoUrl={w.logoUrl}
                    className="size-6"
                  />
                  <span className="truncate">{w.name}</span>
                  {selected ? (
                    <Check className="ml-auto size-4" aria-label="Active" />
                  ) : null}
                </DropdownMenuItem>
              );
            })}
            {pendingInvites.length > 0 ? (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuLabel className="text-muted-foreground text-xs">
                  Invitations
                </DropdownMenuLabel>
                {pendingInvites.map((invite) => (
                  <DropdownMenuItem
                    key={invite.invitationId}
                    className="gap-2 p-2"
                    asChild
                  >
                    <a href="/onboarding/invites">
                      <Mail className="size-4" />
                      <span className="truncate">Join {invite.orgName}</span>
                    </a>
                  </DropdownMenuItem>
                ))}
              </>
            ) : null}
            {isStaff ? (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuLabel className="text-muted-foreground text-xs">
                  Staff
                </DropdownMenuLabel>
                {view.orgId && !viewedMine ? (
                  <DropdownMenuItem className="gap-2 p-2" disabled>
                    <Eye className="size-4" />
                    <span className="truncate">Viewing {view.name}</span>
                  </DropdownMenuItem>
                ) : null}
                <DropdownMenuItem
                  className="gap-2 p-2"
                  onSelect={() => setFinding(true)}
                >
                  <Search className="size-4" />
                  Find {labelWithArticle(lower)}…
                </DropdownMenuItem>
                <DropdownMenuItem
                  className="gap-2 p-2"
                  onSelect={() => setCreating(true)}
                >
                  <Plus className="size-4" />
                  New client {lower}…
                </DropdownMenuItem>
                <DropdownMenuItem
                  className="gap-2 p-2"
                  onSelect={() => void viewClient(null)}
                >
                  <Layers className="size-4" />
                  All {labelLower(plural)}
                  {view.orgId === null ? (
                    <Check className="ml-auto size-4" aria-label="Active" />
                  ) : null}
                </DropdownMenuItem>
              </>
            ) : null}
            {workspaceMode || current ? <DropdownMenuSeparator /> : null}
            {workspaceMode ? (
              <DropdownMenuItem className="gap-2 p-2" asChild>
                <a href="/onboarding/workspace">
                  <Plus className="size-4" />
                  Create {labelWithArticle(lower)}
                </a>
              </DropdownMenuItem>
            ) : null}
            {current ? (
              <DropdownMenuItem className="gap-2 p-2" asChild>
                <a href="/workspace">
                  <Settings className="size-4" />
                  {workspaceLabel} settings
                </a>
              </DropdownMenuItem>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
        {isStaff ? (
          <>
            <FindWorkspaceDialog
              open={finding}
              onOpenChange={setFinding}
              workspaceLabel={workspaceLabel}
              selectedId={view.orgId}
              onPick={(id, name) => {
                setFinding(false);
                void viewClient(id, name);
              }}
            />
            <NewClientWorkspaceDialog
              open={creating}
              onOpenChange={setCreating}
              workspaceLabel={workspaceLabel}
              onCreated={async (id) => {
                setCreating(false);
                await viewClient(id);
                router.push("/workspace");
              }}
            />
          </>
        ) : null}
      </SidebarMenuItem>
    </SidebarMenu>
  );
}

/** Staff: search every workspace and view one (`staff_workspaces`). */
function FindWorkspaceDialog({
  open,
  onOpenChange,
  workspaceLabel,
  selectedId,
  onPick,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workspaceLabel: string;
  selectedId: string | null;
  onPick: (id: string, name: string) => void;
}) {
  const [q, setQ] = useState("");
  const { data, isLoading, isError } = useStaffWorkspaces(q.trim(), {
    enabled: open,
  });
  const plural = labelLower(labelPlural(workspaceLabel));
  return (
    <CommandDialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) setQ("");
      }}
      title={`Find ${labelWithArticle(labelLower(workspaceLabel))}`}
      description={`Search every ${labelLower(workspaceLabel)} by name or URL.`}
    >
      <CommandInput
        placeholder={`Search ${plural}…`}
        value={q}
        onValueChange={setQ}
      />
      <CommandList>
        {isLoading ? (
          <div className="text-muted-foreground px-3 py-4 text-sm">
            Loading…
          </div>
        ) : isError ? (
          <div className="text-destructive px-3 py-4 text-sm">
            Couldn't load {plural}.
          </div>
        ) : (
          <>
            <CommandEmpty>No {plural} found.</CommandEmpty>
            <CommandGroup>
              {(data ?? []).map((w) => (
                <CommandItem
                  key={w.id}
                  value={`${w.name} ${w.slug} ${w.id}`}
                  onSelect={() => onPick(w.id, w.name)}
                  className="gap-3"
                >
                  <WorkspaceMark
                    name={w.name}
                    logoUrl={w.logoUrl}
                    className="size-6"
                  />
                  <div className="flex min-w-0 flex-col">
                    <span className="truncate text-sm font-medium">
                      {w.name}
                    </span>
                    <span className="text-muted-foreground truncate text-xs tabular-nums">
                      {w.slug} · {w.memberCount}{" "}
                      {w.memberCount === 1 ? "member" : "members"}
                    </span>
                  </div>
                  {selectedId === w.id ? <Check className="ml-auto" /> : null}
                </CommandItem>
              ))}
            </CommandGroup>
          </>
        )}
      </CommandList>
    </CommandDialog>
  );
}

/**
 * Staff: set a workspace up for a client (`staff_create_workspace`). It has
 * no owner and staff don't join it; Members (opened next) invites people.
 */
function NewClientWorkspaceDialog({
  open,
  onOpenChange,
  workspaceLabel,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workspaceLabel: string;
  onCreated: (id: string) => Promise<void>;
}) {
  const create = useStaffCreateWorkspace();
  const [name, setName] = useState("");
  const lower = labelLower(workspaceLabel);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    try {
      const org = await create.mutateAsync({ name });
      setName("");
      toast.success(`${org.name} is ready. Invite its people next.`);
      await onCreated(org.id);
    } catch (error) {
      toast.error(
        workspaceErrorMessage(error as { message?: string }, workspaceLabel),
      );
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={(e) => void onSubmit(e)}>
          <DialogHeader>
            <DialogTitle>New client {lower}</DialogTitle>
            <DialogDescription>
              Set up a {lower} for a client before anyone from it has an
              account. You won’t be a member; invite its people next and pick
              who owns it.
            </DialogDescription>
          </DialogHeader>
          <Field className="my-4">
            <FieldLabel htmlFor="new-client-workspace-name">Name</FieldLabel>
            <Input
              id="new-client-workspace-name"
              value={name}
              maxLength={64}
              placeholder="Acme, Inc."
              onChange={(e) => setName(e.target.value)}
              autoFocus
            />
            <FieldDescription>Its URL is made from the name.</FieldDescription>
          </Field>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="secondary">
                Cancel
              </Button>
            </DialogClose>
            <Button
              type="submit"
              disabled={name.trim().length === 0 || create.isPending}
            >
              {create.isPending ? <Spinner /> : null}
              Create {lower}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
