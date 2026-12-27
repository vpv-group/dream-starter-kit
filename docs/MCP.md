# MCP reference — the remote Model Context Protocol server

The kit ships a **remote MCP server** hosted inside the Next.js web app. A workspace
admin connects an MCP client (Claude, ChatGPT, Cursor, or anything that speaks MCP) and
manages **Payload CMS content** and **push notifications** in natural language — search,
read, create, update, delete content, and author/schedule notifications.

It is **core infrastructure, not a module** (MCP clients fetch auth metadata from
domain-root `/.well-known/oauth-*` and connect to `/mcp`, which the module mount
point `/api/mod/<slug>` can't serve). All logic lives in the server-only package
**`@acme/mcp` (`packages/mcp`)**; thin Next.js route handlers wire it in and **inject**
Payload + the service-role Supabase client, so the package is framework-agnostic,
unit-testable, and never enters the Expo bundle.

- **Package:** `packages/mcp` — see also [`ARCHITECTURE.md` §4.12](./ARCHITECTURE.md#412-remote-mcp-server--acmemcp)
- **Endpoint:** `POST /mcp` · **OAuth:** `/oauth/*` + `/.well-known/oauth-*`
- **Notifications dispatch:** `/api/cms/notifications/dispatch` (see [`CMS.md` → `notifications`](./CMS.md))

---

## Enabling it

The MCP surface (`/mcp`, `/oauth/*`, `/.well-known/oauth-*`) is **on by
default**: a fresh site serves it with no setup. Three server-only env vars,
all optional (zod schema in `packages/config/env` + `apps/nextjs/src/env.ts`,
documented in `.env.example`):

| Variable              | Required         | Notes                                                                                                                                                                                                      |
| --------------------- | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `MCP_JWT_SECRET`      | optional         | Overrides the signing secret (see below). Generate: `openssl rand -base64 32`. Changing it ends every access token; connected clients refresh and carry on (see Signing secret).                           |
| `MCP_ENABLED`         | optional         | Kill switch — `"off"` turns the whole surface off (404).                                                                                                                                                   |
| `SUPABASE_JWT_SECRET` | for module tools | The project's JWT secret (legacy HS256, Supabase → Project Settings → JWT Keys; the Vercel integration injects it). Module tools that act as the caller (CRM, Projects, …) are only offered when it's set. |

`isMcpEnabled()` (`apps/nextjs/src/lib/mcp/config.ts`) gates every route. There
is **no** separate provider signup — auth reuses your existing Supabase login.

### Signing secret

Access tokens and consent tickets are signed with an HMAC secret:

1. `MCP_JWT_SECRET`, when set, always wins.
2. Otherwise the app asks Postgres for `kit_mcp_signing_secret()` (migration
   `20261214000000_mcp_signing_secret.sql`, service role only), which returns
   the Supabase Vault secret `kit_mcp_jwt_secret` and creates a random 256-bit
   one the first time. Every instance reads the same secret; each caches it for
   its lifetime (`lib/mcp/signing-secret.ts`). If Vault can't be read the MCP
   surface answers 404 and the next request tries again.

To rotate the provisioned secret, update `kit_mcp_jwt_secret` in Vault and
redeploy (for `MCP_JWT_SECRET`, change the env var and redeploy).

**What a rotation does, and doesn't.** Every access token and pending approval
signed with the old secret stops working at once. It does **not** sign clients
out: a refresh token is an opaque row in `mcp_refresh_tokens` with no tie to the
secret, so each connected client gets a new access token at its next refresh
and carries on. To sign clients out as well (after a suspected leak, say),
also end their refresh tokens: **Revoke** each client in /admin → Channels → AI
Agents, or end all of them at once in the Supabase SQL editor:

```sql
update public.mcp_refresh_tokens set revoked_at = now() where revoked_at is null;
```

Each client then has to be connected again from the client.

> The notification **dispatch worker** is independent of MCP and uses `CRON_SECRET`
> (it sends scheduled notifications whether or not MCP is enabled).

---

## Connecting a client

The connection URL is your deployed origin + `/mcp`, e.g. `https://your-app.com/mcp`
(locally `http://localhost:3000/mcp`). Add it as a **custom/remote MCP connector**:

- **Claude** (web, desktop, Code): add a custom connector with the `/mcp` URL. Claude
  opens a browser, you sign in with your normal Supabase credentials, and you're
  connected. (Staff only — see below.)
- **ChatGPT** (connectors / developer mode): add the `/mcp` URL; it runs the same OAuth
  browser flow. The kit exposes the `search` and `fetch` tools ChatGPT connectors expect.
- **Cursor** and other clients: point them at the `/mcp` URL; they discover OAuth from
  the `.well-known` metadata automatically.

**Who can connect:** anyone whose role holds **Connect an AI assistant**
(`mcp.use`, Roles & Permissions — [`ROLES.md`](./ROLES.md)): staff roles by
default, and **Partner users** (kit ≥ 2.16). After signing in they see
an **approval screen** (`/oauth/consent`) naming the client and the address it
will send them to; only its **Allow** button issues the authorization code
(kit ≥ 2.21.3). Any client can register itself, so a session alone is never
enough: the Allow post carries a short-lived consent ticket bound to the
person, the client, the redirect, the PKCE challenge and the scope
(`packages/mcp/src/auth/consent.ts`). The screen says which access the client
asked for: **Read only** (`mcp:read`) or **Read and change** (see Scopes
below). Anyone else is denied with an OAuth
`access_denied`. Partners get **no core CMS tools**: only the tools of modules
whose MCP extension sets `partners: true` (CRM, Projects), each limited by the
module's `authorize` to the partner's assigned records — and every tool runs
as the caller, so RLS enforces it again. A module's tools see who is calling
in `ctx.principal` (`{ kind: "staff", … }` or `{ kind: "partner", role,
permissions, partnerOrgId }`).

**In /admin:** **Channels → AI Agents** (`/admin/ai-agents`, admins) shows whether the
server is on (Enabled, Disabled by `MCP_ENABLED=off`, or Unavailable when the signing
secret can't be read and `/mcp` answers 404), the `/mcp` address with a copy
button, and every connected client: its name, who signed it in, its access (Read only or
Read and change) and when it last refreshed its access (Last Used). **Revoke** (after a confirmation) ends that client's refresh tokens
for that person (`/api/cms/mcp/revoke`, `lib/admin/ai-agents.ts`); the access token it
already holds is stateless and runs out within an hour. When more than one person
connected the same client, the confirmation has a checkbox to revoke it **for everyone**
who connected it (**Revoke for Everyone**).

---

### With and without www

Any host that serves the app **without a redirect** works as the address, a
subdomain included (`https://app.example.com/mcp`): discovery, sign-in and tokens
follow the host the client used.

An address that **redirects** to another host doesn't work. A client either won't
follow the redirect or drops the `Authorization` header on the way, so the person
can sign in and the client is still refused. That is Vercel's usual setup for a bare domain: `example.com`
redirects to `www.example.com`, so only `https://www.example.com/mcp` connects.

To make both work, let the app do that redirect instead of Vercel. In this order:

1. In Vercel's environment variables, set `NEXT_PUBLIC_SITE_URL` to your main
   address (`https://www.example.com`) and `WWW_REDIRECT="on"`, then redeploy.
2. In Vercel → Project Settings → Domains, edit the other domain (`example.com`)
   and remove its redirect, so it serves production.

Pages on the other address still go to the main one (308). `/mcp`, `/oauth/register`,
`/oauth/token`, `/oauth/revoke` and `/.well-known/*` answer on both
(`apps/nextjs/src/lib/www-redirect.ts`). `/oauth/authorize` goes to the main address,
where the person's session is. It is off by default because the app can't see
Vercel's redirects: with `WWW_REDIRECT` on and Vercel redirecting the main address to
the other one, pages would loop.

## How auth works (OAuth 2.1)

The app is its own OAuth 2.1 **authorization server**, implementing the MCP
authorization spec. Endpoints (all under `apps/nextjs/src/app/`):

| Path                                      | Purpose                                                                                            |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `/.well-known/oauth-protected-resource`   | RFC 9728 — advertises `/mcp` + its authorization server (also at `…/oauth-protected-resource/mcp`) |
| `/.well-known/oauth-authorization-server` | RFC 8414 — endpoints, PKCE (S256), grant types, scopes, revocation                                 |
| `POST /oauth/register`                    | RFC 7591 dynamic client registration (rate-limited per IP)                                         |
| `GET /oauth/authorize`                    | Authorization endpoint — reuses Supabase `/sign-in`                                                |
| `POST /oauth/token`                       | `authorization_code` + `refresh_token` grants                                                      |
| `POST /oauth/revoke`                      | RFC 7009 token revocation (advertised as `revocation_endpoint`; rate-limited per IP)               |

**Flow:**

1. The client fetches the `.well-known` metadata and (if new) self-registers at
   `/oauth/register`, receiving a `client_id` (public client, PKCE, no secret).
2. It opens `/oauth/authorize?...&code_challenge=…&code_challenge_method=S256`.
   - **Anonymous?** The route redirects to the existing
     **`/sign-in?redirectTo=/oauth/authorize?…`** — whatever login methods your site
     has enabled (password, Google/Apple, magic link) all work. After login the user
     lands back on `/oauth/authorize`, now authenticated.
   - **Signed in with `mcp.use`?** The approval screen; **Allow** issues an
     authorization `code` (single-use, ~60s TTL, bound to the PKCE challenge and
     the granted scope) and redirects back to the client.
   - **Signed in but not staff?** Denied via `error=access_denied`.
3. The client exchanges the code at `/oauth/token` with its `code_verifier` (PKCE
   verified). It receives a short-lived **access token** + a **refresh token**.
4. Every `/mcp` request carries `Authorization: Bearer <access token>`.

**Scopes.** The server issues `mcp:read` and `mcp:write`
(`packages/mcp/src/auth/scopes.ts`), advertised as `scopes_supported` in both
discovery documents. A client asks with `/oauth/authorize?scope=…`; the granted
scope is carried in the access token's `scope` claim and in the token response.

- `scope=mcp:read` → **read only**: the token can call only tools annotated
  `readOnlyHint: true`. Every other tool stays listed but answers an `isError`
  result ("This connection is read only…") without running — `/mcp` enforces
  it, whatever the client does with the annotations.
- `mcp:write` (or both) → **read and change**. `mcp:write` includes reading.
- **No scope** → both, so clients written before scopes keep working. Tokens
  minted before scopes carry `mcp`, which also means both.
- **Only scopes the server doesn't issue** (`openid`, or a typo such as
  `mcp:reads`) → **read only**: the client asked for something, and nothing it
  asked for allows changes. Unknown scopes next to a known one are ignored.
- A refresh may ask for the same or a narrower scope (RFC 6749 §6); asking for
  more is `invalid_scope`.

Scopes only narrow what the person can do: Payload's access control and each
module's grant still apply on top.

**Revocation.** `POST /oauth/revoke` (RFC 7009) takes `token`, `client_id` and
an optional `token_type_hint` (form-encoded). A refresh token revokes its
**family** — every refresh token of that person for that client — so the
client's next refresh fails. An access token does the same for the person and
client it was issued to (the JWT itself stays valid until it expires, at most
an hour). An unknown, expired or already revoked token answers **200**, as the
RFC requires; a token issued to a different client is refused with
`unauthorized_client`.

**Tokens.** Access tokens are **stateless HS256 JWTs** (`jose`, signed with
the signing secret above) — verified on every request with no DB hit (issuer/audience/expiry
checked). Refresh tokens are **opaque, stored only as a SHA-256 hash, and rotate on
use**; replaying a rotated token is treated as compromise and revokes the whole chain
for that user+client (reuse detection). A token is taken out of use in one
conditional update, so of two refreshes that arrive together only one succeeds
and the other counts as a reuse.

**Storage.** Three **server-only** tables in `public` —
`mcp_oauth_clients`, `mcp_authorization_codes`, `mcp_refresh_tokens` (migration
`supabase/migrations/20260614120000_mcp_oauth.sql`). Unlike every other `public` table
they are **deny-all**: RLS is enabled with **no policies**, and privileges are revoked
from `anon`/`authenticated`/`payload_cms`. Only the service-role client (BYPASSRLS)
touches them. The RLS suite (`tooling/rls-tests`) asserts this.

**Proxy.** `apps/nextjs/src/proxy.ts` bypasses Supabase session refresh for the
bearer/DCR endpoints (`/mcp`, `/.well-known/oauth-`, `/oauth/register`, `/oauth/token`,
`/oauth/revoke`).
`/oauth/authorize` flows through normally so it can read the session.

---

## The MCP endpoint

`/mcp` (`apps/nextjs/src/app/(mcp)/mcp/route.ts`) uses the MCP SDK's **Web-standard
Streamable HTTP transport in stateless mode** (`@modelcontextprotocol/sdk`) — no session
store, ideal for serverless. Per request it:

1. Verifies the bearer JWT. Missing/invalid → **`401`** with
   `WWW-Authenticate: Bearer resource_metadata="…/.well-known/oauth-protected-resource"`
   (this header is what makes the client start the OAuth flow — required).
2. Resolves the staff `cms.users` row from the token's `sub` (rejects missing/trashed/
   non-staff → `403`), and reads the token's scope: an `mcp:read` token runs
   only read-only tools (see Scopes above).
3. Runs **every tool through the Payload Local API as that user with
   `overrideAccess: false`** — so Payload's role-based access control
   (`payload/access`) is enforced exactly as in `/admin`. The MCP can never do what the
   signed-in admin couldn't.

`runtime = "nodejs"`, `dynamic = "force-dynamic"`, `maxDuration = 60`.

### In-process use (the admin assistant)

The same tools also run **in the server process, with no token and no HTTP**:
`connectInMemory(ctx)` (`@acme/mcp`) builds the server `/mcp` serves and
links an SDK client to it over `InMemoryTransport`. The context comes from
`buildStaffMcpContext(supabaseUserId)` (`lib/mcp/staff-context.ts`), which
`/mcp` uses too, so both see the same staff user and the same enabled
modules' tools.

- Modules reach it through the host service `ctx.host.mcp`
  (`lib/mod/host-mcp.ts`; docs/MODULES.md → Host services). It returns
  `null` for non-staff, and when `MCP_ENABLED=off`.
- It doesn't need the signing secret, and it isn't counted in `/mcp`'s rate
  limit (the caller's route has its own).
- Every call writes an audit row (`audit_log_event`, the caller's action,
  `entity_type` `mcp_tool`, IDs only, `via: "assistant"`).
- Read tools carry `readOnlyHint: true`: `list_collections`, `search_content`,
  `read_content`, `search`, `fetch`, `notify_list`, `kit_updates`, and module tools marked
  `readOnly`. The admin assistant asks for Confirm before every other tool. It
  runs with read-and-change access (`ctx.access` unset).

---

## Tools

| Tool               | Input                                                                  | Does                                                                                               |
| ------------------ | ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `list_collections` | —                                                                      | Lists allowlisted collections (+ your roles). Call this first.                                     |
| `search_content`   | `collection`, `query?`, `limit?`, `page?`                              | Paginated search of a collection (title/text fields).                                              |
| `read_content`     | `collection`, `id`                                                     | One document, relationships one level deep.                                                        |
| `create_content`   | `collection`, `data`                                                   | Create a document (Payload validates; rejects fields you can't set).                               |
| `update_content`   | `collection`, `id`, `data`                                             | Update changed fields.                                                                             |
| `delete_content`   | `collection`, `id`                                                     | Delete (soft-delete → Trash where the collection has `trash`).                                     |
| `notify_create`    | `title`, `body?`, `channel?`, `audience?`, `targetUsers?`, `deepLink?` | Create a **draft** notification.                                                                   |
| `notify_schedule`  | …same + `scheduledAt?`                                                 | Create + **schedule** (status `scheduled`; defaults to "now").                                     |
| `notify_list`      | `status?`, `limit?`                                                    | Recent notifications, newest first.                                                                |
| `notify_cancel`    | `id`                                                                   | Unschedule (back to draft) — only before it's sent.                                                |
| `generate_media`   | `prompt`, `format?` (`hero`/`og`/`square`), `alt?`                     | Render an image via the AI Gateway → store a reusable **Media** asset; returns `{ id, url, alt }`. |
| `kit_updates`      | `since?` (version, date or `installed`), `query?`, `limit?`            | Dream's release notes, newest first, with this site's kit and module versions. Read-only.          |
| `search`           | `query`                                                                | **ChatGPT-compatible** — `{ results: [{ id, title, url }] }`.                                      |
| `fetch`            | `id` (`collection:id`)                                                 | **ChatGPT-compatible** — full `{ id, title, text, url, metadata }`.                                |

Every tool returns its result as JSON text content; failures (e.g. a Payload permission
or validation error) come back as a readable `isError` result, not a transport crash.

### Dream updates (`kit_updates`)

Answers "what's in the latest kit and module updates?" in the admin
assistant and in any connected MCP client. Release notes aren't in the CMS,
so the host injects `ctx.kitUpdates` (`lib/mcp/staff-context.ts` →
`lib/mod/changelog.ts`) and `@acme/mcp` only describes the tool. It is read
only, staff only (Partner callers don't get core tools) and registered only
when the host injects it.

- **Sources.** Dream's changelog feed (`DREAM_CHANGELOG_FEED` in
  `lib/mod/kit-release.ts`, the Feedback module's RSS on meetdream.com), and
  the kit's GitHub releases for kit versions the changelog hasn't written
  up yet: a changelog entry for kit X.Y stands for every X.Y.z release.
  Entries say which they came from (`source: changelog | github-release`).
- **This site.** `kit` is the installed `KIT_VERSION` and the newest
  published release (`latestKitRelease`, as the Updates banner uses).
  `modules` lists installed modules: `source: kit` modules ship and update
  with the kit; registry and GitHub modules get the catalog's `latest`.
- **Filters.** `since` takes a version (`2.15`), an ISO date, or `installed`
  (everything newer than this site's kit). `query` keeps entries that
  mention every word. `limit` defaults to 5 (at most 20); `matching` says
  how many matched.
- **Size.** Entry text is plain text (images dropped) and the whole answer is
  kept under 7,500 characters (`fitReport`), so it fits the assistant's
  8,000-character tool output.
- **Fetching.** Both are public GETs that send nothing about the site,
  cached an hour in Next's data cache (tags `dream-changelog` and
  `kit-release`), each bounded to 8 seconds. A source that can't be read
  becomes a line in `problems`, and `changelogPage` is there to link
  instead. The parsing is pure and tested
  (`lib/mod/changelog-core.ts`).

### Images: write a prompt → images appear

Two ways for an MCP client to get artwork, no upload step:

1. **On a content doc.** `create_content` / `update_content` on an image-enabled
   collection (`posts`, `pages`, `videos`, `audio`, `events`, `series`,
   `locations`) accept an **`imagePrompt`** (+ optional `imageAlt`) in `data`. On
   save, the collection's `beforeChange` hook renders the doc's empty image slots
   (hero/OG, + a square for the CARD collections) via the AI Gateway and attaches
   them in the same write — so just setting `imagePrompt` makes images appear.
   Filled slots are left alone; clear one to regenerate it.
2. **A standalone asset.** `generate_media` mints a reusable Media doc from a
   prompt and returns its `id` + public `url`; reference the id from any upload
   field. Defaults to a 1:1 `square`; pass `format` for `hero` (16:9) or `og`
   (1200×630).

Both run server-side through the **same gateway** as the rest of the kit, as the
verified staff user (`overrideAccess: false`), and need configured S3 storage +
gateway — otherwise generation is skipped (content) or returns an error
(`generate_media`) with zero gateway spend. See
[CMS.md → AI image generation](./CMS.md) and the `image-generation-settings`
global (kill switch / model / art-direction prompt).

### The collection allowlist

The tools operate over an allowlist defined in `packages/mcp/src/tools/registry.ts`
(`MCP_COLLECTIONS`) — editorial, community, and marketing content plus `notifications`.
**Auth/PII-management collections (`users`, `feed-tokens`) and internal
ones (`media`, `nav-items`, `kit-modules`) are intentionally excluded.** Per-operation
authorization is still Payload's job; the allowlist just bounds the surface.

**To expose another collection,** add an entry (slug, label, group, `titleField`,
`searchFields`, optional `publicPath`, optional `chatgptSearch`) to `MCP_COLLECTIONS`.
The `collection` enum on the content tools and `list_collections` update automatically.

### Module tools and collections

Installed modules can add their own tools and collections without touching
this package. A module sets `server.mcp: true` in its manifest and exports
`mcp: ModMcpExtension` from `./server`:

```ts
import type { ModMcpExtension } from "@acme/mod-kit/server";
import { defineMcpTool } from "@acme/mod-kit/server";

export const mcp: ModMcpExtension = {
  instructions: "Feedback tools start with feedback_.",
  collections: [
    {
      slug: "mod-feedback-changelog",
      label: "Changelog",
      group: "Feedback",
      titleField: "title",
      searchFields: ["title"],
    },
  ],
  tools: [
    defineMcpTool({
      name: "feedback_search_posts", // must start with `<slug>_`
      title: "Search feedback posts",
      description: "…",
      inputSchema: { query: z.string() },
      readOnly: true,
      run: async ({ query }, ctx) => {
        /* … */
      },
    }),
  ],
};
```

`pnpm mod sync` adds it to `modMcp` in the generated server registry, and
`/mcp` registers it for every request while the module is **enabled**
(`lib/mod/mcp-core.ts`; names without the `<slug>_` prefix are dropped).

**What a tool runs with (`ModMcpContext`):**

- `userId` and `principal` (who is calling; today always
  `{ kind: "staff", userId, cmsRoles }`), their `cmsUser`, `payload`, the
  public `origin` and `ctx.host`.
- `asCaller()`: a Supabase client **signed in as the caller** (kit 2.14). It
  sends a 5-minute token minted with the project's JWT secret, so RLS,
  `auth.uid()` and every trigger behave exactly as in the module's own UI.
  Use it for anything the person could do in the app. Mark such tools
  `asCaller: true`: when the site has no `SUPABASE_JWT_SECRET` they are left
  out of the tool list (`ctx.callerAvailable` is false) instead of failing.
- `admin`: the **service-role** client, for system work only. A tool that
  uses it must check permissions itself and attribute writes to `userId`.
- `grant`: what the module's `authorize` hook returned (below).

**Deciding what a caller may do.** A module can export
`authorize(ctx) => grant | null` with its tools. It runs once per request:
`null` means the module offers this caller nothing; anything else (say
`{ role: "rep", scopeId }`) is passed to every tool as `ctx.grant` and to
each tool's `visible(grant)`, which hides tools the caller can't use (writes
for a read-only role, admin tools for non-admins). The database still
enforces access; `visible` keeps the tool list honest. Only staff can connect
today, but `principal` is a union so a later kind (for example an external
partner limited to some accounts) can be added without changing any tool.

**Annotations.** `readOnly`, `destructive` (deletes or overwrites; clients
warn harder) and `idempotent` become the MCP `readOnlyHint`,
`destructiveHint` and `idempotentHint`. Declare them on every tool: a tool
without `readOnly: true` is a write — an `mcp:read` token can't call it — and
one that declares neither flag is advertised as destructive (the MCP
defaults). The admin assistant asks the person to confirm every tool that
isn't read-only. The kit's own tools are checked by a test
(`packages/mcp/src/tools/access.test.ts`) and installed modules' tools by
`apps/nextjs/src/mod/mcp-annotations.test.ts`. A tool without annotations
fails `pnpm test` when it belongs to the kit or a preinstalled module
(`installedVia: "preinstalled"` in `modules.lock`). For any other installed
module (from a registry, or the app's own) the test lists it in a warning
instead, so an app's tests keep passing until that module is updated; its
unannotated tools still work, but only with `mcp:write`.

**Audit and limits.** Every remote call to a module tool writes one
`audit_log_event` row (`mcp.tool_call`, `via: "mcp"`, module, ok, and IDs
only: `id`, `object`, `project`, `issue`, `slug`, `method`, the count of
`ids`, or whatever the tool's `auditRefs` returns). In-process calls from
the admin assistant are audited by `host.mcp` instead. Writes (tools that
aren't `readOnly`) are limited to 60 per minute per person per module, on
top of the route's 60 requests per minute.

**Helpers** (`@acme/mod-kit/mcp`): `pageSize`, `encodeCursor`/`decodeCursor`
and `pageOf` (keyset paging; list tools return `{ items, next_cursor }` and
take `after`), `toolError(message, hint)` (an error that tells the model what
to do next), `resolveRef` (id, key or name → one record, listing the options
when it can't) and `escapeLike`.

Module collections still run through Payload access as the staff user.

The paid Feedback module (`pnpm mod add dream:feedback`) is a full example:
its `src/server/mcp.ts` adds 24 `feedback_*` tools plus its changelog
collection.

### Billing tools (plans and coupons)

The preinstalled **billing** module contributes the Commerce catalog tools
(`modules/billing/src/server/mcp.ts`; docs/BILLING.md §3.1). Plans and coupons
aren't on the generic content allowlist: use these typed tools, which validate
the input, re‑read each write and report the payment‑provider sync outcome.
Amounts are in **cents**. Reads work for any staff role; writes need `admin`
(the collections' own Payload access).

| Tool                    | Input                                                  | Does                                                                                                |
| ----------------------- | ------------------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| `billing_list_plans`    | `active?`, `pricingType?`, `query?`, `limit?`, `page?` | Plans by display order, with a readable price, intro offer, entitlement and sync status.            |
| `billing_get_plan`      | `id` or `slug`                                         | One plan: all fields, provider ids, coupons limited to it, subscriber counts (live / total).        |
| `billing_create_plan`   | `name`, `unitAmount`, + any plan field                 | Create a plan (monthly recurring by default) and push it to the providers.                          |
| `billing_update_plan`   | `id` + fields to change (`null` clears)                | Edit a plan; a price change creates a new provider price (existing subscribers keep theirs).        |
| `billing_delete_plan`   | `id`                                                   | Delete a plan with no purchases (deactivates it first); otherwise refused — set `active: false`.    |
| `billing_list_coupons`  | `active?`, `planId?`, `query?`, `limit?`, `page?`      | Coupons with a readable discount, code, limits, redemptions and sync status.                        |
| `billing_get_coupon`    | `id` or `code`                                         | One coupon: all fields and provider ids.                                                            |
| `billing_create_coupon` | `name`, `value`, + any coupon field                    | Create a coupon (percent off, once by default), optionally with a promotion `code`.                 |
| `billing_update_coupon` | `id` + fields to change (`null` clears)                | Edit a coupon; changing its terms makes the provider replace the coupon and promotion code.         |
| `billing_delete_coupon` | `id`                                                   | Delete a coupon: the provider turns its code off and deletes it (retire with `active: false`).      |
| `billing_resync`        | `target` (`plans`/`coupons`), `id?`                    | Push one doc, or every one not yet `synced`, to the providers again (e.g. after connecting Stripe). |

Subscriptions stay read‑only (written by the providers' webhooks); `billing_get_plan`
reports counts only, not who subscribed. Staff no‑charge grants stay on `/billing`
(docs/BILLING.md §10).

---

## Notifications & delivery

`notify_schedule` writes a Payload `notification` with `status: "scheduled"` and a
`scheduledAt`. Delivery is performed by the **`dispatch-notifications` Payload task**
(`apps/nextjs/src/payload/jobs/index.ts`, logic in `@acme/mcp`'s `runDispatch`), which
Payload's Jobs Queue runs every minute when **Supabase Cron** calls
`/cms-api/payload-jobs/run` (`kit-payload-jobs`, pg_cron + pg_net). The manual route
`POST /api/cms/notifications/dispatch` stays for one-off runs. Both are guarded by the
cron bearer secret — `CRON_SECRET`, or derived from the service-role key
when unset. The runtime bootstrap stores the app URL and secret in Supabase Vault, so there
is nothing to configure.

The worker core is pure and injectable (`packages/mcp/src/dispatch/run-dispatch.ts`). Per
due notification it: claims the row (`status → sending`, so overlapping runs don't
double-send), resolves the audience —

- `all` → every member,
- `users` → `targetUsers` mapped via `cms.users.supabaseUserId`,
- `segment` → a minimal `{ tags: ["…"] }` filter against `public.user_tags`,

— then fans out **Expo push** (batched ≤100) to `public.mod_notifications_push_tokens`
and inserts **in-app feed** rows into `public.mod_notifications`, and finally writes back
`sentAt`/`sentCount`/`status`. A failed send goes back to `scheduled` and is retried by the
next run; after 5 attempts (`attempts`) it is marked `failed`. Rows stuck in `sending` by a
crashed run are recovered after 10 minutes, and a separate `push-receipts` job prunes dead
device tokens from Expo's push receipts (see [`CMS.md` → `notifications`](./CMS.md)).

It runs **in-app** (not an edge function) because it's the one place with both the Payload
Local API (cms schema) and the service-role client (public schema device tokens + feed).
Email/SMS channels are a documented follow-up. See [`CMS.md` → `notifications`](./CMS.md).

---

## Security model

- **Staff and partners holding `mcp.use`**, checked at authorize time and again on
  every `/mcp` request (`user_access`; staff are also re-checked for a CMS role and
  not-trashed). Partners only reach modules built for them (`partners: true`).
- **Module tools act as the caller** (`ctx.asCaller()`, kit 2.14) so the database's own
  RLS decides what they can read and write. The caller token is minted per request
  with `SUPABASE_JWT_SECRET`, lives 5 minutes and never leaves the server.
- **RBAC enforced by Payload** (`overrideAccess: false` + the resolved user) — an
  `author` who lacks create access on a collection just gets a permission error.
- **PKCE S256 only** (`plain` rejected); single-use short-TTL codes; rotating, hashed
  refresh tokens with reuse detection.
- **Deny-all RLS** on the OAuth tables; service-role key stays server-only (golden rule
  #2). Access-token verification never hits the DB.
- **Origin is never hardcoded** — issuer/resource/metadata URLs come from the host the client connected to (`getMcpOrigin`, `lib/mcp/origin.ts`: forwarded host first, `getSiteUrl()` only when the request has none), so an app on a subdomain advertises exactly the URL the client typed.

---

## Testing & verification

Unit/integration (no backend — `pnpm test`):

- `packages/mcp` — PKCE, token mint/verify, the full OAuth flow (auth code + refresh
  rotation + reuse detection) against an in-memory store, the tool layer driven through
  an **in-memory MCP client↔server** against a fake Payload (asserts `overrideAccess:
false` + `user` are passed and the ChatGPT shapes), and the dispatch worker.

Backend-dependent (need `supabase start` + `.env`):

- `pnpm test:rls` — asserts the `mcp_oauth_*` tables are deny-all to anon/authenticated
  and reachable only by the service role.
- End-to-end (`tooling/web-e2e/src/mcp-consent.spec.ts`, no `MCP_JWT_SECRET`, so the
  Vault-provisioned secret is used): the OAuth dance with and without `scope=mcp:read`
  and the consent copy, live `tools/list` / `tools/call` over Streamable HTTP (a read-only
  token reads but gets an error on `create_content`), and `/oauth/revoke` making the next
  refresh fail.
- Dispatch: seed a due `scheduled` notification, `POST /api/cms/notifications/dispatch`
  with `Authorization: Bearer $CRON_SECRET`, and assert the row flips to `sent` and an
  `mod_notifications` row was inserted.

---

## Troubleshooting

- **Client can't connect / no login prompt** — the server is off (`MCP_ENABLED=off`, or
  the signing secret couldn't be read from Vault: everything 404s and the server log says
  `[mcp] couldn't read or provision the signing secret`), or the `.well-known` URLs aren't reachable on the host you typed into
  the client. The metadata always names the host of the request, so open
  `https://<your-host>/.well-known/oauth-protected-resource` and check that `resource`
  is `https://<your-host>/mcp`. (Deployed on a subdomain, versions before this fix
  advertised `NEXT_PUBLIC_SITE_URL` / Vercel's production domain instead, which the
  client rejected when it differed.)
- **A tool answers "This connection is read only"** — the client was connected with
  `mcp:read`. Reconnect it and allow read and change access.
- **401 loop** — the client isn't honoring the `WWW-Authenticate` header; confirm it
  supports OAuth remote MCP servers.
- **You signed in, then the client was refused** — the address you typed redirects
  to another host (see With and without www). If it doesn't, the account's Users entry
  is in the trash: the server log says `[mcp] refused …`.
- **`access_denied` after login** — that account's role doesn't hold Connect an AI
  assistant (`mcp.use`), or it's a member (Roles & Permissions).
- **Scheduled notifications never send** — the app hasn't booted since deploy (the bootstrap
  writes the scheduler's Vault secrets), Supabase can't reach the app URL
  (`select * from net._http_response order by created desc`), or no device tokens are
  registered for the audience.
