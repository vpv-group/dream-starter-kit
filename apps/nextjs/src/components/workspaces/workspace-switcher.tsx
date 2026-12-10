"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronsUpDown, Eye, Layers, Mail, Plus } from "lucide-react";

import {
  labelLower,
  labelPlural,
  labelWithArticle,
  usePartnerWorkspaceIds,
  useSetActiveOrg,
  useSetWorkspaceView,
  useStaffCreateWorkspace,
  useStaffWorkspaces,
  useWorkspaceView,
  workspaceErrorMessage,
} from "@acme/app";
import {
  Command,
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
import { Switch } from "~/components/ui/switch";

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
 * A row's 16px icon in a 20px box, the size of a row's workspace mark, so
 * every label in the menu starts at the same x.
 */
function RowIcon({ children }: { children: React.ReactNode }) {
  return (
    <span
      aria-hidden
      className="flex size-5 shrink-0 items-center justify-center"
    >
      {children}
    </span>
  );
}

/**
 * The ONE workspace switcher (docs/WORKSPACES.md → The workspace switcher):
 * shadcn "team switcher" (SidebarMenu + DropdownMenu) at the top of the app
 * sidebar.
 *
 * - Everyone: their workspaces, pending invitations and **Create a
 *   workspace**. Members create one they own (/onboarding/workspace); staff
 *   create one with no owner that they don't join (`staff_create_workspace`).
 *   Workspace settings (/workspace) are in the user menu (nav-user.tsx).
 * - Staff (any account model) also get a search box over every workspace
 *   (`staff_workspaces`, **All {plural}** first, a few rows that scroll),
 *   and a **Staff** section at the bottom with Create a workspace and
 *   **Preview as member** (a toggle, off = staff view; docs/WORKSPACES.md →
 *   Previewing a workspace). Members get Create a workspace on its own. What staff pick is the staff workspace view
 *   (`view_org`), which modules read with `useCurrentWorkspace()`; it scopes
 *   the UI only — RLS still decides. Switching workspace keeps the preview
 *   toggle as it is.
 */
export function WorkspaceSwitcher({
  workspaces,
  activeId,
  email,
  workspaceLabel,
  pendingInvites = [],
  isStaff = false,
  staffViewLogoUrl = null,
}: {
  workspaces: SwitcherWorkspace[];
  activeId: string | null;
  email: string;
  workspaceLabel: string;
  /** Invites to my email I haven't joined — "Join {name}" items. */
  pendingInvites?: { invitationId: string; orgName: string }[];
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
  const partners = usePartnerWorkspaceIds({ enabled: isStaff });
  const viewingPartner = view.orgId ? partners.data?.has(view.orgId) : false;
  const [menuOpen, setMenuOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const lower = labelLower(workspaceLabel);
  const plural = labelPlural(workspaceLabel);

  // Members: their active workspace. Staff: what they're viewing (null =
  // all), which follows their own workspaces too when they pick one.
  const active = workspaces.find((w) => w.id === activeId) ?? null;
  // My own workspaces or invitations head the menu (none for most staff).
  const hasMine = workspaces.length > 0 || pendingInvites.length > 0;
  const viewedMine = workspaces.find((w) => w.id === view.orgId) ?? null;
  const current = isStaff
    ? view.orgId
      ? {
          id: view.orgId,
          name: view.name ?? "",
          logoUrl: viewedMine?.logoUrl ?? staffViewLogoUrl,
          subtitle: view.previewAsMember
            ? viewingPartner
              ? "Previewing as a partner"
              : "Previewing as a member"
            : viewedMine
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
      await viewClient(id, name, view.previewAsMember);
      return;
    }
    router.refresh();
  }

  async function viewClient(id: string | null, name?: string, preview = false) {
    try {
      await setView(id, name, { preview: preview && id !== null });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't switch.");
    }
  }

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        {/* Not modal: staff's Create opens a dialog from this menu, and a modal
            menu closing under a dialog can leave the page unclickable (body
            pointer-events stuck at none). */}
        <DropdownMenu modal={false} open={menuOpen} onOpenChange={setMenuOpen}>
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
            // The trigger opens and closes the menu itself. Its pointerdown is
            // never "outside": while a refresh after a pick is rendering, the
            // click that reopens the menu could otherwise also be taken as a
            // click outside, shutting the menu as it opens.
            onPointerDownOutside={(e) => {
              if (
                e.target instanceof Element &&
                e.target.closest('[data-slot="workspace-switcher"]')
              )
                e.preventDefault();
            }}
          >
            {workspaces.map((w) => {
              const selected = isStaff
                ? view.orgId === w.id
                : w.id === activeId;
              return (
                <DropdownMenuItem
                  key={w.id}
                  onSelect={() => void switchTo(w.id, w.name)}
                >
                  <WorkspaceMark
                    name={w.name}
                    logoUrl={w.logoUrl}
                    className="size-5 text-xs"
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
                {workspaces.length > 0 ? <DropdownMenuSeparator /> : null}
                <DropdownMenuLabel className="text-muted-foreground text-xs">
                  Invitations
                </DropdownMenuLabel>
                {pendingInvites.map((invite) => (
                  <DropdownMenuItem key={invite.invitationId} asChild>
                    <a href="/onboarding/invites">
                      <RowIcon>
                        <Mail />
                      </RowIcon>
                      <span className="truncate">Join {invite.orgName}</span>
                    </a>
                  </DropdownMenuItem>
                ))}
              </>
            ) : null}
            {isStaff ? (
              <>
                {hasMine ? <DropdownMenuSeparator /> : null}
                <StaffWorkspaceSearch
                  enabled={menuOpen}
                  workspaceLabel={workspaceLabel}
                  selectedId={view.orgId}
                  onPick={(id, name) => {
                    setMenuOpen(false);
                    void viewClient(id, name, view.previewAsMember);
                  }}
                />
                <DropdownMenuSeparator />
                <DropdownMenuLabel className="text-muted-foreground text-xs">
                  Staff
                </DropdownMenuLabel>
                {/* Staff set one up with no owner (they don't join it). */}
                <DropdownMenuItem onSelect={() => setCreating(true)}>
                  <RowIcon>
                    <Plus />
                  </RowIcon>
                  Create {labelWithArticle(lower)}
                </DropdownMenuItem>
                {/* Staff view by default; on, the picked workspace is seen
                    as its members see it (docs/WORKSPACES.md → Previewing
                    a workspace). Needs a workspace picked. */}
                <DropdownMenuItem
                  role="menuitemcheckbox"
                  aria-checked={view.previewAsMember}
                  disabled={!view.orgId}
                  onSelect={(e) => {
                    e.preventDefault();
                    if (view.orgId)
                      void viewClient(
                        view.orgId,
                        view.name ?? "",
                        !view.previewAsMember,
                      );
                  }}
                >
                  <RowIcon>
                    <Eye />
                  </RowIcon>
                  {viewingPartner ? "Preview as partner" : "Preview as member"}
                  <Switch
                    checked={view.previewAsMember}
                    tabIndex={-1}
                    aria-hidden
                    className="pointer-events-none ml-auto"
                  />
                </DropdownMenuItem>
              </>
            ) : (
              <>
                {/* Members make one they own. */}
                {hasMine ? <DropdownMenuSeparator /> : null}
                <DropdownMenuItem asChild>
                  <a href="/onboarding/workspace">
                    <RowIcon>
                      <Plus />
                    </RowIcon>
                    Create {labelWithArticle(lower)}
                  </a>
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
        {isStaff ? (
          <>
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

/** Workspace rows the staff search shows before it scrolls. */
const SEARCH_ROWS = 3;
/** The "All workspaces" row's value (never a workspace id). */
const ALL = "__all__";

/**
 * Staff: a shadcn combobox (Command) inside the switcher menu: **All
 * {plural}** first (until you type), then every workspace matching the
 * search (`staff_workspaces`, server-side, debounced). Shows three
 * workspaces and scrolls for the rest. Picking one views it; All views none.
 */
function StaffWorkspaceSearch({
  enabled,
  workspaceLabel,
  selectedId,
  onPick,
}: {
  enabled: boolean;
  workspaceLabel: string;
  selectedId: string | null;
  onPick: (id: string | null, name?: string) => void;
}) {
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setQuery(q.trim()), 200);
    return () => clearTimeout(t);
  }, [q]);
  const { data, isLoading, isError } = useStaffWorkspaces(query, { enabled });
  const partners = usePartnerWorkspaceIds({ enabled });
  const plural = labelLower(labelPlural(workspaceLabel));
  const showAll = q.trim() === "";
  const values = [...(showAll ? [ALL] : []), ...(data ?? []).map((w) => w.id)];
  // Results arrive after typing, so keep a row highlighted for Enter: the
  // one under the pointer/arrows while it's still listed, else the first.
  const [highlighted, setHighlighted] = useState("");
  const value = values.includes(highlighted) ? highlighted : (values[0] ?? "");
  const rows = SEARCH_ROWS + (showAll ? 1 : 0);
  return (
    <Command
      shouldFilter={false}
      value={value}
      onValueChange={setHighlighted}
      // -mx-1 -mt-1 cancel the menu's p-1: the search box spans the menu
      // edge to edge (like a shadcn combobox) and the rows line up with the
      // menu's own items.
      className="-mx-1 -mt-1 w-auto bg-transparent"
      // The menu's typeahead and arrow keys would take focus from the search
      // box; the combobox handles its own keys (Escape still closes the menu).
      onKeyDown={(e) => {
        if (e.key !== "Escape") e.stopPropagation();
      }}
    >
      <CommandInput
        placeholder={`Search ${plural}…`}
        aria-label={`Search ${plural}`}
        value={q}
        onValueChange={setQ}
      />
      <CommandList
        className="max-h-(--search-max-h) scroll-py-1"
        style={
          {
            // Each row is 2rem (shadcn's py-1.5 item), plus the group's pt-1.
            "--search-max-h": `calc(${rows} * 2rem + 0.25rem)`,
          } as React.CSSProperties
        }
      >
        {isLoading ? (
          <div className="text-muted-foreground px-2 py-2 text-sm">
            Loading…
          </div>
        ) : isError ? (
          <div className="text-destructive px-2 py-2 text-sm">
            Couldn't load {plural}.
          </div>
        ) : (
          <>
            <CommandEmpty className="py-3 text-center text-sm">
              No {plural} found.
            </CommandEmpty>
            {/* No bottom padding: the separator's my-1 is the gap below. */}
            <CommandGroup className="pb-0">
              {showAll ? (
                <CommandItem value={ALL} onSelect={() => onPick(null)}>
                  <RowIcon>
                    <Layers />
                  </RowIcon>
                  <span className="truncate">All {plural}</span>
                  {selectedId === null ? (
                    <Check className="ml-auto size-4" aria-label="Viewing" />
                  ) : null}
                </CommandItem>
              ) : null}
              {(data ?? []).map((w) => (
                <CommandItem
                  key={w.id}
                  value={w.id}
                  keywords={[w.name, w.slug]}
                  onSelect={() => onPick(w.id, w.name)}
                >
                  <WorkspaceMark
                    name={w.name}
                    logoUrl={w.logoUrl}
                    className="size-5 text-xs"
                  />
                  <span className="truncate">{w.name}</span>
                  {partners.data?.has(w.id) ? (
                    <span className="text-muted-foreground ml-1 shrink-0 text-xs">
                      Partner
                    </span>
                  ) : null}
                  {selectedId === w.id ? (
                    <Check className="ml-auto size-4" aria-label="Viewing" />
                  ) : null}
                </CommandItem>
              ))}
            </CommandGroup>
          </>
        )}
      </CommandList>
    </Command>
  );
}

/**
 * Staff's Create a workspace: set one up for a client (`staff_create_workspace`). It has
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
            <DialogTitle>Create {labelWithArticle(lower)}</DialogTitle>
            <DialogDescription>
              As staff, you set it up without joining it: it has no owner until
              you invite its people and pick who owns it.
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
