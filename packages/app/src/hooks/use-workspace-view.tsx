"use client";

import type { ReactNode } from "react";
import { createContext, useContext } from "react";
import { useQuery } from "@tanstack/react-query";

import { useSupabase } from "@acme/api";

/**
 * The current workspace (docs/WORKSPACES.md → The current workspace).
 *
 * Staff aren't members of their customers' workspaces, so the sidebar
 * switcher's Staff section lets them pick one to *scope* what they look at
 * (a module's screens filter to that workspace). It is UI scoping only: RLS
 * still decides what staff may read. For members, it is simply their active
 * workspace.
 *
 * The host provides the value (web: from the `view_org` cookie, validated on
 * the server) and the setter; modules read it with `useCurrentWorkspace()`.
 */
export interface WorkspaceView {
  /** The scoped workspace, or null for "all workspaces" / none. */
  orgId: string | null;
  /** Display name of the scoped workspace (null when unscoped). */
  name: string | null;
  /** True when a staff user picked this scope (not their own membership). */
  isStaffView: boolean;
  /**
   * Kit ≥ 2.12, web: staff are previewing this workspace as its members see
   * it (the header's Account switcher). Show the member-facing screens for
   * `orgId`, read-only. In SQL, `public.staff_member_preview_org()` gives the
   * same workspace for the session. Always false for members and on native.
   */
  previewAsMember?: boolean;
}

/**
 * Change the scope. `name` (when the caller knows it) lets the host show the
 * new scope at once, before the server confirms it. `preview: true` (staff,
 * with a workspace) previews it as its members see it; any other change ends
 * a preview.
 */
export type SetWorkspaceView = (
  orgId: string | null,
  name?: string,
  opts?: { preview?: boolean },
) => Promise<void>;

interface WorkspaceViewContextValue extends WorkspaceView {
  setView: SetWorkspaceView;
}

const UNSCOPED: WorkspaceViewContextValue = {
  orgId: null,
  name: null,
  isStaffView: false,
  previewAsMember: false,
  setView: () => Promise.resolve(),
};

const WorkspaceViewContext = createContext<WorkspaceViewContextValue>(UNSCOPED);

export function WorkspaceViewProvider({
  value,
  setView,
  children,
}: {
  value: WorkspaceView;
  setView: SetWorkspaceView;
  children: ReactNode;
}) {
  return (
    <WorkspaceViewContext.Provider value={{ ...value, setView }}>
      {children}
    </WorkspaceViewContext.Provider>
  );
}

/** The current workspace scope. Unscoped (orgId null) outside a provider. */
export function useWorkspaceView(): WorkspaceView {
  const { orgId, name, isStaffView, previewAsMember } =
    useContext(WorkspaceViewContext);
  return {
    orgId,
    name,
    isStaffView,
    previewAsMember: previewAsMember ?? false,
  };
}

/**
 * The workspace the current screen is about (kit ≥ 2.11): for staff, the one
 * they picked in the sidebar switcher (`orgId` null = all workspaces); for
 * everyone else, their active workspace. Same value as `useWorkspaceView()`
 * — this is the name modules should use. UI scoping only: RLS decides what
 * anyone may read.
 */
export function useCurrentWorkspace(): WorkspaceView {
  return useWorkspaceView();
}

/** Change the scope (staff). Pass null for "all workspaces". */
export function useSetWorkspaceView(): SetWorkspaceView {
  return useContext(WorkspaceViewContext).setView;
}

/** A workspace as staff see it in the switcher. */
export interface StaffWorkspace {
  id: string;
  name: string;
  slug: string;
  logoUrl: string | null;
  memberCount: number;
}

export const staffWorkspacesKey = (q: string) =>
  ["staff-workspaces", q] as const;

/**
 * Every workspace, for staff (the `staff_workspaces` RPC refuses anyone
 * else). Searchable; capped at `limit`.
 */
export function useStaffWorkspaces(
  q: string,
  { enabled = true, limit = 50 }: { enabled?: boolean; limit?: number } = {},
) {
  const supabase = useSupabase();
  return useQuery({
    queryKey: [...staffWorkspacesKey(q), limit],
    enabled,
    staleTime: 30_000,
    queryFn: async (): Promise<StaffWorkspace[]> => {
      const { data, error } = await supabase.rpc("staff_workspaces", {
        _q: q || undefined,
        _limit: limit,
      });
      if (error) throw error;
      return data.map((row) => ({
        id: row.id,
        name: row.name,
        slug: row.slug,
        logoUrl: row.logo_url,
        memberCount: row.member_count,
      }));
    },
  });
}

/**
 * Partner companies (Roles & Permissions, docs/ROLES.md): workspaces of kind
 * 'partner' the caller may see — all of them for staff who manage partners.
 * The switcher marks them, and previewing one is a Partner preview
 * (read/write, the partner's records only). Empty on kits before 2.16.
 */
export function usePartnerWorkspaceIds({ enabled = true } = {}) {
  const supabase = useSupabase();
  return useQuery({
    queryKey: ["workspaces", "partners"],
    enabled,
    staleTime: 60_000,
    queryFn: async (): Promise<ReadonlySet<string>> => {
      const rpc = supabase.rpc.bind(supabase) as unknown as (
        fn: string,
      ) => Promise<{ data: { id: string }[] | null; error: unknown }>;
      const { data, error } = await rpc("partner_workspaces");
      if (error) return new Set();
      return new Set((data ?? []).map((r) => r.id));
    },
  });
}
