import type { SupabaseClient } from "@supabase/supabase-js";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useCrmDb, useUserId } from "./use-crm";

/**
 * Partners (CRM 1.7, kit ≥ 2.16 — docs/PARTNERS.md). A partner company is
 * an Account whose workspace is a partner company; staff assign accounts and
 * contacts to it; its Partner users reach exactly those records. Every call
 * here runs as the signed-in person: the database decides who may do what.
 */

const keys = {
  all: ["crm", "partners"] as const,
  info: ["crm", "partners", "info"] as const,
  companies: ["crm", "partners", "companies"] as const,
  assignments: (by: string, id: string) =>
    ["crm", "partners", "assignments", by, id] as const,
  orgAssignments: (org: string) =>
    ["crm", "partners", "org-assignments", org] as const,
  limits: (org: string) => ["crm", "partners", "limits", org] as const,
  team: (org: string) => ["crm", "partners", "team", org] as const,
  invites: (org: string) => ["crm", "partners", "invites", org] as const,
};

function useDb(): SupabaseClient {
  return useCrmDb();
}

async function rpc<T>(
  db: SupabaseClient,
  fn: string,
  args: Record<string, unknown> = {},
): Promise<T> {
  const res = (await db.rpc(fn, args)) as {
    data: unknown;
    error: { message: string } | null;
  };
  if (res.error) throw new Error(res.error.message);
  return res.data as T;
}

async function rows<T>(
  q: PromiseLike<{ data: unknown; error: { message: string } | null }>,
): Promise<T[]> {
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (data ?? []) as T[];
}

export interface PartnersInfo {
  /** Partners are on (CRM settings → Partners). */
  enabled: boolean;
  /** Staff who manage partners (partners.manage) in the company CRM. */
  canManage: boolean;
  /** The partner company whose records the caller works on, if any. */
  partnerOrgId: string | null;
  /** True for staff previewing a partner company. */
  preview: boolean;
  /** The caller is a Partner user. */
  isPartner: boolean;
  /** The caller owns their partner company (the Partner owner). */
  isOwner: boolean;
}

export function usePartnersInfo() {
  const db = useDb();
  const userId = useUserId();
  return useQuery({
    queryKey: [...keys.info, userId],
    enabled: !!userId,
    staleTime: 60_000,
    queryFn: async (): Promise<PartnersInfo> => {
      const [enabled, canManage, scope] = await Promise.all([
        rpc<boolean>(db, "mod_crm_partners_enabled").catch(() => false),
        rpc<boolean>(db, "mod_crm_can_manage_partners").catch(() => false),
        rpc<{ partner_org_id: string | null; preview: boolean } | null>(
          db,
          "mod_crm_partner_scope",
        ).catch(() => null),
      ]);
      const org = scope?.partner_org_id ?? null;
      const preview = Boolean(scope?.preview);
      const isOwner =
        org && !preview
          ? await rpc<boolean>(db, "is_partner_owner", { _org: org }).catch(
              () => false,
            )
          : false;
      return {
        enabled: Boolean(enabled),
        canManage: Boolean(canManage),
        partnerOrgId: org,
        preview,
        isPartner: Boolean(org) && !preview,
        isOwner,
      };
    },
  });
}

/** CRM settings → Partners on/off (CRM admins). */
export function useSetPartnersEnabled() {
  const db = useDb();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (on: boolean) =>
      rpc<boolean>(db, "mod_crm_set_partners_enabled", { _on: on }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.all }),
  });
}

export interface PartnerCompany {
  id: string;
  name: string;
  slug: string;
  default_role: string | null;
  members: number;
  /** The CRM Account that is this partner company. */
  account_id: string | null;
}

