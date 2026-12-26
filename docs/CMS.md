# CMS reference — Payload collections, fields & access

The structure reference for the kit's Payload CMS: every collection and global,
its purpose, key fields, and access rules. For how the CMS fits the overall
architecture (schema isolation, SSO bridge, runtime provisioning) see
[`ARCHITECTURE.md` § 4.10](./ARCHITECTURE.md); for how to **add** a content type
see the recipe in [`CLAUDE.md`](../CLAUDE.md#how-to-add-a-payload-content-type).

- **Admin UI:** `/admin` · **REST API:** `/cms-api` · **Local API:** `getPayload()`
  (server-only, used by public RSC pages)
- **Bulk delete is resilient:** Payload's stock `DELETE /cms-api/<collection>`
  runs every selected row's delete in ONE transaction, so a single blocked row
  (a foreign-key reference, a throwing hook) aborts the batch and the admin
  reports "Unable to delete N out of N" with nothing removed. The kit wraps that
  one route (`lib/cms/resilient-delete.ts`, applied in the generated
  `cms-api/[...slug]/route.ts`) to delete transaction-free, so the deletable
  rows are removed and only the genuinely-blocked ones error. Global
  transactions stay on for every other write
- **Document locking is disabled** CMS-wide (`lib/cms/no-document-lock.ts`,
  mapped over every collection + global in `payload.config.ts`). Payload's
  lock check (`checkDocumentLockStatus`) runs a **req-less** query on every
  save/delete, which checks out a second pool connection inside the operation's
  transaction — on the small serverless pool that starves and the save 500s
  ("Failed query: … payload_locked_documents …"). The trade-off is no
  "another user is editing this document" warning
- **Storage:** all collections live in the dedicated **`cms` Postgres schema**
  (least-privilege `payload_cms` role); media binaries go to the public-read
  `cms-media` Supabase Storage bucket via the S3 adapter
- **Config:** `apps/nextjs/src/payload.config.ts`; collections in
  `apps/nextjs/src/payload/collections/`, globals in `payload/globals/`
- **Types:** generated into `packages/cms` (`@acme/cms`) by `pnpm cms:gen-types`
  (Prettier-formatted). Payload's boot-time/hot-reload type generation is off
  (`typescript.autoGenerate: false`), so run it yourself after changing a
  collection or global; schema changes need a committed migration
  (`pnpm cms:migrate:create`). In the kit's repository `pnpm test` fails when
  the config and the newest migration snapshot differ
  (`payload/migration-snapshot.test.ts`); in an app it reports the difference
- **Plugins:** SEO (posts/videos/audio/photos/pages/events/locations/series),
  Nested Docs (categories, pages, space-groups), Form Builder (forms +
  form-submissions), Stripe (signature-verified webhook only), S3 storage
- **Edit page tabs** (no schema change, unnamed tabs): `contentTabs` in
  `lib/admin/content-tabs.ts` (the last plugin) puts posts, videos, audio,
  photos, pages, legal, events and locations in **Content** · **SEO** tabs,
  keeping side-panel fields where they are; forms use **Fields** ·
  **Confirmation** · **Emails** · **Submissions** (`lib/admin/form-tabs.ts`);
  reviews use **Review** · **Owner Response**

## Auth & roles

There is **one** login — Supabase. Payload's local strategy is disabled;
`payload/auth/supabase-strategy.ts` authenticates every CMS request from the
caller's Supabase session and JIT-provisions a `cms.users` row (linked by
`supabaseUserId`).

- `users.roles[]` (WordPress-style): **admin** (everything, incl. Users/roles and
  Commerce), **editor** (staff: content + moderation), **author** (may enter
  `/admin`), **member** (app user; no admin access).
- **Roles decide staff access.** `profiles.is_staff` is derived from the roles —
  `true` iff the user holds admin, editor or author — and written through to
  Supabase on every admin save of a user (`sync-user-to-supabase` hook), so there
  is no separate "grant" step. Only admins can edit `roles`, and an admin can't
  remove their own `admin` role (it would lock them out). A row with no staff
  role is refused by the SSO bridge even if a stale `is_staff` says otherwise;
  re-saving the user re-syncs the flag.
- Every app signup is mirrored in as a `member` by `ensureCmsUser`
  (`lib/cms/mirror-user.ts`), so the admin Users page lists **all** app users, not
  just staff (the SSO bridge only JIT-provisions staff). Because a session can first
  appear on several paths, the mirror is wired at each: the server auth navigations
  **`/welcome`** + **`/auth/callback`**; the **`/confirm-email`** client page; the
  **paywall guest-checkout** flow (signs the buyer in client-side and unlocks
  inline — `paywall-modal.tsx` + `/confirm-email` call **`POST /api/cms/mirror-self`**,
  which mirrors the current session user); and a backstop for every other path: a
  trigger on `public.profiles` queues each new or changed account (`cms_user_sync`)
  and the **`cms-user-sync`** background job mirrors it within a minute (so Users
  stops filling if Background Jobs aren't running). All are idempotent. Run **`pnpm cms:backfill-users`** (idempotent) to catch up accounts
  created before this — or whenever a row is unexpectedly missing. Mirror failures
  log under `[mirror-user]` rather than failing silently.
- Only users with `profiles.is_staff = true` pass the SSO bridge — **the CMS API is
  staff-only today** (member-scoped collections already carry owner-scoped rules
  for the documented member-auth follow-up).
- The **first signup** is auto-flagged staff (DB trigger) and JIT-provisioned
  `admin`. Further users are invited from `/admin → Users → Create New`
  (`payload/hooks/invite-user.ts` emails an invite valid for Invite Expiry
  Days — docs/AUTH.md → Invites — and sets `is_staff`
  from the chosen roles — pick Admin/Editor/Author for a staff invite; a
  Member-only invite is an app user). To promote an existing user, change their
  role and save.
- Users are **soft-deleted** (`trash: true`); the bridge rejects trashed rows —
  restore from the admin Trash view.
- **Account editing** (docs/AUTH.md → Account settings): admin edits to a user's
  `email`, `displayName`, `firstName`, `lastName`, `phone` and `jobTitle` write through to Supabase
  (`payload/hooks/sync-user-to-supabase.ts` — email via
  `auth.admin.updateUserById`, pre-confirmed; the rest to `profiles` +
  `user_metadata`), and **Change Password** on a user's page (a modal,
  `components/users/ChangePassword.tsx` → `POST /api/cms/user-password`, admin
  role) sets a member's password without storing it, or emails them a reset
  link instead (`POST /api/cms/user-password-reset`). The other direction:
  `ensureCmsUser` keeps `cms.users.email` equal to the Supabase login email on every
  mirror call, and a `/profile` save posts `{ syncProfile: true }` to
  `/api/cms/mirror-self`, which copies display name / phone / job title from the
  member's `profiles` row.

## Access helpers (`payload/access/index.ts`)

| Helper                                  | Rule                                                         |
| --------------------------------------- | ------------------------------------------------------------ |
| `anyone`                                | Always allowed (public read)                                 |
| `isAdmin`                               | `roles` contains `admin`                                     |
| `isStaff`                               | `admin` or `editor`                                          |
| `canAccessAdmin`                        | `admin`, `editor`, or `author` may open `/admin`             |
| `isAdminOrSelf`                         | Admins: all rows; others: only `id == user.id`               |
| `ownsOrStaff(field)`                    | Staff: all rows; others: rows where `field == user.id`       |
| `publishedOrStaff`                      | Public: `_status == published`; staff: all (needs drafts)    |
| `approvedOrStaff`                       | Public: `status == approved`; staff: all (moderated content) |
| `staffFieldAccess` / `adminFieldAccess` | Field-level: staff-only / admin-only writes                  |

