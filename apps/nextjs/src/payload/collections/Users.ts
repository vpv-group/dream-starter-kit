import type { CollectionConfig } from "payload";
import { defaultTimezones } from "payload/shared";

import { inSection } from "@acme/mod-kit";

import {
  adminFieldAccess,
  adminsDeleteOthers,
  canAccessAdmin,
  isAdminOrSelf,
  isPeopleManager,
  peopleFieldAccess,
  staffFieldAccess,
} from "../access";
import { supabaseStrategy } from "../auth/supabase-strategy";
import { inviteUserOnCreate } from "../hooks/invite-user";
import { notifyContactChange } from "../hooks/notify-contact-change";
import { syncUserToSupabase } from "../hooks/sync-user-to-supabase";
import { validateCustomFields } from "../hooks/validate-custom-fields";

/**
 * The single `users` collection: app members AND CMS staff, differentiated by
 * `roles` (WordPress-style). Authentication is bridged from Supabase Auth via a
 * custom SSO strategy — there is NO separate Payload login or password. A
 * `cms.users` row is provisioned on first access and linked to its Supabase
 * user by `supabaseUserId`. Only app users flagged `profiles.is_staff` may sign
 * in to /admin (and `access.admin` additionally requires a staff role). The
 * `roles` field is the single source of truth: admin/editor/author ⇒
 * `is_staff = true`, member only ⇒ `false`, written through on every admin
 * save (hooks/sync-user-to-supabase.ts). See payload/auth/supabase-strategy.ts
 * and docs/ARCHITECTURE.md.
 *
 * Every Supabase signup is mirrored here as a `member` (see
 * lib/cms/mirror-user.ts) so the admin Users page manages everyone — profiles,
 * tags, segmentation. Mirrored non-staff rows cannot access /admin.
 *
 * The mirror (`ensureCmsUser`) runs everywhere a session can first appear, since
 * the SSO bridge above only JIT-provisions STAFF: the server auth routes
 * /welcome + /auth/callback, the /confirm-email page, the paywall guest-checkout
 * flow (client-side sign-in → POST /api/cms/mirror-self), and a best-effort
 * backstop in the (app) shell layout. `pnpm cms:backfill-users` catches up any
 * account created before that wiring or whose mirror call was missed.
 *
 * Edits to the login email, display name, phone and job title write through to
 * Supabase (hooks/sync-user-to-supabase.ts); admins set passwords from the
 * Change Password button (a modal; never stored here). See docs/AUTH.md →
 * Account settings.
 *
 * Creating a user here (new email) emails them a Supabase invite; the chosen
 * roles decide whether they get staff access (invite-user.ts). The Tags tab's
 * "User tags" panel manages the Supabase `public.user_tags` segmentation (incl. the auto
 * plan-name tag from the Stripe webhook) — distinct from the CMS `tags`
 * relationship fields used for member interests. See payload/hooks/invite-user.ts.
 *
 * Soft delete (`trash: true`): removing a member moves the row to the Trash
 * (recoverable). The SSO bridge refuses trashed rows and the signup mirror
 * won't resurrect them — restore from the Trash view to re-enable.
 */