/** Partner companies (staff who manage partners: all; partners: their own). */
export function usePartnerCompanies(enabled = true) {
  const db = useDb();
  return useQuery({
    queryKey: keys.companies,
    enabled,
    queryFn: async (): Promise<PartnerCompany[]> => {
      const list = await rpc<Omit<PartnerCompany, "account_id">[]>(
        db,
        "partner_workspaces",
      );
      if (list.length === 0) return [];
      const accounts = await rows<{ id: string; linked_org_id: string }>(
        db
          .from("mod_crm_accounts")
          .select("id, linked_org_id")
          .in(
            "linked_org_id",
            list.map((c) => c.id),
          ),
      ).catch(() => []);
      const byOrg = new Map(accounts.map((a) => [a.linked_org_id, a.id]));
      return list.map((c) => ({ ...c, account_id: byOrg.get(c.id) ?? null }));
    },
  });
}

/** Make an Account a partner company (creates its workspace if needed). */
export function useMakePartner() {
  const db = useDb();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { accountId: string; defaultRole?: string }) =>
      rpc<string>(db, "mod_crm_make_partner", {
        _account: v.accountId,
        _default_role: v.defaultRole ?? "partner",
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.all }),
  });
}

export function useUnmakePartner() {
  const db = useDb();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (accountId: string) =>
      rpc<null>(db, "mod_crm_unmake_partner", { _account: accountId }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.all }),
  });
}

export interface Assignment {
  id: string;
  partner_org_id: string;
  account_id: string | null;
  contact_id: string | null;
  created_at: string;
}

/** The partner companies a record is assigned to. */
export function useRecordAssignments(
  by: "account" | "contact",
  id: string | null,
) {
  const db = useDb();
  return useQuery({
    queryKey: keys.assignments(by, id ?? ""),
    enabled: !!id,
    queryFn: () =>
      rows<Assignment>(
        db
          .from("mod_crm_partner_assignments")
          .select("id, partner_org_id, account_id, contact_id, created_at")
          .eq(by === "account" ? "account_id" : "contact_id", id ?? ""),
      ),
  });
}

export interface NamedAssignment extends Assignment {
  name: string;
  subtitle: string | null;
}

/** A partner company's assigned accounts and contacts, with names. */
export function usePartnerAssignments(org: string | null) {
  const db = useDb();
  return useQuery({
    queryKey: keys.orgAssignments(org ?? ""),
    enabled: !!org,
    queryFn: async (): Promise<NamedAssignment[]> => {
      const list = await rows<Assignment>(
        db
          .from("mod_crm_partner_assignments")
          .select("id, partner_org_id, account_id, contact_id, created_at")
          .eq("partner_org_id", org ?? "")
          .order("created_at"),
      );
      const accountIds = list.flatMap((a) =>
        a.account_id ? [a.account_id] : [],
      );
      const contactIds = list.flatMap((a) =>
        a.contact_id ? [a.contact_id] : [],
      );
      const [accounts, contacts] = await Promise.all([
        accountIds.length
          ? rows<{ id: string; name: string; industry: string | null }>(
              db
                .from("mod_crm_accounts")
                .select("id, name, industry")
                .in("id", accountIds),
            )
          : Promise.resolve([]),
        contactIds.length
          ? rows<{
              id: string;
              first_name: string | null;
              last_name: string | null;
              email: string | null;
            }>(
              db
                .from("mod_crm_contacts")
                .select("id, first_name, last_name, email")
                .in("id", contactIds),
            )
          : Promise.resolve([]),
      ]);
      const acc = new Map(accounts.map((a) => [a.id, a]));
      const con = new Map(contacts.map((c) => [c.id, c]));
      return list.map((a) => {
        if (a.account_id) {
          const row = acc.get(a.account_id);
          return {
            ...a,
            name: row?.name ?? "Account",
            subtitle: row?.industry ?? null,
          };
        }
        const row = con.get(a.contact_id ?? "");
        return {
          ...a,
          name:
            [row?.first_name, row?.last_name].filter(Boolean).join(" ") ||
            "Contact",
          subtitle: row?.email ?? null,
        };
      });
    },
  });
}