## Reusable field helpers (`payload/fields/`)

| Helper                           | Adds                                                                                                           |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `slugField(from = "title")`      | Required unique indexed `slug`, auto-derived but editable                                                      |
| `accessLevelField()`             | Sidebar select `accessLevel`: `public` / `members` / `premium`                                                 |
| `commentsEnabledField(default?)` | Sidebar checkbox gating the shared `comments` system                                                           |
| `linkField(name?, opts?)`        | Group: `url` + `newTab` (± `label`, `appearance`)                                                              |
| `destinationField(name?)`        | Deep-link group: internal doc (pages/posts/videos/audio/series/events/locations) \| app screen \| external URL |

## Rich text on the site

Every `richText` field is rendered by one component, `RichText` from
`@acme/ui/rich-text` (the kit's article pages use it through `CmsRichText`),
so a post, an event, a legal document, a docs page and a module's own content
all show the formatting written in the editor: headings, lists, check lists,
quotes, dividers, links, alignment, indents and uploads. Internal links and
relationships point at the linked document's page (`CONTENT_PATHS`). See
`docs/DESIGN-SYSTEM.md` §4.12.

If you add editor **blocks** to a field (`BlocksFeature`), add a converter for
each block to `richTextConverters` in `packages/ui/src/rich-text.tsx`; a block
without one is left out of the page.

## Shared collection hooks (`payload/hooks/`)

| Hook                            | Effect                                                                                                                                                                                                                                                                                                                                                                                    |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `assignOwner(field)`            | Forces the owner field to the requesting user on create (staff/Local API may override)                                                                                                                                                                                                                                                                                                    |
| `requireCommentsEnabled`        | Rejects comments whose target has `commentsEnabled: false`                                                                                                                                                                                                                                                                                                                                |
| `uniquePolymorphic(...)`        | One row per owner + polymorphic target (open reports)                                                                                                                                                                                                                                                                                                                                     |
| `incrementReportCount`          | Denormalizes `reportCount` onto the reported doc                                                                                                                                                                                                                                                                                                                                          |
| `invite-user`                   | On staff-created Users rows: invite email (`/invite/{token}`, Invite Expiry Days) + `is_staff` from the chosen roles                                                                                                                                                                                                                                                                      |
| `sync-user-to-supabase`         | On admin Users updates: write email / display name / phone / job title through to Supabase Auth + `profiles`                                                                                                                                                                                                                                                                              |
| `notify-contact-change`         | On Users updates (member sync or admin edit): email the member a masked "phone number changed" security notice (best-effort)                                                                                                                                                                                                                                                              |
| `sync-with-providers` (billing) | afterChange on plans/coupons → each payment provider's `syncPlan`/`syncCoupon` (Stripe: create/update product, **recreate + archive** immutable prices/coupons, coupon `active` ↔ promotion code active); status lands on `syncStatus`/`syncError`. afterDelete → `deletePlan`/`deleteCoupon` (Stripe: archive product/price; deactivate promotion code + delete coupon), failures logged |
| `validate-custom-fields`        | Validates `users.customFields` against the `profile-fields` global                                                                                                                                                                                                                                                                                                                        |

## Admin sidebar: sections, not free-text groups

The `/admin` sidebar is built from a fixed list of **sections** in
`@acme/mod-kit` (`ADMIN_SECTIONS`): Content, Community, People, Sales, Support,
Operations, Commerce, Marketing, Insights, Channels, then Settings and System.
A section with nothing in it isn't shown. A collection or global never sets
`admin.group` to a string by hand:

```ts
import { childOf, inSection } from "@acme/mod-kit";

admin: { ...inSection("content", 20), useAsTitle: "title" }, // a link in Content
admin: { ...childOf("series"), useAsTitle: "title" }, // no link; Series stays active
```

- `inSection(section, order)` places a link (lower order first; core content
  uses 10–100, the shared libraries 900+).
- `childOf(parentSlug)` gives a collection or global its pages without a link
  of its own (`admin.group: false`); the parent's link is the active one on
  the child's pages. Today: `lessons` → `series`, `community-spaces` →
  `space-groups`, `enrollments` and `feed-tokens` → `users`, `tag-groups` →
  `categories`, `form-submissions` → `forms`, `native-navigation` →
  `nav-items`. A child's edit page shows a breadcrumb through its parent
  record (`family/ParentBreadcrumb.tsx`: Series / Intro to Pottery / Lesson).
- **Family tabs** (`lib/admin/families.ts`, `family/FamilyTabs.tsx`): sibling
  lists that share one sidebar link show tabs under the page title —
  Categories · Tag Groups, Space Groups · Spaces, and Navigation's Web App ·
  iOS & Android App. Add a family there and set each member's
  `admin.components.Description` to `FamilyListDescription`.
- The sidebar itself is `payload/components/AdminNav.tsx`, rendering the pure
  model in `lib/admin/nav-model.ts`: Home, the sections, a **Modules** zone
  (one group per module that keeps its own pages), then Settings and System.
  Only one group is open at a time, and none on Home until the user opens one.
- **Count pills** (`lib/admin/nav-badges.ts`): open reports, failed push
  notifications and failed background jobs, plus what modules add. A closed
  group shows the sum of its links' counts. Counts are read as the signed-in
  user, cached for 60 seconds, and left out when they take over 1.5 seconds.
- **Who sees what** (`lib/admin/role-visibility.ts`, PLAN §25): admins see
  every section; editors see Content, Community, Marketing, Channels (not
  Navigation or AI Agents) and the Modules zone; authors see Content only.
  Access backs it: the settings globals, Theme Settings, Navigation and the
  native tab bar are saved by admins only; authors create posts and edit
  their own, and can upload media.
- **Background Jobs** (Payload's `payload-jobs` collection) is listed
  read-only under System for admins, with saved views **Failed** and
  **Waiting** and an **Error** column (why it stopped). A failed job has **Retry** (its page, and ⋯ **Retry
  Selected** on the list): a fresh copy with the same task, input and queue
  is queued and the failed one removed (`/api/cms/jobs/retry`,
  `lib/admin/jobs.ts`), so it gets Payload's full retry count again.
- **View as User** (Users → ⋯; admins, member accounts only) opens
  `/admin/view-as/:id`: a read-only page of what that member sees in the
  app (account, profile, tags, workspaces, saved items, activity, a link to
  billing's support view). It never signs in as them; each view is audited.
- **AI Agents** (`/admin/ai-agents`, Channels; admins) appears once the MCP
  server has a signing secret: its address and the connected clients, with
  Revoke (docs/MCP.md → Connecting a client).
- The gear at the foot of the sidebar (`nav/SettingsMenu.tsx`) links All
  Settings, Modules, Updates, Your Account and **Your App Profile** (`/profile`,
  where anyone changes their own name, email and password).
- Admin chrome: the header shows the person's profile photo (else their
  initials; `admin.avatar`), dates read `MMM d, yyyy h:mm a`, page titles end
  "– Dream Admin" (`APP_NAME`), and the document **API** tab is for admins only
  (`lib/admin/api-tab.ts`). **All Settings**
  (`/admin/settings`) and **Connections** (`/admin/connections`) are custom
  pages in the Settings section (docs/MODULES.md → Module pages, All Settings
  and Connections).

- **Saved views and Group By** (`lib/admin/list-views.ts`): the kit's lists
  have Payload's **Presets** control (query presets), and the lists where it
  helps have **Group By**. The seed adds shared views every site starts with
  (Users: Members, Staff, Invited, Suspended; Reports: Open; Push
  Notifications: Scheduled, Failed; Series by kind; Drafts on each content
  type; Private Feeds: Active, Revoked; Modules: Enabled, Disabled).
  Categories, Tags, Space Groups and Forms have the control with no seeded
  views. All staff see them; admins can change or remove them; anyone can
  save their own. `pnpm cms:seed` on an existing site adds only the ones
  that are missing. The set of lists with saved views is a stored enum
  (`SAVED_VIEW_COLLECTIONS`): changing it needs a Payload migration.

- **Consistency test** (`payload/config-consistency.test.ts`, PLAN §14.6):
  `pnpm test` loads the whole Payload config and fails when a list or
  settings page has no description, a list has no page title, a label isn't
  Title Case or miscases an acronym ("Url", "Sso", "Github"), a list sits in
  an unknown sidebar section, or a short field a list searches isn't
  indexed, or a kit admin component (`~/…#Export`) has no entry in the
  generated import map (regenerate it with `pnpm with-env payload
generate:importmap` from `apps/nextjs`). Lists without a natural name get a title from a linked virtual
  field (Enrollments → the course, Subscriptions → the plan, Form
  Submissions → the form).

Where each collection and global sits:

| Section   | Links (in order)                                                                                            |
| --------- | ----------------------------------------------------------------------------------------------------------- |
| Content   | Posts · Videos · Audio · Photos · Series · Events · Locations · Docs (module) · Categories · Media          |
| Community | Space Groups · Community Posts · Comments · Reviews · Reports                                               |
| People    | Users                                                                                                       |
| Commerce  | Plans · Coupons · Subscriptions · Billing Settings (all from the billing module)                            |
| Marketing | Push Notifications (`notifications`) · Banners · Forms                                                      |
| Channels  | Pages · Legal Pages (`legal`) · Navigation (`nav-items`) · App Onboarding (`onboarding`)                    |
| Settings  | All Settings · Site Settings · Theme Settings · Authentication · Profile Fields · Connections · AI Settings |
| System    | Modules (`kit-modules`) · Updates · Background Jobs · Site License                                          |

Labels changed; **slugs and URLs did not** (the renames in
`docs/design/admin-navigation/PLAN.md` §16 are a later release). The group
headings below (Content group, People group, …) describe the data, not the
sidebar.

---

## Content group

### `posts` — editorial blog posts

Long-form articles with drafts + scheduled publishing. **Fields:** `title`\*,
`slug`, `excerpt`, `body` (richText), `featuredImage`/`cardImage`/`gallery`
(media), `author` + `coAuthors` (users), `categories`, `tags`, `relatedPosts`,
virtual `readingTime`/`authorName`, `accessLevel`, `featured`,
`commentsEnabled`, `publishedAt`, join `comments`. **Access:** read
`publishedOwnOrStaff("author")` (an author also sees their own drafts);
create `isWriter` (staff and authors; an author's post is always theirs);
update/delete `staffOrOwnAuthor("author")`; only staff change the author.
Drafts (max 25) · live preview · trash · folders.

### `videos` — landscape videos & vertical shorts

One collection, discriminated by `orientation` (`landscape`/`vertical`) and
`sourceType` (`url`/`upload`/`mux`/`youtube`/`vimeo`). **Fields:** `title`\*,
`slug`, `description`, `body`, `aspectRatio`, conditional `url`/`videoFile`,
`thumbnail` + `verticalThumbnail` + `previewClip`, `duration`, `captions[]`,
`chapters[]`, `series` + `episodeNumber`/`seasonNumber`, `categories`, `tags`,
`accessLevel`, `featured`, `commentsEnabled`, `publishedAt`. **Access:** read
`publishedOrStaff`; write `isStaff`. Drafts · trash · folders.

### `audio` — podcast/audio episodes (upload collection)

The row **is** the audio file (S3); RSS-ready. **Fields:** `title`_, `slug`,
unique `guid`, `subtitle`, `description`, `body` (show notes), `coverArt`,
`duration`, `episodeNumber`/`seasonNumber`, `episodeType`
(`full`/`trailer`/`bonus`), `explicit`, `transcript` + `transcriptFile`,
`chapters[]`, `soundbites[]`, `series` (podcast shows), `itunesBlock`,
`categories`, `tags`, `accessLevel`, `featured`, `commentsEnabled`,
`publishedAt`. **Access:** read `anyone` (no drafts — filter by
`publishedAt`/`accessLevel`; premium episodes are served via `feed-tokens`);
write `isStaff`. Upload `audio/_` · trash · folders.

### `photos` — photo content section (upload collection)

The row **is** the image (distinct from general `media`); albums via `series`
(`kind: album`). **Fields:** `title`_, `slug`, `caption`, `altText`, `credit`,
`takenAt`, `location`, `album`, `categories`, `tags`, `accessLevel`,
`featured`, `commentsEnabled`, `publishedAt`. **Access:** read `anyone`; write
`isStaff`. Upload `image/_` (thumbnail/card/hero sizes, focal point) · trash ·
folders.

### `series` — series, seasons, playlists, albums, podcast shows, courses

Groups episodic media, discriminated by `kind`
(`series`/`season`/`playlist`/`album`/`podcast`/`course`). **Fields:** `title`_,
`slug`, `kind`_, `description`, `coverArt`/`featuredImage`, `parentSeries`,
`categories`, `tags`, `accessLevel`, `requiredPlans` (premium gating),
`displayOrder`, `featured`; conditional **`podcast` group** (full channel-level
RSS metadata: iTunes author/owner/category, artwork, `podcastGuid`, funding,
`isPrivate` members-only feed, …) and **`course` group** (`instructors`,
`dripEnabled` + `dripAnchor`, `certificateOnComplete`, `estimatedHours`); joins
`videoEpisodes`/`audioEpisodes`/`lessons`. **Access:** read `publishedOrStaff`;
write `isStaff`. Drafts · trash · folders.

The edit page is tabs: **Overview** · the children for its kind (**Lessons**
for a course, sorted by each lesson's `order`; **Episodes** for a podcast show
or album; **Videos** for a season or playlist; a plain series shows both) ·
**Access** (`requiredPlans`) · **Media** · **SEO**. A tab that can't apply to
the kind is hidden (`admin.condition`). Slug, access level, kind, categories,
tags, display order and featured are in the side panel. Series places the SEO
plugin's `meta` fields itself (`@payloadcms/plugin-seo/fields`) to give them a
tab, so it isn't in the plugin's `collections` list; the stored `meta` group
is the same.

### `lessons` — course lessons with drip release

Belong to a `series` of `kind: course`. **Fields:** `title`_, `slug`, `course`_,
`module`, `order`, `content` (richText), `video`/`audio` refs, `attachments`,
`duration`, `preview` (free preview bypasses gating), `dripType`
(`none`/`scheduled`/`relative`) with `releaseAt`/`releaseAfterDays`, `dripMode`
(`gate_content`/`notify_only`), `notifyPush`/`notifyEmail`, virtual `unlocksAt`.
**Access:** read `publishedOrStaff`; write `isStaff`. Drafts · trash · folders.

### `locations` — places (venues, stores, offices)

**Fields:** `name`\*, `slug`, `shortDescription`, `description`, `address` group
(street/city/region/postalCode/country), `coordinates` (point), `hours[]`,
`phone`/`email`/`website`, `priceRange`, `amenities`, `featuredImage`/`gallery`,
`locationType` (category), `tags`, read-only `ratingAverage` (denormalized from
approved reviews), `temporarilyClosed`, `featured`, `commentsEnabled`; joins
`reviews`/`events`. **Access:** read `publishedOrStaff`; write `isStaff`.
Drafts · live preview · trash · folders.

### `events` — scheduled events

Editorial `_status` (drafts) is independent from lifecycle `eventStatus`
(`scheduled`/`rescheduled`/`cancelled`/`sold_out`). **Fields:** `title`_,
`slug`, `shortDescription`, `description`, `eventType` (category), `startsAt`_,
`endsAt`, `allDay`, `timezone`, `recurrence` group, `isVirtual` →
`location`/`virtualUrl`, `featuredImage`/`gallery`, `isFree` →
`price`/`currency`, `ticketUrl`, `capacity`, `registrationRequired`,
`organizer`/`speakers` (users), `featured`, `commentsEnabled`, `publishedAt`.
**Access:** read `publishedOrStaff`; write `isStaff`. Drafts · live preview ·
trash · folders.

### `categories` — hierarchical taxonomy

Nested Docs plugin maintains `parent`/`breadcrumbs`. **Fields:** `title`\*,
`slug`, `description`, `icon`, `color`, `image`, `featured`, `displayOrder`.
**Access:** read `anyone`; write `isStaff`.

### `tags` + `tag-groups` — flat tags with optional facets

Content tags + member interests (distinct from the Supabase plan-name
`public.tags`). **Fields:** `title`\*, `slug`, `group` (→ `tag-groups`),
`description`; tag-groups add `displayOrder`. **Access:** read `anyone`; write
`isStaff`.

### `media` — general upload store

Referenced everywhere (images/video/audio assets). **Fields:** `alt`_,
`caption`, `credit`, read-only `blurDataURL` (LQIP generated on upload),
`tags`. **Access:** read `anyone`; write `isStaff`. Upload `image/_`,
`video/_`, `audio/_` (thumbnail/card/hero, focal point) · trash · folders.

---

## Community group

### `space-groups` — top-level community sections

Circle-style sections; Nested Docs hierarchy. **Fields:** `name`\*, `slug`,
`description`, `icon`, `accessLevel`, `requiredPlans`, `order`; join `spaces`.
**Access:** read `anyone` (the app gates by `accessLevel`/`requiredPlans`);
write `isStaff`. Trash.

### `community-spaces` — spaces/channels

**Fields:** `name`\*, `slug`, `spaceGroup`, optional `parentSpace`,
`description`, `image`, `accessLevel`, `requiredPlans`, `postingPolicy`
(`members`/`moderators`/`admins`), `moderators`, `order`; join `posts`.
**Access:** read `anyone`; write `isStaff`. Trash.

### `community-posts` — member-authored wall posts

Distinct from editorial `posts`; no drafts — moderation via plain `status`
(`published`/`pending`/`hidden`/`flagged`, staff-only writes). **Fields:**
`author`\* (auto-assigned), `space`, optional `title`, `body` (richText),
`media[]`, `link` (destination), `tags`, `accessLevel`, `commentsEnabled`
(default true), staff-only `pinned`, read-only `reportCount` (recounted when a
report is filed), virtual `authorName`, `publishedAt`;
joins `comments`/`reports`. **Access:** read published-or-staff; **create any
authenticated user** except a suspended or banned member
(`refuseBlockedMembers`); update/delete `ownsOrStaff("author")`. Hook
`assignOwner("author")`. Trash.

### `comments` — one threaded comment system

Polymorphic `target` → community-posts, posts, videos, audio, photos, events,
locations; replies via `parent`. **Fields:** `author`_ (auto-assigned),
`target`_, `parent`, `body`\*, staff-only `status`
(`pending`/`approved`/`spam` — `spam` is labelled **Hidden** in /admin),
read-only `reportCount`, staff-only `isPinned`, `editedAt`; join `replies`.
**Access:** read `approvedOwnOrStaff("author")` (Approved comments, plus a
member's own in any status); **create any authenticated user** except a
suspended or banned member (gated by the target's `commentsEnabled` via
`requireCommentsEnabled`); update/delete `ownsOrStaff("author")`. Trash.

**Moderation:** a comment's page has **Approve** / **Hide**, and the list's ⋯
menu **Approve Selected** / **Hide Selected** (Hide asks first); both call
`/api/cms/moderation` as the staff member (admins and editors). Seeded saved
views **Pending** and **Hidden**; pending comments show as a sidebar pill and
the `core:comments-pending` alert. **Settings → Community → Comments
Need Approval** (off by default): on, a member's new comment starts Pending
(`startPendingWhenRequired`); staff comments never wait.

### `reports` — moderation queue

One **open** report per reporter+target (`uniquePolymorphic`); filing
increments the target's `reportCount`. **Fields:** `reporter`_ (auto-assigned),
`target`_ (community-posts/comments), `reason`\*
(`spam`/`harassment`/`hate`/`nudity`/`violence`/`misinformation`/`other`),
`details`, `status` (`open`/`reviewing`/`actioned`/`dismissed`), `resolution`
(`none`/`hidden`/`deleted`/`warned`/`suspended`/`banned`),
`resolvedBy`/`resolvedAt`; a side-panel **Reported Content** card (the
target's text, author, whether it is in the Trash, and how many reports it
has). **Access:** create any authenticated user; read/update/delete
`isStaff`.

**Moderation:** status, resolution and the resolved fields are read-only on
the form; the report's **Resolve** / **Dismiss** buttons set them, and its ⋯
menu has **Remove Content** (moves the comment or post to the Trash) and
**Suspend User** (sets the author's Account Status to Suspended), each
behind a confirmation that names the content. All four go through
`/api/cms/moderation` (`lib/admin/moderation.ts`) and run as the staff
member, so Payload's access rules apply.

---

## People group

### `users` — members & staff (auth collection)

SSO from Supabase (`supabaseStrategy`, local strategy disabled). The page is
tabs plus a short side panel:

| Where             | Fields                                                                                                                                                                                                                       |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Side panel**    | `avatar`, admin-only `roles[]`\*, staff-only `memberStatus` (`active`/`invited`/`suspended`/`banned`), read-only `lastActiveAt`, and a closed **Technical** group with the read-only `supabaseUserId` and `stripeCustomerID` |
| **Profile**       | `displayName`, `name`, `username`, `firstName`/`lastName`, `pronouns`, `coverImage`, `headline`, `bio`, `location`, `website`, `company`/`jobTitle`, `socialLinks`, `interests` (tags), `profileVisibility`, `customFields`  |
| **Contact**       | `email`, phone, Phone Verified (read-only), DOB, timezone, language, address                                                                                                                                                 |
| **Preferences**   | push/SMS/marketing opt-ins, `notificationPreferences`, `onboardingCompleted`                                                                                                                                                 |
| **Tags**          | staff-managed `tags`, and the User Tags panel (`tagsManager`: plan and billing tags in `public.user_tags`)                                                                                                                   |
| **Enrollments**   | join → `enrollments` (Add New opens a drawer)                                                                                                                                                                                |
| **Private Feeds** | join → `feed-tokens`                                                                                                                                                                                                         |
| **Subscriptions** | join → `mod-billing-subscriptions`, read-only. Added by the **billing module** (a collection tab with `target: "core"`, docs/MODULES.md), so it goes when billing is removed                                                 |

On **Create New**, the invite's email is asked for above the tabs
(`InviteEmailField`; it edits the same `email`). Admins get a **Change
Password** button next to Save (in the ⋯ menu on phones). Enrollments and
Private Feeds have no sidebar link: they are children of Users (`childOf`),
and their breadcrumb runs through the member. `email` is admin-only to update and, like
`displayName`/`firstName`/`lastName`/`phone`/`jobTitle`, writes through to Supabase on save
(`sync-user-to-supabase` hook); `roles` (admin-only) writes through as
`profiles.is_staff`. **Access:** admin panel
`canAccessAdmin`; create `isAdmin` (triggers the invite hook); read/update
`isAdminOrSelf`; delete `isAdmin`. Trash (soft delete; bridge rejects trashed).

Push tokens are not a CMS collection: devices register in
`public.mod_notifications_push_tokens` (one row per device token, moved to the
signed-in user by `mod_notifications_register_push_token`). The former
`device-tokens` collection was never read and has been removed.

**Actions in /admin (admins, PLAN §11.2):** the list's ⋯ has **Add Tag to
Selected**, **Resend Invites to Selected** (skips anyone who already joined)
and **Backfill Users** (`lib/cms/backfill-users.ts`, the same as
`pnpm cms:backfill-users`), each behind a confirmation; a user's ⋯ has
**Copy User ID**, **Change Password** and **View as User**. Account Status
sits above Roles in the side panel; roles can't be bulk-edited and an admin
can't trash their own account.

### `feed-tokens` — private podcast feed tokens

Labelled **Private Feeds**; managed from a member's page (Users → Private
Feeds tab), with no sidebar link of its own.
Opaque per-member tokens embedded in private RSS URLs. **Fields:** read-only
unique `token`_ (UUID default), `user`_, `show` (podcast series), `revoked`,
`lastAccessedAt`. **Access:** create any user; the rest `ownsOrStaff`.

### Favorites — moved to `public.content_favorites` (RLS)

There is no CMS `favorites` collection. Saves across **all** content collections
live in the Supabase RLS table `public.content_favorites` (`(user_id,
collection, item_id)`, own-row RLS) so they also work for **anonymous** users —
see `docs/ERD.md` and `packages/app/src/hooks/use-favorites.ts`. It's the one
table anonymous sessions may write.

### `enrollments` — course enrollment + progress

Anchor for drip/gating; unique `[user, course]`. **Fields:** `user`_, `course`
(series `kind: course`), `enrolledAt`_, `status`
(`active`/`completed`/`refunded`/`expired`), `source`
(`purchase`/`subscription`/`free`/`manual`) → optional `subscription`,
`progress[]` (lesson, completedAt, percent). **Access:** read `ownsOrStaff`;
write `isStaff`.

### `reviews` — moderated ratings

For locations/events. **Fields:** `author`_ (auto-assigned), `target`_,
`rating`\* (1–5), `title`, `body`, `photos[]`, staff-only `status`
(`pending`/`approved`/`rejected`), read-only `helpfulCount`, staff-only
`verifiedVisit` and `response` group. **Access:** read `approvedOrStaff`;
create any user; update/delete `ownsOrStaff("author")`. Trash.

---

## Commerce group

### `plans` — billing catalog (authored here, pushed to the payment providers)

`mod-billing-plans`, owned by the billing module (docs/BILLING.md). Tabs (unnamed
— fields stay at the document root): **Plan**, **Subscribers**, plus one per
payment provider adapter.

**Fields:** `name`_, `active`, unique `slug`, `description`, `pricingType`_
(`recurring`/`one_time`) → `interval`/`intervalCount`, `unitAmount`\*,
`currency`, `trialDays`, `introOffer` group (enabled, introAmount,
introInterval, introPeriods — an auto-applied coupon at web checkout),
`entitlement` (`members`/`premium` — written onto each purchase),
`features[]`, `badge`, `highlighted`, `displayOrder`; sidebar sync state
(`skipSync`, `syncStatus`, `syncError`, `lastSyncedAt`); joins `subscriptions`,
`coupons`. The **Stripe** tab (billing-adapter-stripe) holds the read-only
`stripeProductId`, `stripePriceId`, `stripeIntroCouponId`. **Access:** read
`anyone`; write `isAdmin`. Hook `syncPlanWithProviders` (Stripe prices are
immutable — a changed amount/interval recreates + archives); deleting runs
`retirePlanWithProviders` (Stripe archives the product + price; existing
subscriptions keep renewing).

### `coupons` — discounts & promotion codes

**Fields:** `name`_, `discountType`_ (`percent_off`/`amount_off`), `value`_,
`currency`, `duration`_ (`once`/`repeating`/`forever`) →
`durationCount`/`durationUnit`, `maxRedemptions`, `redeemBy`, `minimumAmount`,
read-only `timesRedeemed`, `active`, `appliesTo` (plans), customer-facing
`code`, `isWelcomeOffer` (at most one active); sidebar sync state; the
**Stripe** tab holds the read-only `stripeCouponId`, `stripePromotionCodeId`.
**Access:** read `anyone`; write `isAdmin`. Hook `syncCouponWithProviders`
(recreate-on-change, like prices; `active` off deactivates the promotion code,
on reactivates it; a renamed/cleared `code` retires the old one); deleting runs
`retireCouponWithProviders` (Stripe deactivates the code and deletes the coupon —
existing subscriptions keep the discount).

### `subscriptions` — read-only copy of purchases

A read-only projection of `public.mod_billing_subscriptions` (the source of
truth), written only by payment providers' webhooks through billing's
`projectSubscriptionToCms` after they apply a newer event (Stripe:
`POST /api/mod/billing-adapter-stripe/webhook`); keyed by (`provider`,
`providerSubscriptionId`). **Fields (all read-only):** `user`, `plan`,
`coupon`, `status` (`trialing`/`active`/`past_due`/`canceled`/`churned`/`paused`),
period/trial dates, `cancelAtPeriodEnd`, `canceledAt`,
`lastPaymentAt`/`lastPaymentAmount`, `provider`, `providerSubscriptionId`,
`providerCustomerId` (billing 1.x's hidden `stripeSubscriptionID` /
`stripeCustomerID` are still written for Stripe). **Access:** read
`ownsOrStaff`; create/update/delete denied. (RLS clients read
`mod_billing_entitlements` — see `ERD.md`.)

---

## Marketing group

### `pages` — block-composed marketing pages

Launch UI blocks: **hero | items (features) | logos | stats | cta | faq |
prose**. **Fields:** `title`\*, `slug`, `layout` (blocks), `showInNav`,
`publishedAt`. **Access:** read `publishedOrStaff`; write `isStaff`. Drafts +
live preview (mobile/tablet/desktop breakpoints) · trash. Nested Docs
hierarchy. (Legal documents live in the System-group `legal` collection, not
here.)

### `onboarding` — the app's welcome slides

What people see when they open the iOS or Android app signed out (App
Onboarding, `apps/expo/src/app/(auth)/welcome.tsx`). **Log in** and **Sign up**
are fixed on every slide.

**Fields:** `layout`\* (`brand` = the app icon with a centered heading,
`picture` = a headline above a picture), `title`\*, `body`, `image`,
`pictureLabel` (small label on the picture), `highlight` ("Large Line" under the
picture), `secondaryCta` ("Text Link": label + destination, opened on the
website inside the app), `order`\*, `backgroundColor` (hex; text turns light or
dark to stay readable), `active`. `animation`, `cta` and `isFinalSlide` are kept
in the data but hidden: the app draws no such part. **Access:** read `anyone`;
write `isStaff`.

- The app reads the active slides each time it opens (`useWelcomeSlides`,
  `packages/app/src/welcome-slides.ts`), so an edit needs no new build. There
  are no drafts: a saved, active slide is live.
- The last slides are kept on the phone, so they show at once and offline. With
  no active slides, or on a first launch offline, the app shows its icon and
  name.
- Pictures: PNG, JPEG or WebP (the app can't draw SVG). A picture slide without
  one shows a simple drawing of a phone.
- A new site is seeded with three neutral slides. A site that updates to this
  version gets none, so its app shows the icon and name until staff add some.

### `banners` — in-app promos/announcements

**Fields:** `title`_, `body`, `image`, `icon`, `variant`_
(`info`/`promo`/`warning`/`announcement`), `link` (with label/appearance),
`placement`\* (`home`/`global`/`content`/`onboarding`), `targetPlatform[]`,
`audience` (`all`/`guests`/`members`), `startsAt`/`endsAt` window, `priority`,
`dismissible`, `active`. **Access:** read `anyone`; write `isStaff`.

### `notifications` — staff-authored multi-channel sends

**Fields:** `title`_, `body`, `image` (rich push), `deepLink`, `data` (json),
`channel[]`_ (`push`/`email`/`sms`/`in_app`), `smsBody` (≤160), `audience`\*
(`all`/`segment`/`users`) → `segment`/`targetUsers`, `scheduledAt`, read-only
`sentAt`/`sentCount`/`openCount`, `status`
(`draft`/`scheduled`/`sending`/`sent`/`failed`), read-only `attempts`.
**Access:** all `isStaff`. Trash. **In /admin:** a side-panel **Preview**
(the message as a phone shows it, with the app name from Theme Settings,
updated as you type) and **Send Test to Me** (⋯ menu on phones), which sends
what is in the form, saved or not, to the editor's own devices only:
`/api/cms/notifications/test` reads their push tokens with their own
Supabase session (RLS read-own). The form is in **Message** · **Audience** ·
**Schedule** tabs; Audience shows how many members the audience reaches
(`/api/cms/notifications/reach`, staff-only, a count from the same SQL the send
uses via `countAudience` in `@acme/mcp`). **Delivery:** a `scheduled` notification whose
`scheduledAt` has passed is sent by the `dispatch-notifications` Payload job
(`payload/jobs`, scheduled every minute with 3 task retries, exponential backoff;
Supabase Cron runs the Jobs Queue). `POST /api/cms/notifications/dispatch`
(cron-secret-guarded) runs the same worker on demand. Each due notification is
claimed atomically, so overlapping runs never send twice; in-app rows go in with
one set-based, idempotent RPC (`mod_notifications_broadcast`) and push tokens are
paged, so audiences of any size are complete.
It resolves the audience (all / `targetUsers` via `cms.users.supabaseUserId` /
`segment` `{ tags: [...] }`) to Supabase user ids, fans out Expo push and inserts
in-app feed rows (`public.mod_notifications`), then writes back
`sentAt`/`sentCount`/`status`. The worker core lives in `@acme/mcp`
(`dispatch/run-dispatch.ts`); staff can author/schedule these from the MCP too
(`notify_schedule`). Edge-function delivery is not used (the worker needs both
the Payload Local API and the service-role `public` client).

**Retries and recovery.** A failed send increments `attempts` and puts the
notification back to `scheduled`, so the next run (a minute later) tries again;
after 5 attempts it is marked `failed`. Setting a `failed` notification back to
`scheduled` in /admin resets `attempts` to 0. A notification left in `sending`
by a run that crashed mid-send is taken over once its `updatedAt` is 10 minutes
old (the claim — `lib/cms/claim-notification.ts` — accepts those rows too), and
the crashed run counts as an attempt. In-app rows never duplicate on a retry;
push is at-least-once, so a retry can re-push devices the failed attempt
already reached.

**Push receipts.** After each Expo batch the worker stores the returned push
ticket ids (with the token each went to; no message content) in the
server-only `public.mod_notifications_push_tickets` (RLS on, no policies), and
removes tokens Expo already reports as `DeviceNotRegistered`. The
`push-receipts` Payload job (every 15 minutes, `dispatch/push-receipts.ts` in
`@acme/mcp`) fetches the receipts of tickets older than 15 minutes
(`/push/getReceipts`, ≤1000 ids per request), deletes the tokens whose receipt
is `DeviceNotRegistered` (unless the device registered again since), then
deletes the processed tickets. Tickets older than 24 hours are deleted unread,
since Expo keeps receipts for 24 hours. On sign-out the mobile app unregisters
its token (`mod_notifications_unregister_push_token`), so a shared device stops
receiving the previous account's pushes.

### `forms` + `form-submissions` (plugin)

Form Builder plugin: staff author forms (text/textarea/email/select/checkbox/
number/message fields); submissions are publicly creatable, staff-read.
A form's edit page has Fields · Confirmation · Emails · Submissions tabs (the
last lists that form's submissions); Form Submissions sits under Forms in the
sidebar (`childOf("forms")`).

---

## System group

### `legal` — legal documents (/legal)

Terms of Service, Privacy Policy, DPA, cookie policy, … — plain rich-text
documents rendered under **`/legal/<slug>`** inside a table-of-contents shell
(sidebar lists every published document, Upwork-legal-style; `/legal` is the
index). **Fields:** `title`\*, `slug`, `content`\* (richText),
`effectiveDate`, `order` (TOC position, asc). **Access:** read
`publishedOrStaff`; write `isStaff`. Drafts (+ scheduled publish) · live
preview · trash · SEO plugin. Seeded docs: `terms-of-service`,
`privacy-policy` (placeholders — replace before launch). The old top-level
`/terms` + `/privacy` routes 301 to the /legal equivalents (next.config).

---

## Modules group

### `kit-modules` — installed modules and their settings

One row per installed module, created and updated only by the boot reconcile
(`lib/mod/reconcile-nav.ts`). This collection is the whole **Modules** screen
(docs/MODULES.md → Admin panel + automatic updates): its list adds Version
(update available), Source and Enabled/System cells, a module-ops status
banner and an **Install Module** button beside the title (where other
collections show Create New) that opens the catalog drawer; each module's page
adds a sidebar **Module** panel with Update and Remove. They live in
`payload/components/modules/` and dispatch module-ops through
`/api/modules/*` (admin only). The old `/admin/modules` view redirects here.

- **Fields:**
  - Framework-owned: `slug`, `name`, `version`, `system`, and the hidden
    `accessCheck` (the module's access-check SQL function). They're
    list columns and API data; on the module's page they show in the sidebar
    panel instead of as form fields.
  - Staff-owned: `enabled` (the runtime on/off switch, in the sidebar).
  - UI-only: `source` (list column), `moduleInfo` (sidebar panel),
    `noSettings` (placeholder for modules without settings).
- **Each module's page is also its settings screen** (docs/MODULES.md →
  Settings live on the module's page):
  - a `mod_<slug>` group of the module's `defineModuleSettings` fields, shown
    only on that module's row (read: staff, or anyone for `publicRead`;
    update: admin);
  - and/or the module's own `./admin` settings component.
- `/admin/module-settings/<slug>` redirects to the row.
- The old `/admin/globals/mod-<slug>-settings` URLs redirect there too. Saved
  legacy globals are copied onto the row once (`settingsCopied`).
- **Access:** read is anyone (the native menu reads it); update is admin;
  create and delete are framework-only.

### `nav-items` — the CMS-driven app menus ("Navigation")

Shown in `/admin` as **Navigation** (the slug stays `nav-items`). One row per
menu entry. Manifest `nav` defaults are seeded once; staff own `label`,
`icon`, `platforms`, `enabled`, order, **`audience`** and **`parent`**
afterwards.

The screen has two sections:

- **Web App** — the list table, filtered to rows with the `web` platform:
  the `/a` sidebar. Drag rows to reorder (`_order`), open one to edit it.
  **Groups:** a row with **Group** (`parent`) set is listed in
  that row's collapsible submenu (shadcn sidebar-07 style, one level deep),
  ordered by `_order`. The group row only opens and closes the submenu; it
  starts open when one of its pages is current. A module can ship a group
  (manifest nav `children`, e.g. the CRM's Leads … Tasks), and staff can make
  their own: **Create New** adds a `kind: "group"` row (a label and icon, no
  link) that other web rows can be moved under. Only those rows can be
  deleted; deleting one moves its items back to the top level. A group with
  no visible items, or whose own row is off or hidden for the user, isn't
  shown, nor are its items. Native ignores `parent` (`lib/mod/nav-tree.ts`).
- **iOS & Android App** (the family's second tab, `/admin/navigation/app`,
  `payload/components/navigation/AppNavigationView.tsx`) — the native tab bar
  editor (`NativeNavigationEditor.tsx`), saved to
  the `native-navigation` global (below). Staff drag the native rows into
  an order of their own, choose a **3- or 4-tab** bar, **hide** rows on
  native, and optionally override a row's native icons (SF Symbol / Material
  Symbol). The first N visible rows are tabs. Every visible row is listed
  (icon + name, searchable) on the app's **Search** tab (iOS) / **More** tab
  (Android), so rows past the tab bar are reachable there. On iOS 26 the
  Search tab is the system's separate Liquid Glass button: selecting it
  turns the bottom bar into a full-width search field, with the tabs
  collapsed into one button that returns to the previous tab. The Home row
  (`/home`) wears the app logo as its native icon (like Apple News' Today
  tab), so coming back from Search shows the app's mark; an SF Symbol /
  Material override replaces it. Hidden rows
  are reachable by deep link only. Save draft → Publish; the app reads only
  the published version. The first CMS seed publishes a **4-tab** menu with
  every native row visible in default order (`lib/mod/native-nav-seed.ts`),
  unless staff already saved one.

  The **web app on phones and tablets** (below `lg`) shows the same menu as a
  Liquid Glass bottom tab bar on every signed-in page (`/a/*` and the rest of
  the app shell), with the same tab count, order and hidden rows; the top
  header and the desktop sidebar are unchanged. Web differences: icons come
  from the row's Tabler `icon` (the native SF/Material overrides don't
  apply), and hrefs map to the web page (`/home` → `/a`, a module's
  native-only path → its web nav entry, `/content/posts` → `/posts`). The
  trailing round Search button turns the bar into a search field over a list
  of every row plus Profile. See `lib/mod/web-tab-menu.ts` and
  `components/glass-tab-bar.tsx`.

Per-user rules, on both platforms:

- **`audience`:** "Everyone signed in" (default), "Staff only", or "Non-staff
  only" (`members`, e.g. a client portal's own pages). Staff-only entries are
  dropped for users without `profiles.is_staff`, non-staff-only entries for
  staff: server-side on the web sidebar, and in `useNavMenu()` /
  `useNativeNav()` on native (`navAudienceAllows` in `@acme/app`). The native
  config sends `members` rows as `audience: "everyone"` plus
  `hideForStaff: true`, because installed app builds parse `audience` as a
  two-value enum.
  On the web sidebar, top-level "Staff only", "Staff and partners" and
  "Partners only" entries (with their submenus) are listed in a separate
  group at the bottom, just above the user menu (`staffOnly` from
  `buildNavTree`, `components/app-sidebar.tsx`). It is labelled **Staff**,
  or **Partner** for Partner users and staff previewing a partner company
  (`getNavGroupLabel` in `lib/mod/nav.ts`). To move a module's entry there,
  set its audience to one of those.
- A module's nav entry may name its own `check` SQL function (manifest nav
  `check`, kit ≥ 2.21.4; docs/MODULES.md → Access): the web sidebar shows it
  only while the check passes. Not stored here, so not editable.
- Entries of a module with an access check (manifest `access.check`) are also
  dropped for users the check denies.

**How the native app loads it.** `GET /api/nav/native` (public,
`lib/mod/native-nav.ts`) merges the published global with the live native
rows and module enablement; rows the global doesn't list yet (a newly
installed module) are appended, visible. The Expo app (`useNativeNav` in
`@acme/app`, `apps/expo/src/nav/`) filters it per user, drops hrefs this
build has no screen for, and caches the result per user in AsyncStorage.
Launch order: cached menu → (first launch) network → bundled defaults. A
menu fetched mid-session is stored as _pending_ and applied at the next
launch, so the tab bar never changes while someone is using it (Apple HIG;
NativeTabs also can't change its tabs while mounted). Menu changes need no
app release; a brand-new module's screens still ship in a build.

## Globals

| Global                                      | Purpose                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Read                   | Update    |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- | --------- |
| `site-settings`                             | Site chrome: General (siteName, defaultMeta), Header nav + actions, Footer columns/policies/copyright, Social handles — consumed by the Launch UI navbar/footer                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | `anyone`               | `isAdmin` |
| `community-settings` (Settings → Community) | Comment moderation: `commentsNeedApproval` (off by default; on, a member's new comment starts Pending). Versioned, with Last Changed By                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | `anyone`               | `isAdmin` |
| `mod-billing-settings` (Modules → Billing)  | Tabs: **Pricing page** (`/pricing`: heading/subheading, `billingToggleDefault`, up to 3 `featuredPlans`, Free/Enterprise tier cards, featured review, disclaimer — public read), **Tags** (billing tag groups + names, re-sync — staff), one tab per payment provider (e.g. **Stripe** checkout options — staff)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | `anyone` (pricing tab) | `isAdmin` |
| `theme-settings`                            | The site theme, for the front end **and the admin** (versioned, drafts→publish): Branding (appName, brandLink, appIcon, light/dark logos), Light/Dark color tokens, Typography (sans/serif/mono, letterSpacing), Other (radius, spacing, shadow), Admin (Admin Colors, Preview in Admin, contrast check). Serialized by `lib/theme/serialize.ts` into `<ThemeStyle />`; branding read by `getBranding()`. `ThemeStyleProvider` turns the published theme into Payload's own CSS variables for `/admin` (`lib/theme/payload-theme.ts`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | `publishedOrStaff`     | `isAdmin` |
| `profile-fields`                            | Admin-defined custom member fields (key, label, type, options, required, visibility, editableByMember, order) — drives `users.customFields` validation + profile UI                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | `anyone`               | `isAdmin` |
| `image-generation-settings`                 | **System → Image Generation.** Workspace settings for AI image generation: `enabled` (kill switch), `model` (gateway image-model slug from the `@acme/config` catalog), `systemPrompt` (art direction). Resolution order at generation time: global → env → code default. Also a **post-generation audit** (`auditEnabled`, `auditMaxAttempts`, `auditFailureAction` publish/skip, `auditModel`, `auditInstructions`) and a **Regenerate all images** button, in **Image Generation** · **Image Review** tabs (re-renders every image-enabled doc against the current settings; backed by the staff-only `/api/cms/regenerate-images` route)                                                                                                                                                                                                                                                                                                                                                                                                          | `isStaff`              | `isAdmin` |
| `authentication-settings`                   | **System → Authentication.** Front-end auth config: an **orderable** login-method list (password · magic link · email OTP · Google · Apple · Facebook · SAML SSO — drag to reorder, toggle on/off; first enabled = primary CTA), sign-up access (invite-only, email-domain allow/block, terms links + checkbox, post-login/signup redirects), security (min password length, Turnstile toggle), copy (sign-in, sign-up, the name step and the app's All set screen), and SAML SSO domain routing (tabs Account Model · Methods · Sign-Up · Security · Copy · SSO Routing). **Send Test Email** (admins) sends a sign-in email to you through Supabase (`/api/cms/auth/test-email`) to check auth emails arrive. A **UI + client-logic** layer — Supabase still gates what each method actually does. Read server-side via `getAuthSettings()` and over the public `GET /api/auth/config` (mobile). Drives `AuthFlow` (web) + the Expo auth screens. Full guide: [docs/AUTH.md](https://github.com/vpv-group/dream-starter-kit/blob/main/docs/AUTH.md) | `anyone`               | `isAdmin` |
| `native-navigation`                         | **Hidden — edited from Navigation → iOS and Android App.** The native app tab bar: `tabCount` (3/4) and an ordered `items` array (`item` → `nav-items`, `hidden`, `sfSymbol`, `materialIcon`). Drafts → publish (`versions.drafts`); `GET /api/nav/native` and the web app's phone/tablet tab bar read the published version.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | `publishedOrStaff`     | `isAdmin` |

**History** (PLAN §23.3): Site Settings, Authentication, Profile Fields, AI
Settings (`image-generation-settings`) and Community keep their last 20 saves
(`versions: { max: 20 }`), and billing's Plans and Coupons theirs per document
(`maxPerDoc: 20`). Admins read them on the **Versions** tab (`readVersions`)
and can restore one; a restore saves again, so its hooks run (sign-in settings
apply at once; a plan or coupon syncs to the payment providers). Payload's
versions don't record the editor, so each also has a read-only **Last Changed
By** field set on every save (not Site Settings: see below) (`lastModifiedByField()` + `setLastModifiedBy` /
`setGlobalLastModifiedBy` from `@acme/mod-kit/payload`). Not versioned: Users
(Supabase is the source of truth), Modules (each module adds its own settings
columns there) and the Site License (written by the system).

**Don't add columns to `site-settings`.** An early data migration
(`20260827_194500_move_legal_docs`) reads it through the Local API, which
selects the current config's columns, so on a fresh database a newer column
fails that migration. Put new settings in their own global (as Community
does) until that migration is changed to plain SQL.

---

## AI image generation

Image-enabled content collections (and the Media library, via the MCP
`generate_media` tool) auto-generate images from a text **`imagePrompt`**. See
[ARCHITECTURE.md → core CMS image generation](./ARCHITECTURE.md) for the moving
parts; the highlights:

- **Opt-in fields.** A collection adds `...generatedImageFields(cfg)`
  (`payload/fields/generated-images.ts`) + a two-hook `beforeChange` array
  `[generateImagesHook(cfg), syncImageUrls(cfg)]` (`payload/hooks/generate-images.ts`).
  This yields, per format: an `upload`→`media` field (`imageHero` / `imageOg` /
  `imageSquare`), a hidden `<field>Url` cache the public surfaces read, and a
  `CopyImageUrl` admin control; plus the shared `imageAlt` text and the
  `imagePrompt` textarea. Presets live in `lib/image-formats.ts`:
  **FEATURED** (hero 16:9 + OG 1200×630) and **CARD** (+ a 1:1 square).
- **One registry.** Each `cfg` lives in `payload/image-collections.ts`
  (`IMAGE_COLLECTIONS` + the per-collection `postImages`/`eventImages`/… exports);
  collections import their `cfg` from there so the field set and the on-save hook
  can't drift, and the bulk-regenerate route iterates the same list.
- **Enabled on:** `posts`, `pages`, `videos`, `audio` (FEATURED) and `events`,
  `series`, `locations` (CARD). **Not** on `photos` (the upload _is_ the image)
  or `community-posts` (member-authored — avoids member-triggered gateway spend).
- **Post-generation audit (optional).** When `auditEnabled` is on, each generated
  image is reviewed by a vision model (`lib/image-audit.ts`) against its prompt;
  failures are regenerated and re-audited up to `auditMaxAttempts`. If none passes,
  `auditFailureAction` decides: **publish** the last image anyway, or **skip** it
  (leave the slot empty for a later retry). The judge **fails open** — an
  unreachable audit model never discards a generated image. The generate→audit
  loop is `generateAuditedImage` (`lib/image-generation.ts`); it runs in both the
  on-save hook and the bulk regenerate.
- **Bulk regenerate.** The **Regenerate all images** button on the settings global
  (`payload/components/RegenerateAllImages.tsx`) POSTs to
  `/api/cms/regenerate-images`, which re-renders every image-enabled doc that has
  an `imagePrompt` against the current settings (model + art direction + audit) and
  streams `{ done, total }` progress. Generation runs with bounded concurrency and
  no DB connection; the media-create + doc-update writes are serialized so the tiny
  Payload pool is never exhausted. Staff (admin/editor) only.
- **Semantics (verified, do not regress).** `beforeChange`, not `afterChange`,
  so generation triggers off the incoming `imagePrompt`, the new media ids land
  in the same write, and there's no second write/recursion. **Fill-missing
  slots:** only empty slots are filled; clear a slot to regenerate just that one.
  **Per-format isolation:** one format failing (content-safety, gateway, sharp)
  is logged with its cause and never blocks the write or the other formats.
  **S3-configured guard runs first** so a misconfigured deploy spends zero
  gateway budget. The kill switch (`enabled`) and `req.context.skipImageGeneration`
  (set by the seed) both short-circuit.

## Adding or changing a collection

Follow [`CLAUDE.md` → How to add a Payload content type](../CLAUDE.md#how-to-add-a-payload-content-type):
copy the closest collection above (e.g. `Posts.ts` for editorial,
`Enrollments.ts` for owner-scoped member data), register it in
`payload.config.ts`, then `pnpm cms:gen-types`, `pnpm cms:migrate:create`
(commit the migration — production applies it automatically via
`prodMigrations`), add a seed step in `payload/seed.ts`, and keep this document
in sync.
