import "server-only";

import type { User } from "@supabase/supabase-js";

import type { AppSupabaseClient } from "@acme/api";
import type {
  PostAuthInput,
  PostAuthMembership,
  PostSignInResult,
} from "@acme/app";
import {
  activeOnboardingSteps,
  defaultWorkspaceName,
  isWorkspaceMode,
  nextSignupStep,
  readSignupIntent,
  resolvePostAuthDestination,
  SIGNUP_STEP_PATHS,
} from "@acme/app";

import { reconcileAnonByEmail } from "~/lib/auth/merge-anon";
import { ensureBillingTags, ensureCmsUser } from "~/lib/cms/mirror-user";
import { getPayloadClient } from "~/lib/cms/payload-client";
import { isCmsSeeded } from "~/lib/cms/seed-status";
import { ensureDbProvisioned } from "~/lib/db/bootstrap-runner";
import { acceptSiteInvite } from "~/lib/invites/site-invite";
import { billingServices } from "~/lib/mod/billing";
import { getAuthSettings } from "~/lib/payload";
import { createAdminClient } from "~/lib/supabase/admin";

export type PostSignInOutcome =
  | ({ ready: true } & PostSignInResult)
  /** The database isn't provisioned yet: ask again shortly. */
  | { ready: false };

/**
 * Everything that happens right after someone signs in, for both apps: the
 * website's `/welcome` and the native app's `POST /api/auth/post-sign-in`.
 * Mirrors the person into the CMS, reconciles an anonymous purchase, accepts
 * their invite, places them in a workspace, and decides where they go
 * (`resolvePostAuthDestination`, docs/WORKSPACES.md → Routing). Idempotent.
 *
 * `supabase` is the person's own RLS client and `user` a permanent
 * (not anonymous) account.
 */
