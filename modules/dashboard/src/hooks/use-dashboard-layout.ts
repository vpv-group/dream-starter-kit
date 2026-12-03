"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import type { Json } from "@acme/api";
import { useSession, useSupabase } from "@acme/api";

import type { DashboardLayout } from "../layout";

const layoutKey = (userId: string | undefined, orgId: string | null) =>
  ["mod-dashboard", "layout", userId ?? null, orgId] as const;
const defaultKey = ["mod-dashboard", "default"] as const;

/**
 * The person's saved layout for one workspace (null: Personal / no
 * workspace). `data` is the stored JSON, or null when they haven't
 * customized this workspace's dashboard. RLS: own rows only.
 */
export function useSavedLayout(orgId: string | null) {
  const supabase = useSupabase();
  const { user } = useSession();
  return useQuery({
    queryKey: layoutKey(user?.id, orgId),
    enabled: !!user && !user.is_anonymous,
    queryFn: async () => {
      const q = supabase.from("mod_dashboard_layouts").select("layout");
      const { data, error } = await (
        orgId ? q.eq("org_id", orgId) : q.is("org_id", null)
      ).maybeSingle();
      if (error) throw error;
      return data?.layout ?? null;
    },
  });
}

/** Save (upsert) or reset (delete) the person's layout for one workspace. */
export function useSaveLayout(orgId: string | null) {
  const supabase = useSupabase();
  const { user } = useSession();
  const queryClient = useQueryClient();
  const key = layoutKey(user?.id, orgId);
  return useMutation({
    mutationFn: async (layout: DashboardLayout | null) => {
      if (!user) throw new Error("Not signed in");
      if (layout === null) {
        const q = supabase.from("mod_dashboard_layouts").delete();
        const { error } = await (
          orgId ? q.eq("org_id", orgId) : q.is("org_id", null)
        ).eq("user_id", user.id);
        if (error) throw error;
        return;
      }
      const { error } = await supabase.from("mod_dashboard_layouts").upsert(
        {
          user_id: user.id,
          org_id: orgId,
          layout: layout as unknown as Json,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id,org_id" },
      );
      if (error) throw error;
    },
    onMutate: async (layout) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData(key);
      queryClient.setQueryData(key, layout);
      return { previous };
    },
    onError: (_err, _layout, ctx) => {
      queryClient.setQueryData(key, ctx?.previous ?? null);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
  });
}

/** The site-wide default staff set in /admin (null when there is none). */
export function useStaffDefaultLayout() {
  const supabase = useSupabase();
  const { user } = useSession();
  return useQuery({
    queryKey: defaultKey,
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("mod_dashboard_defaults")
        .select("layout")
        .is("org_id", null)
        .maybeSingle();
      if (error) throw error;
      return data?.layout ?? null;
    },
  });
}

/** Staff: save or clear (null) the site-wide default. RLS: staff only. */
export function useSaveStaffDefault() {
  const supabase = useSupabase();
  const { user } = useSession();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (layout: DashboardLayout | null) => {
      if (layout === null) {
        const { error } = await supabase
          .from("mod_dashboard_defaults")
          .delete()
          .is("org_id", null);
        if (error) throw error;
        return;
      }
      const { error } = await supabase.from("mod_dashboard_defaults").upsert(
        {
          org_id: null,
          layout: layout as unknown as Json,
          updated_by: user?.id ?? null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "org_id" },
      );
      if (error) throw error;
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: defaultKey }),
  });
}