export function useAssignPartner() {
  const db = useDb();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { org: string; accountId?: string; contactId?: string }) =>
      rpc<string>(db, "mod_crm_assign_partner", {
        _partner_org: v.org,
        _account: v.accountId ?? null,
        _contact: v.contactId ?? null,
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.all }),
  });
}

export function useUnassignPartner() {
  const db = useDb();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { org: string; accountId?: string; contactId?: string }) =>
      rpc<null>(db, "mod_crm_unassign_partner", {
        _partner_org: v.org,
        _account: v.accountId ?? null,
        _contact: v.contactId ?? null,
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.all }),
  });
}

export interface MemberLimit {
  user_id: string;
  account_id: string | null;
  contact_id: string | null;
}

/** Each manager's narrowed set (none = the whole company set). */
export function useMemberLimits(org: string | null) {
  const db = useDb();
  return useQuery({
    queryKey: keys.limits(org ?? ""),
    enabled: !!org,
    queryFn: () =>
      rows<MemberLimit>(
        db
          .from("mod_crm_partner_member_limits")
          .select("user_id, account_id, contact_id")
          .eq("partner_org_id", org ?? ""),
      ),
  });
}

export function useSetMemberLimits() {
  const db = useDb();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: {
      org: string;
      userId: string;
      accounts: string[];
      contacts: string[];
    }) =>
      rpc<null>(db, "mod_crm_set_partner_member_limits", {
        _partner_org: v.org,
        _user: v.userId,
        _accounts: v.accounts,
        _contacts: v.contacts,
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.all }),
  });
}

export interface TeamMember {
  user_id: string;
  display_name: string | null;
  email: string | null;
  role: "owner" | "admin" | "member";
  is_you: boolean;
}

export interface PendingInvite {
  id: string;
  email: string;
  role: string;
  status: string;
  expires_at: string | null;
}

/** The partner company's people (the Partner owner and staff). */
export function usePartnerTeam(org: string | null, enabled = true) {
  const db = useDb();
  return useQuery({
    queryKey: keys.team(org ?? ""),
    enabled: !!org && enabled,
    queryFn: () => rpc<TeamMember[]>(db, "workspace_members", { _org: org }),
  });
}

export function usePartnerInvites(org: string | null, enabled = true) {
  const db = useDb();
  return useQuery({
    queryKey: keys.invites(org ?? ""),
    enabled: !!org && enabled,
    queryFn: () =>
      rpc<PendingInvite[]>(db, "workspace_invitations", { _org: org }),
  });
}

/**
 * Invite people to a partner company through the kit's workspace invites
 * (POST /api/workspaces/:id/invitations): the Partner owner invites
 * managers; staff invite the owner. Returns per-email results.
 */
export function useInviteToPartner() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: {
      org: string;
      emails: string[];
      role: "owner" | "member";
    }) => {
      const res = await fetch(`/api/workspaces/${v.org}/invitations`, {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ emails: v.emails, role: v.role }),
      });
      const json = (await res.json().catch(() => null)) as {
        error?: string;
        results?: { email: string; status: string; link?: string }[];
      } | null;
      if (!res.ok) throw new Error(json?.error ?? "Couldn't send the invite.");
      return json?.results ?? [];
    },
    onSuccess: (_d, v) => {
      void qc.invalidateQueries({ queryKey: keys.invites(v.org) });
      void qc.invalidateQueries({ queryKey: keys.team(v.org) });
    },
  });
}

export function useRemovePartnerMember() {
  const db = useDb();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { org: string; userId: string }) =>
      rpc<null>(db, "remove_workspace_member", {
        _org: v.org,
        _user: v.userId,
      }),
    onSuccess: (_d, v) => qc.invalidateQueries({ queryKey: keys.team(v.org) }),
  });
}

export function useRevokePartnerInvite() {
  const db = useDb();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { org: string; id: string }) =>
      rpc<null>(db, "revoke_invitation", { _invitation_id: v.id }),
    onSuccess: (_d, v) =>
      qc.invalidateQueries({ queryKey: keys.invites(v.org) }),
  });
}