export async function runPostSignIn({
  supabase,
  user,
  requestToken,
}: {
  supabase: AppSupabaseClient;
  user: User;
  /** An invite or join-link token carried through sign-in. */
  requestToken: PostAuthInput["token"];
}): Promise<PostSignInOutcome> {
  // A brand-new deploy can reach here BEFORE the runtime DB bootstrap has
  // managed to provision the database (a just-created Supabase project may
  // reject the boot-time connection attempts). This is the founder's first
  // navigation after sign-up — exactly the moment provisioning must exist —
  // so retry it now (single-flight + cooldown; a healthy instance returns
  // immediately). Best-effort: the profiles probe below decides what renders.
  try {
    await ensureDbProvisioned();
  } catch (error) {
    console.warn("[welcome] provisioning retry failed", error);
  }

  // Mirror the user into the Payload Users collection (all users) and ensure a
  // default "Free" tag. Best-effort — never blocks the redirect.
  await ensureCmsUser({
    id: user.id,
    email: user.email,
    name:
      (user.user_metadata.display_name as string | undefined) ??
      (user.user_metadata.name as string | undefined),
    metadata: user.user_metadata,
  });
  await ensureBillingTags(user.id);

  // Reconciliation safety net: a paid anonymous buyer who never confirmed and
  // then signed up fresh would otherwise strand their subscription on the dead
  // anon account. If this (now permanent) user hasn't transacted yet, merge any
  // orphaned anonymous users that carry their email. Cheap guard avoids the
  // listUsers scan for accounts that already have billing. Best-effort.
  if (user.email) {
    try {
      const billing = await billingServices();
      if (billing && !(await billing.hasBillingRecord({ userId: user.id }))) {
        await reconcileAnonByEmail(createAdminClient(), user.id, user.email);
      }
    } catch (e) {
      console.warn("[welcome] anon reconciliation failed", e);
    }
  }

  // maybeSingle: zero rows is NOT an error (a missing profile row just routes
  // to /a) — but a query failure (e.g. the profiles table doesn't exist
  // because the runtime DB bootstrap failed) must NOT silently misroute the
  // founder; surface it instead.
  const { data: profile, error } = await supabase
    .from("profiles")
    .select(
      "is_staff, is_anonymous, last_org_id, first_name, last_name, signup_completed_at, phone_verified_at, phone_skipped_at",
    )
    .eq("id", user.id)
    .maybeSingle();

  if (error) {
    console.error(
      "[welcome] profiles lookup failed — database likely not provisioned",
      error,
    );
    // Auto-refreshing holding page: each refresh re-enters this handler, whose
    // `ensureDbProvisioned` keeps retrying until the database comes up — the
    // founder's first sign-in completes on its own instead of dead-ending.
    return { ready: false };
  }

  // Finish sign-up first (docs/AUTH.md → Names and the steps after sign-up).
  // The invite waits: the step comes back here with the same token.
  const settings = await getAuthSettings();
  const signupStep = nextSignupStep(profile, settings);
  if (signupStep) {
    const token = requestToken
      ? `?${requestToken.kind}=${encodeURIComponent(requestToken.value)}`
      : "";
    return {
      ready: true,
      path: SIGNUP_STEP_PATHS[signupStep] + token,
      reason: "signup-step",
    };
  }
  let signupCompleted = false;
  if (profile && !profile.signup_completed_at) {
    // Server-only column. A miss is retried on the next sign-in.
    const { data: marked, error: completeError } = await createAdminClient()
      .from("profiles")
      .update({ signup_completed_at: new Date().toISOString() })
      .eq("id", user.id)
      .is("signup_completed_at", null)
      .select("id");
    // Only the call that marked it says so, so "All set" shows once.
    signupCompleted = !profile.is_staff && Boolean(marked?.length);
    if (completeError) {
      console.warn("[welcome] marking sign-up complete failed", completeError);
    }
  }

  const isStaff = profile?.is_staff ?? false;

  // Staff: only the very first staff login should see the seed screen. If the
  // CMS is already seeded, skip /cms-setup entirely. If the seeded check fails
  // (CMS unconfigured, DB unreachable), fall back to /cms-setup — it surfaces
  // a structured, founder-readable error instead of /admin's opaque digest,
  // and its seed POST is idempotent so a stale routing can never double-seed.
  let cmsSeeded: boolean | null = null;
  if (isStaff) {
    try {
      const payload = await getPayloadClient();
      cmsSeeded = await isCmsSeeded(payload);
    } catch (error) {
      console.warn(
        "[welcome] CMS seeded check failed — routing to /cms-setup",
        error,
      );
    }
  }

  // Workspace inputs are only read in Teams/Both mode, so consumer sign-ins do
  // exactly the same queries as before.
  const workspaceMode = !isStaff && isWorkspaceMode(settings);
  const memberships: PostAuthMembership[] = [];
  const ownedOrgs = new Set<string>();
  if (workspaceMode) {
    const { data: rows, error: membershipsError } = await supabase
      .from("memberships")
      .select(
        "org_id, role, onboarding_step, onboarding_completed_at, organizations(owner_id)",
      )
      .eq("user_id", user.id)
      .order("created_at", { ascending: true });
    if (membershipsError) {
      console.warn("[welcome] memberships lookup failed", membershipsError);
    }
    for (const row of rows ?? []) {
      memberships.push({
        orgId: row.org_id,
        role: row.role as "owner" | "admin" | "member",
        onboardingStep: row.onboarding_step,
        onboardingCompletedAt: row.onboarding_completed_at,
      });
      if (row.organizations.owner_id === user.id) ownedOrgs.add(row.org_id);
    }
  }

  let pendingInvites = 0;
  if (workspaceMode && memberships.length === 0) {
    const { data: pending } = await supabase.rpc("my_pending_invitations");
    pendingInvites = pending?.length ?? 0;
  }

  // Site invites (/admin → Users, lib/invites/site-invite.ts) share the
  // /invite/{token} URL and the pending-token cookie with workspace invites.
  // Accept one here in every account model; it's not a workspace token.
  let isSiteInvite = false;
  if (requestToken?.kind === "invite") {
    try {
      ({ isSiteInvite } = await acceptSiteInvite(requestToken.value, user.id));
    } catch (e) {
      console.warn("[welcome] site invite acceptance failed", e);
    }
  }

  // Invite links obey the founder's Account model → allowInviteLinks switch.
  let token = workspaceMode && !isSiteInvite ? requestToken : null;
  if (token?.kind === "join" && !settings.allowInviteLinks) token = null;

  const input: PostAuthInput = {
    accountModel: settings.accountModel,
    isStaff,
    isAnonymous: user.is_anonymous ?? false,
    cmsSeeded,
    token,
    memberships,
    lastOrgId: profile?.last_org_id ?? null,
    pendingInvites,
    hybridChoice: readSignupIntent(user.user_metadata),
    // docs/WORKSPACES.md → A workspace for everyone.
    autoWorkspace: {
      acceptInvites: settings.autoAcceptInvites,
      create: settings.workspaceOnSignup === "auto",
    },
    stepsFor: (m) =>
      activeOnboardingSteps(settings, {
        isAdmin: m.role !== "member",
        isInvitee: !ownedOrgs.has(m.orgId),
      }),
  };

  let destination = resolvePostAuthDestination(input);

  if (destination.kind === "accept-token") {
    const rpc =
      destination.tokenKind === "invite"
        ? supabase.rpc("accept_invitation", { _token: destination.token })
        : supabase.rpc("join_workspace_by_link", { _token: destination.token });
    const { data: org, error: acceptError } = await rpc;
    if (acceptError) {
      // The invite/join page explains what went wrong (InviteProblem:
      // expired, revoked, used, wrong account, disabled link).
      console.warn("[welcome] token acceptance failed", acceptError.message);
      const page = destination.tokenKind === "invite" ? "invite" : "join";
      return {
        ready: true,
        path: `/${page}/${encodeURIComponent(destination.token)}?error=${encodeURIComponent(acceptError.message)}`,
        reason: "token-failed",
        signupCompleted,
      };
    } else {
      // Joined: an invitee walks the invitee steps for that workspace (the
      // stepsFor callback treats any workspace they don't own as invitee).
      const joined: PostAuthMembership = {
        orgId: org.id,
        role: "member",
        onboardingStep: null,
        onboardingCompletedAt: null,
      };
      destination = resolvePostAuthDestination({
        ...input,
        token: null,
        memberships: [joined, ...memberships.filter((m) => m.orgId !== org.id)],
        lastOrgId: org.id,
      });
    }
  }

  if (destination.kind === "ensure-workspace") {
    const meta = user.user_metadata as { display_name?: unknown } | undefined;
    const { data: rows, error: ensureError } = await supabase.rpc(
      "ensure_my_workspace",
      {
        _accept_invites: destination.acceptInvites,
        _join_by_domain: destination.joinByDomain,
        _create: destination.create,
        _name: defaultWorkspaceName(
          user.email,
          typeof meta?.display_name === "string" ? meta.display_name : null,
          settings.workspaceLabel,
        ),
      },
    );
    if (ensureError) {
      console.warn("[welcome] ensure_my_workspace failed", ensureError.message);
    }
    const placed = rows?.[0];
    if (placed?.org_id) {
      // A new workspace of their own walks the owner steps; an accepted
      // invite or a domain join walks the invitee steps.
      const created = placed.outcome === "created";
      if (created) ownedOrgs.add(placed.org_id);
      const joined: PostAuthMembership = {
        orgId: placed.org_id,
        role: created ? "owner" : "member",
        onboardingStep: null,
        onboardingCompletedAt: null,
      };
      destination = resolvePostAuthDestination({
        ...input,
        memberships: [joined],
        lastOrgId: placed.org_id,
      });
    } else {
      destination = resolvePostAuthDestination({ ...input, ensureTried: true });
    }
  }

  return destination.kind === "redirect"
    ? {
        ready: true,
        path: destination.path,
        reason: destination.reason,
        signupCompleted,
      }
    : { ready: true, path: "/a", reason: "workspace-home", signupCompleted };
}
