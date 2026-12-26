/**
 * Where a user goes right after proving their email (the `/welcome` decision,
 * docs/WORKSPACES.md → Routing). A PURE function: `/welcome` (web) and the
 * Expo app gather the inputs and act on the result, so both platforms route
 * identically and every branch is unit-tested.
 *
 *   staff?            → /cms-setup (first time) or /admin
 *   consumer / anon?  → /a (today's flow)
 *   invite/join token → accept it (caller runs the RPC), then onboarding
 *   has workspaces?   → resume the saved onboarding step, else /a
 *   automatic?        → ensure_my_workspace (caller runs it): accept invites,
 *                       join by company domain, or create one — then resolve
 *                       again with the result (docs/WORKSPACES.md → A
 *                       workspace for everyone)
 *   pending invites?  → "You've been invited" (PR 2)
 *   hybrid?           → ask once: For myself → /a · With my team → create
 *   business          → Name your workspace
 *
 * Staff are checked before the account model, so the founder's experience
 * never changes; `is_staff` never grants workspace rights and vice versa.
 */
import type { AccountModel } from "./auth-settings";
import type { SignupStep } from "./signup-steps";
import type { OnboardingStepDef } from "./workspaces";
import { signupStepOf } from "./signup-steps";

export type SignupIntent = "personal" | "team";

export interface PostAuthMembership {
  orgId: string;
  role: "owner" | "admin" | "member";
  onboardingStep: string | null;
  onboardingCompletedAt: string | null;
}

export interface PostAuthInput {
  accountModel: AccountModel;
  isStaff: boolean;
  isAnonymous?: boolean;
  /** Whether the CMS has been seeded; null when the check failed. */
  cmsSeeded: boolean | null;
  /** An invite (`/invite/{token}`) or join-link (`/join/{token}`) token carried through auth. */
  token: { kind: "invite" | "join"; value: string } | null;
  memberships: readonly PostAuthMembership[];
  /** profiles.last_org_id — the workspace that was last active. */
  lastOrgId: string | null;
  /** Count of my_pending_invitations() rows. */
  pendingInvites: number;
  /** Hybrid mode: the once-asked answer saved in auth user_metadata.signup_intent. */
  hybridChoice: SignupIntent | null;
  /**
   * Ordered onboarding steps for a membership (see activeOnboardingSteps).
   * Lets the resolver resume at the saved step or the first available one.
   */
  stepsFor: (membership: PostAuthMembership) => readonly OnboardingStepDef[];
  /**
   * The founder's automatic options (authentication settings → Account
   * model): accept pending invites without asking, and make a workspace for
   * someone who wants a team but has none. Omitted = ask, as before.
   */
  autoWorkspace?: { acceptInvites: boolean; create: boolean };
  /** Set by the caller once ensure_my_workspace ran and placed them nowhere. */
  ensureTried?: boolean;
}

export type PostAuthReason =
  | "signup-step"
  | "staff-setup"
  | "staff-admin"
  | "consumer"
  | "anonymous"
  | "resume-onboarding"
  | "workspace-home"
  | "pending-invites"
  | "hybrid-choose"
  | "hybrid-personal"
  | "create-workspace";

export type PostAuthDestination =
  | { kind: "redirect"; path: string; reason: PostAuthReason }
  | { kind: "accept-token"; tokenKind: "invite" | "join"; token: string }
  /**
   * Run `ensure_my_workspace(acceptInvites, joinByDomain, create)`, then
   * resolve again with the new membership (or `ensureTried: true`).
   */
  | {
      kind: "ensure-workspace";
      acceptInvites: boolean;
      joinByDomain: boolean;
      create: boolean;
    };

export const ONBOARDING_PATHS = {
  choose: "/onboarding/choose",
  workspace: "/onboarding/workspace",
  pendingInvites: "/onboarding/invites",
} as const;

const redirect = (
  path: string,
  reason: PostAuthReason,
): PostAuthDestination => ({ kind: "redirect", path, reason });

/** The membership whose workspace should be active: last-used, else the first. */
export function pickActiveMembership(
  memberships: readonly PostAuthMembership[],
  lastOrgId: string | null,
): PostAuthMembership | null {
  return (
    memberships.find((m) => m.orgId === lastOrgId) ?? memberships[0] ?? null
  );
}

/** Where an unfinished member resumes, or null when nothing is left to show. */
export function resumePath(
  membership: PostAuthMembership,
  steps: readonly OnboardingStepDef[],
): string | null {
  if (membership.onboardingCompletedAt) return null;
  const saved = steps.find((s) => s.key === membership.onboardingStep);
  return (saved ?? steps[0])?.path ?? null;
}