export const Users: CollectionConfig = {
  slug: "users",
  auth: {
    // SSO-only: Supabase is the single identity source. Disabling the local
    // strategy also removes Payload's password fields and create-first-user screen.
    disableLocalStrategy: true,
    strategies: [supabaseStrategy],
  },
  trash: true,
  // Trim what comes back when users are populated via relationships (post
  // authors, community feeds) — the single biggest mobile-payload lever.
  defaultPopulate: { displayName: true, username: true, avatar: true },
  admin: {
    useAsTitle: "displayName",
    ...inSection("people", 10),
    defaultColumns: [
      "displayName",
      "email",
      "role",
      "memberStatus",
      "lastActiveAt",
    ],
    listSearchableFields: ["email", "displayName", "username"],
    description:
      "Every app user: members and staff. Adding a user with a new email " +
      "sends them an invite. Each person has one role (Settings → Roles & " +
      "Permissions): staff roles can sign in to /admin, Partner roles see " +
      "only their partner company's records, Member is an app user only.",
    components: {
      // Admins: Add Tag, Resend Invites, Backfill Users (PLAN §11.2).
      listMenuItems: [
        "~/payload/components/users/UserListActions#UserListActions",
      ],
      edit: {
        // Admins: Change Password opens a modal (never stored in the CMS).
        // Below 768 px the same action is in the ⋯ menu.
        beforeDocumentControls: [
          {
            path: "~/payload/components/status/DocumentStatusPill#DocumentStatusPill",
            clientProps: {
              field: "memberStatus",
              options: [
                { value: "active", label: "Active", style: "success" },
                { value: "invited", label: "Invited", style: "light-gray" },
                { value: "suspended", label: "Suspended", style: "warning" },
                { value: "banned", label: "Banned", style: "error" },
              ],
            },
          },
          // Your own page (and /admin/account): the app profile.
          "~/payload/components/account/AccountProfileLink#AccountProfileLink",
          "~/payload/components/users/ChangePassword#ChangePasswordButton",
        ],
        editMenuItems: [
          "~/payload/components/users/ChangePassword#ChangePasswordMenuItem",
          "~/payload/components/users/UserListActions#CopyUserIdMenuItem",
          // Admins: a read-only page of what this member sees.
          "~/payload/components/view-as/ViewAsUserMenuItem#ViewAsUserMenuItem",
        ],
      },
    },
  },
  hooks: {
    beforeChange: [inviteUserOnCreate, syncUserToSupabase],
    afterChange: [notifyContactChange],
  },
  access: {
    admin: canAccessAdmin,
    create: isPeopleManager,
    read: isAdminOrSelf,
    update: isAdminOrSelf,
    // Admins, but never their own account (trashing checks this too).
    delete: adminsDeleteOthers,
  },
  fields: [
    {
      // Create New: the invite's email, above the tabs (it lives on the
      // Contact tab once the user exists). Edits the same `email` value.
      name: "inviteEmail",
      type: "ui",
      admin: {
        condition: (data) => !data.id,
        components: {
          Field: "~/payload/components/users/InviteEmailField#InviteEmailField",
        },
      },
    },
    {
      name: "avatar",
      type: "upload",
      relationTo: "media",
      admin: { position: "sidebar" },
    },
    {
      name: "memberStatus",
      label: "Account Status",
      type: "select",
      defaultValue: "active",
      options: [
        { label: "Active", value: "active" },
        { label: "Invited", value: "invited" },
        { label: "Suspended", value: "suspended" },
        { label: "Banned", value: "banned" },
      ],
      access: { update: staffFieldAccess },
      admin: { position: "sidebar" },
    },
    {
      // The person's role (Roles & Permissions, docs/ROLES.md): the single
      // control for what they can do. A key of public.kit_roles; saving writes
      // public.kit_user_roles (hooks/sync-user-to-supabase.ts), and
      // profiles.is_staff follows the role's kind in the database.
      name: "role",
      type: "text",
      defaultValue: "member",
      index: true,
      access: { update: peopleFieldAccess },
      admin: {
        position: "sidebar",
        // One person at a time: a bulk edit could take Owner away from
        // everyone selected at once.
        disableBulkEdit: true,
        components: {
          Field: "~/payload/components/users/RoleField#RoleField",
          Cell: "~/payload/components/users/RoleField#RoleCell",
        },
        description:
          "Staff roles can sign in to /admin; Partner roles see only their " +
          "partner company's records; Member is an app user only. Edit what " +
          "each role can do in Settings → Roles & Permissions.",
      },
    },
    {
      // Legacy (pre Roles & Permissions): derived from `role` on every save
      // and kept for older code that reads roles[]. Not edited directly.
      // dream:contract remove once nothing reads roles[] (kit 3).
      name: "roles",
      type: "select",
      hasMany: true,
      required: true,
      // Derived on every role save; the admin form doesn't submit hidden
      // fields, so don't validate what it sends (the type stays non-null).
      validate: () => true,
      defaultValue: ["member"],
      access: { update: peopleFieldAccess },
      options: [
        { label: "Admin", value: "admin" },
        { label: "Editor", value: "editor" },
        { label: "Author", value: "author" },
        { label: "Member", value: "member" },
      ],
      admin: { hidden: true, disableBulkEdit: true },
    },
    {
      name: "lastActiveAt",
      label: "Last Active",
      type: "date",
      admin: {
        position: "sidebar",
        readOnly: true,
        date: { pickerAppearance: "dayAndTime" },
        description: "Updated when they open the app.",
      },
    },
    {
      // Read-only ids, for support. Closed by default.
      type: "collapsible",
      label: "Technical",
      admin: { position: "sidebar", initCollapsed: true },
      fields: [
        {
          name: "supabaseUserId",
          label: "Supabase User ID",
          type: "text",
          unique: true,
          index: true,
          admin: {
            readOnly: true,
            description:
              "Linked Supabase auth user ID (managed by the SSO bridge).",
            components: {
              afterInput: [
                {
                  path: "~/payload/components/users/CopyFieldValue#CopyFieldValue",
                  clientProps: { field: "supabaseUserId" },
                },
              ],
            },
          },
        },
        {
          name: "stripeCustomerID",
          label: "Stripe Customer ID",
          type: "text",
          // Looked up by the Stripe webhook.
          index: true,
          access: { read: staffFieldAccess },
          admin: { readOnly: true },
        },
      ],
    },
    {
      type: "tabs",
      tabs: [
        {
          label: "Profile",
          fields: [
            {
              name: "displayName",
              type: "text",
              index: true,
              admin: {
                description:
                  "Public display name. Falls back to the account name.",
              },
              hooks: {
                beforeValidate: [
                  ({ value, data, originalDoc }) => {
                    if (typeof value === "string" && value.trim()) return value;
                    const source = (data ?? originalDoc ?? {}) as {
                      name?: string | null;
                      email?: string | null;
                    };
                    return (
                      source.name ?? source.email?.split("@")[0] ?? undefined
                    );
                  },
                ],
              },
            },
            { name: "name", label: "Account Name", type: "text" },
            {
              name: "username",
              type: "text",
              unique: true,
              index: true,
              admin: { description: "Public handle / profile URL slug." },
            },
            {
              type: "row",
              fields: [
                { name: "firstName", type: "text" },
                { name: "lastName", type: "text" },
              ],
            },
            { name: "pronouns", type: "text" },
            {
              name: "coverImage",
              type: "upload",
              relationTo: "media",
              admin: { description: "Profile banner image." },
            },
            {
              name: "headline",
              type: "text",
              admin: { description: "Short tagline shown on the profile." },
            },
            {
              name: "bio",
              type: "textarea",
              admin: { description: "About — shown for author-role users." },
            },
            {
              type: "row",
              fields: [
                { name: "location", type: "text" },
                { name: "website", type: "text" },
              ],
            },
            {
              type: "row",
              fields: [
                { name: "company", type: "text" },
                { name: "jobTitle", type: "text" },
              ],
            },
            {
              name: "socialLinks",
              type: "group",
              fields: [
                { name: "twitter", label: "X (Twitter)", type: "text" },
                { name: "instagram", type: "text" },
                { name: "linkedin", label: "LinkedIn", type: "text" },
                { name: "facebook", type: "text" },
                { name: "youtube", label: "YouTube", type: "text" },
                { name: "tiktok", label: "TikTok", type: "text" },
                { name: "github", label: "GitHub", type: "text" },
              ],
            },
            {
              name: "interests",
              type: "relationship",
              relationTo: "tags",
              hasMany: true,
              admin: { description: "Member interests / skills (CMS tags)." },
            },
            {
              name: "profileVisibility",
              type: "select",
              defaultValue: "members",
              options: [
                { label: "Public", value: "public" },
                { label: "Members", value: "members" },
                { label: "Private", value: "private" },
              ],
            },
            {
              name: "referralSource",
              type: "text",
              admin: { description: "How they found the app (optional)." },
            },
            {
              name: "customFields",
              type: "json",
              validate: validateCustomFields,
              admin: {
                description:
                  "Values for the custom member fields defined in the " +
                  "profile-fields global.",
              },
            },
          ],
        },
        {
          label: "Contact",
          fields: [
            // With the local strategy disabled Payload drops its built-in email field, so
            // we define our own — populated from the Supabase profile by the SSO bridge.
            // Supabase Auth owns it: an admin edit writes through (hooks/sync-user-to-
            // supabase.ts) and a member's confirmed change on /profile flows back via
            // the signup mirror (lib/cms/mirror-user.ts). Admin-only, so editors can't
            // change their own login email here (they use /profile, with confirmation).
            {
              name: "email",
              type: "email",
              index: true,
              access: { update: adminFieldAccess },
              admin: {
                description:
                  "Login email. Changing it updates the Supabase account immediately " +
                  "(no confirmation email) — members change their own on /profile.",
              },
            },
            {
              name: "phone",
              type: "text",
              admin: {
                description:
                  "Contact phone. Required before any SMS send. Synced with " +
                  "the member's profile on save. Changing a verified number " +
                  "ends logging in with the old one.",
              },
            },
            {
              // Proven by the member with a texted code (docs/AUTH.md → Phone
              // numbers): copied from the profile, never typed.
              name: "phoneVerifiedAt",
              label: "Phone Verified",
              type: "date",
              access: { create: () => false, update: () => false },
              admin: {
                readOnly: true,
                date: { pickerAppearance: "dayAndTime" },
                description:
                  "When the member proved this number with a texted code. " +
                  "Empty means not verified.",
              },
            },
            { name: "dateOfBirth", label: "Date of Birth", type: "date" },
            {
              name: "timezone",
              type: "select",
              // Payload's curated IANA list (stable + GraphQL-safe, unlike the
              // full ~400-entry Intl.supportedValuesOf set).
              options: [...defaultTimezones],
              admin: {
                description: "IANA timezone — used for scheduling and digests.",
              },
            },
            {
              name: "preferredLanguage",
              type: "select",
              options: [
                { label: "English", value: "en" },
                { label: "Spanish", value: "es" },
                { label: "French", value: "fr" },
                { label: "German", value: "de" },
                { label: "Portuguese", value: "pt" },
                { label: "Italian", value: "it" },
                { label: "Japanese", value: "ja" },
                { label: "Korean", value: "ko" },
                { label: "Chinese (Simplified)", value: "zh" },
              ],
            },
            {
              name: "address",
              type: "group",
              admin: { description: "Optional billing address." },
              fields: [
                { name: "street", type: "text" },
                {
                  type: "row",
                  fields: [
                    { name: "city", type: "text" },
                    { name: "region", type: "text" },
                  ],
                },
                {
                  type: "row",
                  fields: [
                    { name: "postalCode", type: "text" },
                    { name: "country", type: "text" },
                  ],
                },
              ],
            },
          ],
        },
        {
          label: "Preferences",
          fields: [
            { name: "pushEnabled", type: "checkbox", defaultValue: false },
            {
              name: "smsOptIn",
              label: "SMS Opt-In",
              type: "checkbox",
              defaultValue: false,
              admin: {
                description:
                  "Explicit SMS consent — required before any SMS send; " +
                  "phone must be present.",
              },
            },
            {
              name: "marketingOptIn",
              label: "Marketing Opt-In",
              type: "checkbox",
              defaultValue: false,
            },
            {
              name: "notificationPreferences",
              type: "group",
              fields: [
                {
                  name: "emailDigest",
                  type: "select",
                  defaultValue: "off",
                  options: [
                    { label: "Off", value: "off" },
                    { label: "Daily", value: "daily" },
                    { label: "Weekly", value: "weekly" },
                  ],
                },
                {
                  name: "communityReplies",
                  type: "checkbox",
                  defaultValue: true,
                },
                { name: "mentions", type: "checkbox", defaultValue: true },
                {
                  name: "directMessages",
                  type: "checkbox",
                  defaultValue: true,
                },
                {
                  name: "productUpdates",
                  type: "checkbox",
                  defaultValue: false,
                },
              ],
            },
            {
              name: "onboardingCompleted",
              type: "checkbox",
              defaultValue: false,
            },
          ],
        },
        {
          label: "Tags",
          fields: [
            {
              name: "tags",
              type: "relationship",
              relationTo: "tags",
              hasMany: true,
              access: { update: staffFieldAccess },
              admin: {
                description:
                  "Tags you add to sort members into groups. The plan and " +
                  "billing tags below are kept up to date for you.",
              },
            },
            {
              name: "tagsManager",
              type: "ui",
              admin: {
                components: {
                  Field: "~/payload/components/UserTagsManager#UserTagsManager",
                },
              },
            },
          ],
        },
        {
          label: "Enrollments",
          fields: [
            {
              name: "enrollments",
              type: "join",
              collection: "enrollments",
              on: "user",
              defaultSort: "-enrolledAt",
              admin: {
                defaultColumns: ["course", "status", "enrolledAt"],
              },
            },
          ],
        },
        {
          label: "Private Feeds",
          description:
            "Private podcast feed links for this member. Revoke one to cut off access.",
          fields: [
            {
              name: "privateFeeds",
              type: "join",
              collection: "feed-tokens",
              on: "user",
              admin: {
                defaultColumns: ["show", "revoked", "lastAccessedAt"],
              },
            },
          ],
        },
        // Modules add their tabs after these (billing: Subscriptions), through
        // the collection-tabs seam: payload.config.ts → modCoreCollectionTabs.
      ],
    },
  ],
};
