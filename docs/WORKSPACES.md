# Workspaces (B2B onboarding)

The kit can run as a consumer app, a team app, or both. One founder-level
setting, the **account model**, picks which. This doc covers the model, how
sign-up routes people, the data behind it, and how modules will scope their
data by workspace.

Design package (spec, wireframes, implemented screenshots):
[`docs/design/b2b-onboarding/`](./design/b2b-onboarding/).

## The account model

| Model               | Value                | Who it's for                | What changes                                                                                                           |
| ------------------- | -------------------- | --------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Individuals         | `consumer` (default) | members, customers, clients | Nothing. Today's flow, unchanged.                                                                                      |
| Teams and companies | `business`           | B2B                         | Every user lives in a workspace: Name your workspace after sign-up, a workspace switcher, a getting-started checklist. |
| Both                | `hybrid`             | mixed                       | After email proof, one question ("For myself" / "With my team"), asked once. Anyone can create a workspace later.      |

- Stored in the `authentication-settings` Payload global, **Account model** tab
  (see [`AUTH.md`](./AUTH.md#account-model-tab) for every field).
- The founder picks it on the first screen of `/cms-setup`, before the seed
  runs. It is shown once, only to staff, and never again after a choice.
- The model changes **UI and routing only**. RLS is identical in every model.
- **Staff ≠ workspace admin.** `profiles.is_staff` runs the app (`/admin`);
  `memberships.role` runs a customer's workspace. Neither implies the other.

## Routing: what `/welcome` decides

Every sign-in ends at `/welcome`. It gathers inputs and calls the pure
`resolvePostAuthDestination()` in `packages/app/src/post-auth.ts`. The native app
runs the same code through `POST /api/auth/post-sign-in`
(`lib/auth/post-sign-in.ts`, docs/AUTH.md → Email links open the app). Every branch is unit-tested in `post-auth.test.ts`.

```mermaid
flowchart TD
  A[Email proven → /welcome] --> S{Staff?}
  S -- no, name missing --> N[/welcome/name, then /welcome again/]
  S -- yes --> S1[/cms-setup first time, then /admin/]
  S -- no --> C{accountModel = consumer, or anonymous?}
  C -- yes --> C1[/a — today's flow/]
  C -- no --> T{?invite= or ?join= token?}
  T -- yes --> T1[accept_invitation / join_workspace_by_link → invitee steps → /a]
  T -- no --> M{Already in a workspace?}
  M -- yes --> M1[Resume saved onboarding step, else /a in the last workspace]
  M -- no --> P{Pending invites?}
  P -- yes --> P1[You've been invited: Join, or create new]
  P -- no --> H{accountModel = hybrid?}
  H -- yes --> H1[Ask once: For myself → /a · With my team ↓]
  H -- no --> W[Name your workspace → setting up → steps → /a]
  H1 -- With my team --> W
```

- Staff are checked before the account model, so the founder's flow never
  changes. An invite token beats existing memberships.
- A new account with no first and last name is asked for them before anything
  else (docs/AUTH.md → Names and the steps after sign-up); an invite is kept for
  afterwards.
- In Teams mode the `(app)` shell also sends a non-staff user with no
  workspace back through `/welcome` (`needsWorkspaceGate`), so people who reach
  `/a` without passing it (e.g. a session started on another site that shares
  the auth cookie) can't skip it.
- Before the pending-invites and Name your workspace screens, `/welcome` may
  place the person automatically (below).

## A workspace for everyone

Two founder options (Authentication settings → Account model) and one
per-workspace option let people land in a workspace without any screens:

| Option                                                                                         | Where                 | Effect                                                                                                                                                                                                                                                                                                                    |
| ---------------------------------------------------------------------------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Without a workspace: Create one automatically** (`workspaceOnSignup: "auto"`, default `ask`) | Account model         | Someone who wants a team (Teams, or Both → With my team) and has none gets a workspace of their own, named after their company email domain ("ana@acme-robotics.com" → "Acme Robotics"), else "Ana’s workspace" (`defaultWorkspaceName`). They own it and walk the owner steps.                                           |
| **Accept invitations automatically** (`autoAcceptInvites`, default off)                        | Account model         | Pending invites to their confirmed email are joined without the "You've been invited" step.                                                                                                                                                                                                                               |
| **Anyone at these domains joins automatically** (`organizations.auto_join`)                    | Members → Invite link | Someone who signs up with a verified email at one of the workspace's allowed domains joins it as a member. Owners/admins may only turn it on for **their own** email domain (`domain_not_yours`); staff for any. Free-mail domains never auto-join, and when two workspaces claim the same domain, nobody is auto-joined. |

`ensure_my_workspace(_accept_invites, _join_by_domain, _create, _name)`
(security definer, signed-in and confirmed only) does it, in that order:
pending invites → the one workspace that auto-joins their domain → a new
workspace of their own. It is idempotent: with a membership already it only
reports it (`outcome: "existing"`). `/welcome` calls it when the resolver
returns `{ kind: "ensure-workspace" }`, then resolves again with the new
membership — or with `ensureTried: true`, which falls back to the screens
above. Domain auto-join is tried even when creation is off.

Files: `supabase/migrations/20261201000100_workspace_on_signup.sql`,
`app/welcome/route.ts`, `packages/app/src/post-auth.ts`,
`tooling/rls-tests/src/workspace-on-signup.test.ts`.

- Invite and join-link tokens reach `/welcome` as `?invite=` / `?join=`, or via
  the httpOnly `pending_workspace_token` cookie that `/invite/[token]/continue`
  and `/join/[token]/continue` set, so they survive sign-up and the emailed
  confirmation hop. When acceptance fails, `/welcome` sends the person back to
  the invite page with `?error=` so it can explain why.

## Screens

Built from the kit's shadcn components and theme tokens (never the wireframe
CSS), so each founder's `theme-settings` branding applies in light and dark.

| Route                            | Wireframe                     | Files                                                                                            |
| -------------------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------ |
| `/cms-setup` (first screen)      | AccountModel                  | `components/cms-setup/account-model-picker.tsx`, `app/api/cms/account-model/route.ts`            |
| `/sign-up`                       | SignUp                        | `components/auth/auth-flow.tsx` (copy by model + last-used hint)                                 |
| `/onboarding/choose`             | Hybrid                        | `components/onboarding/hybrid-choice-form.tsx`                                                   |
| `/onboarding/workspace`          | CreateWorkspace               | `components/onboarding/create-workspace-step.tsx`                                                |
| `/onboarding/setting-up`         | SettingUp                     | `components/onboarding/setting-up.tsx`                                                           |
| `/onboarding/profile`            | Profile                       | `components/onboarding/profile-step.tsx`                                                         |
| `/onboarding/updates`            | Updates                       | `components/onboarding/updates-step.tsx`                                                         |
| `/onboarding/invite`             | Invite                        | `components/onboarding/invite-step.tsx`, `components/invites/invite-fields.tsx`                  |
| `/onboarding/invites`            | PendingInvites                | `components/onboarding/pending-invites.tsx`                                                      |
| `/invite/[token]`                | InviteLanding / InviteProblem | `components/invites/invite-landing.tsx`, `components/invites/invite-problem.tsx`                 |
| `/join/[token]`                  | (invite link)                 | same components                                                                                  |
| `/sign-in?invite=1&email=…&ws=…` | JoinSignIn                    | `components/auth/auth-flow.tsx` (`lockedEmail`)                                                  |
| `/workspace`                     | Settings → Members            | `components/workspaces/workspace-settings.tsx`                                                   |
| `/a`                             | Home                          | `components/workspaces/workspace-switcher.tsx`, `components/workspaces/home-getting-started.tsx` |

All web paths are under `apps/nextjs/src/`. The onboarding pages live in the
`app/(frontend)/(onboarding)/` route group; its layout requires a signed-in,
non-anonymous user in Teams or Both mode. `/onboarding` is a protected prefix
in `proxy.ts`.

**Stepper rules.** The enabled, shipped steps come from
`activeOnboardingSteps()` (`packages/app/src/workspaces.ts`) in the founder's
order. Creators see every step; invitees only see Profile and Updates. Each
step has **Do this later**; progress is saved per person per workspace with
`save_onboarding_progress`, so `/welcome` resumes at the same step. Steps a
member skipped stay on the `/a` checklist until done; the checklist hides
itself when everything is finished.

**Steps not shipped yet** are skipped even when enabled: `integrations`
(module-contributed steps, PR 3) and `plan` (workspace billing, PR 3). The
`invite` step is owners/admins only.

## Data

The tables, RPCs and policies are documented in
[`ERD.md`](./ERD.md#tables-by-group) under **Teams / multi-tenancy**. In short:

- `organizations` gained a unique, non-reserved `slug`, invite-link fields and
  `data jsonb`; `memberships` gained onboarding progress; `invitations` gained
  hashed tokens, expiry and an audit trail; `profiles` gained `title`,
  `last_org_id` and `email_preferences`.
- Every cross-boundary write is a `security definer` RPC with
  `set search_path = ''`: `is_slug_available`, `create_workspace`,
  `accept_invitation`, `join_workspace_by_link`, `my_pending_invitations`,
  `save_onboarding_progress`, plus the invitation functions below
  (`create_invitations`, `accept_pending_invitation`, `workspace_members`, …).
- Members see each other through `workspace_members()` (safe columns only);
  anonymous sessions can't touch workspace tables; a workspace always keeps one
  owner and only owners manage the owner role.
- Slug rules exist twice on purpose — `public.is_reserved_slug()` and the
  `organizations_slug_*` constraints in SQL, `RESERVED_WORKSPACE_SLUGS` and
  `WORKSPACE_SLUG_RE` in `packages/app/src/workspaces.ts`. Keep them in sync.

## Invitations

**Emailed invites use Supabase's "Invite user" template** — no extra mailer.

1. An owner or admin invites addresses from the Invite step or Settings →
   Members. `POST /api/workspaces/:id/invitations` calls `create_invitations`
   as the caller (admin check, dedupe, skip members, ~50 per workspace per day),
   which returns a fresh 32-byte token per address, stored only as SHA-256.
2. The route emails each token through the kit's one invite sender,
   `issueInvite` (`lib/invites/issue-invite.ts`, shared with invites from
   /admin → Users, docs/AUTH.md → Invites). It calls
   `auth.admin.inviteUserByEmail` with metadata
   `{ invited_to_workspace, invited_by_name, app_name, invite_expiry_days }` and
   `redirectTo = {site}/invite/{token}`. `supabase/templates/invite.html`
   switches to "{inviter} invited you to {workspace}" copy and links straight
   to `/invite/{token}`, so the link lasts **Invite Expiry Days**
   (`inviteExpiryDays`, default 7), not Supabase's one-hour email OTP.
3. On `/invite/{token}`, Continue signs a new account in from the invite
   (`lib/invites/start-session.ts`: a Supabase sign-in token minted and used in
   the same request) and `/accept-invite` asks for a password, then forwards
   to `/welcome?invite={token}`; `accept_invitation` joins them (their email is
   now confirmed and matches) and they walk the invitee steps (profile,
   updates).

**Existing accounts.** Supabase refuses to send its Invite template to an
address that already has an account (`email_exists`). Those invites are still
created: the person sees them on "You've been invited" (when they have no
workspace yet) and in the sidebar switcher, and the admin gets a copyable
`/invite/{token}` link in the results to send themselves. A transactional
mailer would close this gap; it's deliberately out of scope.

**Invite links.** `reset_join_link` creates or rotates a workspace's link (the
plaintext is shown once); `set_join_link` turns it on or off and restricts it
to company domains (free-mail domains are refused). Joiners get `member`. The
founder's `allowInviteLinks` switch hides links everywhere and makes `/join`
refuse.

**Pages.** `/invite/[token]` shows who invited you and continues to a
locked-email sign-in (JoinSignIn). Signed in as the invited address it accepts
straight away; signed in as someone else it shows "This invite was sent to …"
with Switch account. Expired, cancelled, used and unknown invites share one
InviteProblem screen with different banners.

**Roles and privacy.**

- Members are listed with `workspace_members(org)`, which returns only name,
  photo, title, email and role. The PR 1 co-member profiles read policy is
  gone, so teammates can't read each other's profile rows (phone included).
- Only owners (or staff) can grant, change or remove the owner role (a
  trigger), and a workspace with an owner always keeps one. Role changes,
  removals and revokes go through `set_workspace_member_role`,
  `remove_workspace_member` and `revoke_invitation`, which owners/admins and
  staff can call; `workspace_invitations(org)` lists pending invites.
- **Transfer ownership:** `transfer_workspace_ownership(org, user)` (the
  owner, or staff; **Make owner** on Members) makes another member the owner
  and every other owner an admin, and keeps `organizations.owner_id` in step.
- **Account deletion:** a sole owner of a workspace with other members can't
  delete their account until they transfer ownership. A trigger on `profiles`
  enforces it; the `delete-account` edge function and `useDeleteAccount`
  pre-check so both platforms name the workspaces.

## Mobile (Expo)

- **After sign-in** the app follows the same rules as `/welcome`: invites are
  accepted and automatic workspaces are made. A new account without a name gives
  it first (**your-name**). Someone who has pending invites or
  needs a workspace lands on **Workspaces**; onboarding steps wait for their next
  visit to the website.
- **Workspaces** screen (Profile tab → Workspaces): switch the active
  workspace (`profiles.last_org_id`, shared with web), join pending
  invitations, and see the active workspace's members.
- **`/invite/[token]`** deep link (`dreamstarter://invite/<token>`) accepts an
  emailed invite for the signed-in, invited address.
- Not yet: universal links for `https://…/invite/*` (needs the app-site
  association files) and creating workspaces or sending invites from the app.

## The active workspace

There is no workspace slug in app URLs yet: module pages mount under
`/a/<module>` through the generated registry, so moving to `/{slug}/…` would
touch every module and `proxy.ts`.

- **Server:** `getActiveOrg()` / `getWorkspaceContext()` in
  `apps/nextjs/src/lib/workspaces/server.ts`. The active workspace is the
  `active_org` cookie, then `profiles.last_org_id`, then the oldest
  membership — always validated against the user's own memberships.
- **Client:** `useMyWorkspaces()` and `useSetActiveOrg()` in `@acme/app`. The
  sidebar switcher updates `last_org_id` (membership-guarded by a trigger),
  sets the cookie and refreshes.

## The workspace switcher

There is **one** switcher, at the top of the app sidebar
(`components/workspaces/workspace-switcher.tsx`, shadcn's team switcher).

- **Everyone (Teams/Both, and staff in any account model):** your
  workspaces, pending invitations and **Create a workspace**. Members create
  one they own (`/onboarding/workspace`); staff create one with **no owner**
  that they don't join (`staff_create_workspace`, below), then invite its
  people on Members.
- **Workspace settings** (Members at `/workspace`) are in the user menu at
  the bottom of the sidebar, shown when a workspace is current.
- **Staff** also get, in this order:
  - **Search workspaces…**: a combobox in the menu. Its list starts with
    **All {workspaces}** (no workspace picked; hidden while you type), then
    every workspace matching the search by name or URL, three at a time
    with the rest scrolling (`staff_workspaces(_q, _limit, _ids)`: security
    definer, staff only; anon, anonymous and member sessions get 42501; id,
    name, slug, logo and member count, nothing else);
  - a **Staff** section at the bottom: **Create a workspace** (no owner, as
    above), then **Preview as member**, a toggle, off (staff view) by
    default; needs a workspace picked (below, Previewing a workspace).

  Members see **Create a workspace** on its own, with no Staff section.
  Picking one of your own workspaces as staff also picks it here.

## The current workspace

What a screen is about is the **current workspace**:

- for staff, the workspace picked in the switcher's Staff section (`null` =
  all of them);
- for everyone else, their active workspace.

Modules read it with `useCurrentWorkspace()` (client, `@acme/app`) or
`getCurrentWorkspace()` (server, `lib/workspaces/server.ts`). Both return
`{ orgId, name, isStaffView, previewAsMember }`. `useWorkspaceView()` / `getWorkspaceView()`
are the same value under their older names.

- **Staff state:** the httpOnly `view_org` cookie, set by
  `POST /api/workspaces/view` `{ orgId | null, preview? }` after the same
  staff check (`preview`: below, Previewing a workspace).
  It is separate from a member's `active_org` and re-validated on every
  request, so a stale id falls back to "all workspaces".
- **Switching** (either kind) refetches every query, so module data follows.
- **It is not access control.** Modules use it to pick what to show (a
  client portal's tickets, a projects board). RLS and each module's staff
  policies still decide what anyone can read.
- **Billing follows it:** with a company picked, `/billing` opens that
  company's staff support view, and opening a company there switches the
  sidebar to it (docs/BILLING.md §10).
- Files:
  - `components/workspaces/workspace-switcher.tsx`;
  - `components/workspaces/workspace-view-provider.tsx`;
  - `supabase/migrations/20261126120000_staff_workspaces.sql`;
  - `tooling/rls-tests/src/staff-workspaces.test.ts`;
  - `tooling/web-e2e/src/workspace-switcher.spec.ts`.

## Partner companies

A workspace can be a **partner company** (`organizations.kind = 'partner'`,
kit ≥ 2.16 — [`ROLES.md`](./ROLES.md) → Partners): an outside collaborator's
company. Its **owner** is the Partner owner and its **members** are Partner
managers — there is no admin tier (an `admin` invite or role becomes
`member`). Joining one gives a non-staff person the company's partner role
(`partner_default_role`); leaving the last one makes them a member again.
Staff turn a workspace into one with `set_workspace_partner()` — the CRM does
it when you mark an account as a partner. Partner owners invite managers from
the app (the CRM's `/a/crm/partner`), never `/admin`.

## Previewing a workspace

A partner company is previewed as a **partner**, not as a member: the app
shows exactly what that partner sees, staff keep read and write access, and
the banner and switcher say "Partner preview" (`staff_partner_preview_org()`;
`staff_member_preview_org()` ignores partner companies). Staff need **Manage
partners** for it.

Staff can see the app the way a workspace's members see it. With a
workspace picked in the sidebar switcher, turn on **Preview as member** in
its Staff section (off is the normal staff view). Picking another workspace
(in your list or the search) keeps the toggle as it is; **All {workspaces}**
ends the preview.

While previewing:

- the current workspace is the previewed one, with `previewAsMember: true`
  on `useCurrentWorkspace()` / `getCurrentWorkspace()`;
- the sidebar shows the member menu: staff-only entries are hidden, and
  entries for members only are shown (outside a preview, staff see every
  entry, members-only ones included; `lib/mod/nav-audience.ts`);
- a banner above the header says whose view this is and offers **Exit
  preview** (`components/workspaces/member-preview-banner.tsx`).

It is a preview, not impersonation: the browser keeps the staff member's own
session, because the app reads Supabase from the browser with it. Modules
that want the member view read the preview in SQL:

- `POST /api/workspaces/view` `{ orgId, preview: true }` calls
  `set_staff_member_preview(_org)` (staff only; `null` ends it) after the
  usual staff check, and sets the `view_org` cookie.
- `staff_member_preview_org()` returns the previewed workspace for the
  calling session, or null. It is bound to the JWT's `session_id` (another
  device or tab signed in separately stays in staff mode), lasts 12 hours at
  most, and answers only staff.
- A module makes its staff check false while it is set and treats the caller
  as a member of that workspace, read-only. The client portal (0.4) and
  Projects (0.3) do this: no writes, no internal notes, no drafts.
- The kit's own pages don't change their data: what staff can read through
  RLS stays the same. Only the menu and the modules that read the preview
  change.

Files: `supabase/migrations/20261202180000_staff_member_preview.sql`,
`app/api/workspaces/view/route.ts`, `lib/workspaces/server.ts`,
`tooling/rls-tests/src/staff-member-preview.test.ts`.

## Staff-managed workspaces

Staff can set a workspace up for a customer before anyone from that customer
has an account, invite their people, and decide roles once they've joined —
without becoming members themselves.

- **Create:** `staff_create_workspace(name, slug?, data?)` (staff only) makes
  a workspace with **no owner** (`organizations.owner_id` is null) and doesn't
  add staff to it. With no slug, one is derived from the name (`acme-inc`,
  then `acme-inc-2`…).
- **Invite:** `create_invitations` also accepts staff, with any role and
  without the daily cap; `POST /api/workspaces/:id/invitations` and Members
  take several emails at once. Owners/admins still invite only members and
  admins.
- **Owner claim:** the first person to accept an `owner` invite on a workspace
  with no owner becomes its owner. Anyone accepting an `owner` invite after
  that joins as an **admin**; staff then pick the owner with **Make owner**.
- **Manage after they join:** with a workspace picked in the switcher's
  Staff section, `/workspace` opens Members in staff mode (any account model):
  invite with any role, change roles, remove people, revoke or resend
  invites, transfer ownership. `workspace_members` and
  `workspace_invitations` answer staff; nothing else about the workspace is
  readable to them through RLS.
- **Modules** do the same through `ctx.host.workspaces` (`create`, `invite`,
  `setRole`), which runs these functions as the route's user — so a module
  gets exactly the caller's rights (docs/MODULES.md → Host services). The
  client portal's "Create client workspace" uses it.
- A workspace with no owner can't have a plan bought for it yet (billing
  files purchases under the owner); invite an owner first.
- Files: `supabase/migrations/20261201000000_staff_client_workspaces.sql`,
  `lib/workspaces/invite-service.ts`, `lib/mod/host-workspaces.ts`,
  `components/workspaces/workspace-settings.tsx`,
  `tooling/rls-tests/src/staff-client-workspaces.test.ts`.

## How modules will scope by workspace (PR 3)

Module tables are `user_id`-owned today. Workspace scoping is opt-in per
module, following the org-scoped pattern already in
[`ERD.md`](./ERD.md#rls--ownership-model):

1. **Manifest:** a `scope: "user" | "org"` field in `module.config.ts`.
2. **Schema:** org-scoped tables carry `org_id uuid not null references
public.organizations on delete cascade`, plus an index on it.
3. **RLS:** `using (org_id = any (array(select private.user_org_ids())))
with check (org_id = any (array(select private.user_org_ids())))`, and
   `private.user_admin_org_ids()` for admin-only writes, plus the usual
   RESTRICTIVE no-anon policy. The helpers run once per statement; calling
   `is_org_member(org_id)` in a policy runs once per row and doesn't scale
   (the public `is_org_member()` / `is_org_admin()` stay for RPCs and clients).
   Index `org_id`, and make list indexes start with it, e.g. `(org_id,
created_at desc)`.
4. **Code:** server routes read `getActiveOrg()`; client hooks read the active
   workspace and filter by `org_id`. RLS remains the guarantee — the filter is
   only for picking the current workspace.
5. **Hooks:** a server `onWorkspaceCreated(orgId, userId)` that the setting-up
   splash runs (starter content), and a manifest `onboarding` entry for
   module-contributed steps such as Connect Slack.

## Testing

- `pnpm test` — resolver branches, slug rules, step registry and settings
  normalization (`packages/app/src/*.test.ts`).
- `pnpm test:rls` — `tooling/rls-tests/src/workspaces.test.ts`: cross-workspace
  isolation, every RPC refusal path, invitations, invite links, the privacy
  change, the owner-role guard and the deletion guard;
  `staff-workspaces.test.ts`: the staff workspace list;
  `staff-client-workspaces.test.ts`: workspaces with no owner, staff invites,
  the owner claim, role changes, transfer and removal.
- `pnpm test:e2e` — `workspace-signup.spec.ts` and `workspace-invite.spec.ts`
  (an emailed invite through the Supabase template, and an invite link) run in
  the `workspaces` Playwright project after the main suite: the
  `workspaces-setup` project flips the site-wide model to Teams, and its
  teardown restores Individuals once they finish.

## What's next

- **Workspace billing — shipped (billing 2.1):** a workspace can own a plan
  every member gets, bought by its owners/admins through a workspace-owned
  Stripe customer; `/billing` has a **Billing account for** switcher, and staff
  get a read-only support view with no-charge plan grants
  (docs/BILLING.md §10).
- **PR 3 — the rest:** per-seat quantity, `plans.billingUnit`, the onboarding
  `plan` step, and the module `scope` / `onboarding` / `onWorkspaceCreated`
  hooks.
- A transactional mailer for invites to existing accounts, and universal
  links for mobile.