export function resolvePostAuthDestination(
  input: PostAuthInput,
): PostAuthDestination {
  if (input.isStaff) {
    return input.cmsSeeded === true
      ? redirect("/admin", "staff-admin")
      : redirect("/cms-setup", "staff-setup");
  }

  if (input.accountModel === "consumer") return redirect("/a", "consumer");
  // Anonymous (Turnstile) sessions can't create or join workspaces.
  if (input.isAnonymous) return redirect("/a", "anonymous");

  // An invite beats existing memberships.
  if (input.token) {
    return {
      kind: "accept-token",
      tokenKind: input.token.kind,
      token: input.token.value,
    };
  }

  const active = pickActiveMembership(input.memberships, input.lastOrgId);
  if (active) {
    const resume = resumePath(active, input.stepsFor(active));
    return resume
      ? redirect(resume, "resume-onboarding")
      : redirect("/a", "workspace-home");
  }

  // Automatic placement: invites without asking, a workspace that
  // auto-joins their company domain, or a new one of their own. Domain joins
  // and creation only for someone who wants a team (Teams, or Both → team).
  const wantsTeam =
    input.accountModel === "business" || input.hybridChoice === "team";
  if (input.autoWorkspace && !input.ensureTried) {
    const acceptInvites =
      input.autoWorkspace.acceptInvites && input.pendingInvites > 0;
    if (acceptInvites || wantsTeam) {
      return {
        kind: "ensure-workspace",
        acceptInvites,
        joinByDomain: wantsTeam,
        create: wantsTeam && input.autoWorkspace.create,
      };
    }
  }

  if (input.pendingInvites > 0) {
    return redirect(ONBOARDING_PATHS.pendingInvites, "pending-invites");
  }

  if (input.accountModel === "hybrid") {
    if (input.hybridChoice === "personal") {
      return redirect("/a", "hybrid-personal");
    }
    if (input.hybridChoice !== "team") {
      return redirect(ONBOARDING_PATHS.choose, "hybrid-choose");
    }
  }

  return redirect(ONBOARDING_PATHS.workspace, "create-workspace");
}

/**
 * Business mode: a non-staff, signed-in user with no workspace can't use the
 * app yet. Used by the (app) shell to send them to "Name your workspace" when
 * they arrive at /a without going through /welcome (e.g. after the founder
 * switches Individuals → Teams). Hybrid and consumer never gate.
 */
export function needsWorkspaceGate(input: {
  accountModel: AccountModel;
  isStaff: boolean;
  isAnonymous: boolean;
  membershipCount: number;
}): boolean {
  return (
    input.accountModel === "business" &&
    !input.isStaff &&
    !input.isAnonymous &&
    input.membershipCount === 0
  );
}

/** Read the hybrid choice from auth user_metadata, tolerating junk. */
export function readSignupIntent(metadata: unknown): SignupIntent | null {
  if (!metadata || typeof metadata !== "object") return null;
  const v = (metadata as Record<string, unknown>).signup_intent;
  return v === "personal" || v === "team" ? v : null;
}

/** What `POST /api/auth/post-sign-in` answers (the app's `/welcome`). */
export interface PostSignInResult {
  /** Where the website would send this person. */
  path: string;
  reason: PostAuthReason | "token-failed";
  /** This sign-in finished the sign-up: the app shows "You're all set" once. */
  signupCompleted?: boolean;
}

/** The app's screen for each sign-up step (apps/expo (app)/…). */
export const NATIVE_STEP_PATHS: Record<SignupStep, string> = {
  phone: "/your-phone",
  name: "/your-name",
};
/** The app's "You're all set" screen (apps/expo (app)/all-set). */
export const NATIVE_ALL_SET_PATH = "/all-set";

/**
 * The app screen for a website post-sign-in decision, or null for the app's
 * home. The app has no admin panel, CMS setup or onboarding steps: staff and
 * people mid-onboarding go home (the website resumes onboarding on their next
 * visit), and anyone who needs a workspace first lands on Workspaces, which
 * lists their invitations.
 */
export function nativePostSignInPath(result: PostSignInResult): string | null {
  switch (result.reason) {
    case "signup-step":
      return NATIVE_STEP_PATHS[signupStepOf(result.path) ?? "name"];
    case "pending-invites":
    case "create-workspace":
      return "/workspaces";
    // The invite screen repeats the join and shows why it failed. It takes
    // invite tokens only; the app has no screen for join links.
    case "token-failed":
      return /^\/invite\/[^/?#]+/.exec(result.path)?.[0] ?? null;
    default:
      return null;
  }
}
