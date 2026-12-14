# PRD: Site registration v2 (environments, owner claim, connection details)

|                |                                                                                                                                         |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Status         | Ready to build (Dec 14, 2026)                                                                                                           |
| Decision owner | Vincent (kit core; one small PR per requirement)                                                                                        |
| Area           | `apps/nextjs/src/lib/dream/site*.ts`, the `dream-site` global, `/sign-up` and `/cms-setup` disclosure, `packages/mod-kit` host services |
| Related        | `docs/MODULES.md` → Site license; the registry side of these changes is built in the Dream registry (meetdream.com)                     |

This PRD is written for Claude Code sessions. Each requirement has an ID,
the files to start from, acceptance criteria and tests. Every change must
keep working against a registry that doesn't know the new fields yet (send
optional fields; ignore unknown ones in responses).

## 1. Why

A kit site registers with the Dream registry after its first seed and
checks in daily (`docs/MODULES.md` → Site license). The registry is adding:

- **production vs staging sites**, so licenses can count production sites
  only and staging is free;
- **one claim email for the site's owner** when their site first
  registers, so they can find their site, license and updates on the
  registry;
- **one source of truth for connections**: `/admin/connections` should show
  every connection the site can have (GitHub, Vercel, Supabase, the Vercel
  AI Gateway, email, storage, sign-in providers, payments, modules' own),
  with its status and the action that connects it, so admins (and anyone
  sent there by a link) don't hunt across `/admin/updates`, setup pages,
  module settings and environment variables;
- **people acting for an account** (for example a partner developer who
  sets up GitHub, Vercel or Supabase for a client), so a connection can be
  made by someone other than the site's owner and the site should say who
  made it.

The kit has to send the right signals, never register throwaway
deployments, and tell people what happens.

## 2. Current state (verified Dec 14, 2026, kit 2.21.5)

- `apps/nextjs/src/lib/dream/site.ts` builds the people list (owner =
  earliest admin; staff = other admins/editors) and runs `syncDreamSite`;
  `site-core.ts` holds the pure logic, including `publicDomain()`, which
  skips localhost, IP addresses and reserved TLDs only.
- **Per-deploy previews register**: nothing checks `VERCEL_ENV`, so every
  Vercel preview URL with a seeded database can register as its own site.
- `DREAM_TELEMETRY=off` turns registration off. `VERCEL_ENV` is already in
  `apps/nextjs/src/env.ts`.
- The disclosure is `components/cms-setup/site-license-notice.tsx`, shown on
  the founder's `/sign-up` and on `/cms-setup`.
- The `dream-site` global (`payload/globals/DreamSite.ts`) shows the
  license state in `/admin`.
- `ModHostServices` (`packages/mod-kit/src/server.ts`) offers `github`,
  `mcp?` and `workspaces?`. There is no email service for modules; the app's
  SMTP sender is `apps/nextjs/src/lib/email/smtp.ts`.

## 3. Requirements

### KIT-1 Never register per-deploy previews

- **Where:** `site-core.ts` (pure decision, testable) and its caller in
  `site.ts`.
- **Change:** skip registration and check-ins when
  `VERCEL_ENV === "preview"`. Do **not** skip `*.vercel.app` in general: a
  new project's production URL is `<project>.vercel.app` until a custom
  domain is added.
- **Docs:** `.env.example` comment beside `DREAM_TELEMETRY`, and
  `docs/MODULES.md` → Site license: "Preview deployments never register."
- **Acceptance:** with `VERCEL_ENV=preview` no request reaches the
  registry; with `production` or unset, behavior is unchanged.
- **Tests:** unit tests on the decision function for each `VERCEL_ENV`
  value plus the existing domain cases.

### KIT-2 Send an environment hint

- **Change:** add an optional `environment` field to the register and
  check-in bodies: `production` when `VERCEL_ENV=production` (or unset on a
  public domain), `development` otherwise. New optional env var
  `DREAM_SITE_KIND` (`production` | `staging`) overrides it, so a long-lived
  staging deployment can say what it is. Add it to `.env.example` **and**
  the zod schema (`apps/nextjs/src/env.ts`), server-only.
- **Response:** if the registry answers with `kind`, store it on the
  `dream-site` state; ignore it when absent.
- **Acceptance:** register and check-in bodies carry the hint; an older
  registry that ignores it still registers the site.
- **Tests:** unit tests for the hint and the override; a contract test that
  the body still parses with the old fields only.

### KIT-3 Disclosure copy for the owner's claim email

- **Where:** `site-license-notice.tsx` (both places it's used) and
  `docs/MODULES.md` → Site license.
- **Copy (proposed):** "When your site goes live, it registers with Dream
  for a free license key and update checks, and reports which services
  are connected (never their keys). Dream creates accounts for the site's
  admins and sends the owner one email to claim theirs. Set
  `DREAM_TELEMETRY=off` to opt out."
- **Acceptance:** both pages show the new copy; the E2E checks that assert
  the notice (search `tooling/web-e2e` for its text) are updated.

### KIT-4 Show environment, license source and connection details in `/admin`

- **Where:** `DreamSite.ts` and its admin components (Payload components
  and the kit's admin CSS only; no Tailwind or shadcn in `/admin`).
- **Change:** when the registry returns them, show:
  - the site's kind (Production / Staging) and, for staging, which
    production site it belongs to;
  - where its license comes from (its owner's plan, another account's
    license assigned to it, or free) and until when;
  - a one-line connections summary ("4 of 6 connected") linking to
    `/admin/connections` (KIT-6), which shows each connection and who made it.
    All fields are optional; the panel looks as it does today when absent.
- **Acceptance:** with a stub registry that returns the fields they render;
  without them nothing changes.
- **Tests:** component or route tests with both registry responses.

### KIT-5 (optional) Host email service for modules

- **Change:** add `email?: ModHostEmail` to `ModHostServices`
  (`send({ to, subject, text, html? })`, routes only, rate-limited per
  module, logged), backed by the app's SMTP sender. Feature-detect like
  `mcp?` and `workspaces?` so modules work on older kits.
- **Why:** lets modules send transactional email with their own templates
  (the registry's claim email is the first user) instead of borrowing
  Supabase Auth's templates.
- **Acceptance:** a module route can send an email that lands in Mailpit
  locally; a module on an older kit sees `email` undefined.
- **Tests:** unit test of the service with a fake transport;
  `docs/MODULES.md` host services table updated.

### KIT-6 `/admin/connections` is the source of truth for every connection

**Today** (`payload/components/settings/ConnectionsView.tsx`): the page lists
only **installed connector modules** (`kind: "connector"`), with a status
pill when the connector reports one (`modConnections`, `getConnections`) and
a button to its settings. Everything else is scattered or invisible:

- Connect GitHub is on `/admin/updates` (`lib/mod/updates-core.ts` →
  `connectUrl("github")`, plus the links in `ModulesStatusBanner`,
  `InstallModuleAction`, `ModuleInfoPanel`).
- Connect Supabase is on `/cms-setup/services` and `supabase-setup-alert.tsx`.
- Vercel has no button and no status.
- Services configured by environment variables (the Vercel AI Gateway,
  SMTP email, S3 storage, Cloudflare Turnstile, Stripe keys, the MCP
  server, cron) show nowhere; you find out they're missing when something
  fails.
- Sign-in providers (Google, Apple, SAML SSO) are toggled in System →
  Authentication, but whether Supabase has them enabled isn't shown.
- Connectors that aren't installed don't appear at all.

**Goal:** `/admin/connections` lists **every connection the site can have**,
whether it's connected, required or optional, who connected it, and the one
action that fixes it. Other pages link to it; nothing about a connection is
only visible somewhere else.

#### The catalog

One typed catalog, `lib/admin/connections/catalog.ts`, defines every
connection the kit knows. Each entry:

```ts
interface ConnectionDef {
  id: string; // stable, used for #anchors and reporting: "github", "ai-gateway"
  name: string; // "Vercel AI Gateway"
  category: ConnectionCategory; // see the table below
  required: boolean | "production"; // missing = page-level warning
  uses: string; // what depends on it: "AI chat, the admin assistant, image generation"
  status: (ctx) => Promise<ConnectionState>; // server-only, 3 s timeout each
  action: ConnectionAction; // what the button does, below
  docs: string; // the kit doc section for it
}
type ConnectionAction =
  | { type: "connect"; target: ConnectTarget } // OAuth through the Dream registry
  | { type: "settings"; path: string } // a page in /admin
  | { type: "env"; vars: string[]; where: "vercel" | "env" } // set environment variables
  | { type: "install"; slug: string }; // install a connector module
```

Modules add their own entries (below), so the page also covers anything a
module brings.

**Kit entries (v1).** Status never shows a secret: only whether it's set,
reachable, and non-secret details (host, project ref, team, model).

| Category     | Connection                                                          | Status check                                                                                                                  | Action when missing or broken                                                                          | Required                                |
| ------------ | ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | --------------------------------------- |
| Platform     | Dream license                                                       | `dream-site` state: registered, plan, Production / Staging, last check-in                                                     | settings: the Dream site panel; explains `DREAM_TELEMETRY`                                             | no                                      |
| Platform     | Supabase (database, auth, storage)                                  | URL and keys set; auth health endpoint answers; project ref                                                                   | connect: Supabase through the registry (`connectUrl("supabase")`), else env                            | yes                                     |
| Platform     | Database pooler (Payload)                                           | `POSTGRES_URL` / `PAYLOAD_DATABASE_URL` set; runtime bootstrap state (`lib/db/bootstrap.ts`)                                  | env                                                                                                    | yes                                     |
| Platform     | Hosting: Vercel                                                     | `VERCEL_ENV`, production URL; registry `connections.hosting`                                                                  | connect: Vercel through the registry when it offers it; else "Connected when you deploy through Dream" | production                              |
| Platform     | Source: GitHub (Meet Dream AI app)                                  | registry `connections.source`: repository                                                                                     | connect: `connectUrl("github")`                                                                        | no (needed for updates)                 |
| Platform     | Background jobs and cron                                            | `CRON_SECRET` set; Supabase Cron job `kit-payload-jobs` exists and last ran (Payload jobs table)                              | settings: Background Jobs                                                                              | yes                                     |
| AI           | Vercel AI Gateway                                                   | `AI_GATEWAY_API_KEY` set or Vercel OIDC available; a cached (1 h) models list call succeeds; shows `DEFAULT_AI_MODEL`         | env (`AI_GATEWAY_API_KEY`, or deploy on Vercel); link to the gateway docs                              | no                                      |
| AI           | Image generation                                                    | `IMAGE_GENERATION_MODEL` resolvable through the gateway                                                                       | env                                                                                                    | no                                      |
| Email        | Email delivery (SMTP)                                               | `SMTP_HOST`/`SMTP_PORT`/`SMTP_FROM_ADDRESS` set; **Send test email** button to the signed-in admin                            | env                                                                                                    | production                              |
| Email        | Auth emails (Supabase)                                              | Supabase auth settings: custom SMTP on, or the built-in sender's rate limit warning                                           | link to Supabase's auth email settings                                                                 | production                              |
| Storage      | File storage                                                        | S3 variables set and a HEAD on the bucket succeeds, else "Supabase Storage (default)"                                         | env (S3)                                                                                               | no                                      |
| Security     | Cloudflare Turnstile                                                | site key and secret set; captcha enabled in System → Authentication                                                           | env + settings                                                                                         | production when anonymous sign-in is on |
| Sign-in      | Google, Apple, SAML SSO (one entry each)                            | enabled in System → Authentication **and** in Supabase (`/auth/v1/settings` `external`) — a mismatch is an Error              | settings: System → Authentication; link to Supabase's provider page                                    | no                                      |
| Payments     | Stripe                                                              | from the billing Stripe adapter's connector state (Connect with Stripe, or own keys)                                          | the adapter's settings                                                                                 | no                                      |
| Mobile       | Expo push                                                           | `EXPO_PUBLIC_EAS_PROJECT_ID` set; push tokens registered (count)                                                              | env + docs/NATIVE.md                                                                                   | no                                      |
| Integrations | Remote MCP server                                                   | `MCP_JWT_SECRET` set and `MCP_ENABLED` not off; connected MCP clients (count of `mcp_oauth_clients` with live refresh tokens) | env                                                                                                    | no                                      |
| Integrations | Module connectors (Slack, Sendblue, Stripe adapter, GitHub sync, …) | each connector's `modConnections` provider, as today                                                                          | the connector's settings                                                                               | no                                      |
| Available    | Connectors not installed                                            | the module catalog the Modules page reads                                                                                     | install                                                                                                | no                                      |

This table is the v1 list; adding a connection is one catalog entry plus a
test. When a new kit feature needs an outside service, it adds its entry in
the same PR (add the rule to `CLAUDE.md` → Conventions).

#### Module-declared connections

- New optional manifest field `admin.connections[]`
  (`{ id, name, category, required, uses, envVars?, settingsPath? }`) and an
  `./admin-server` export `connections` (status providers keyed by id), the
  same pattern as `admin.attention`. `pnpm mod sync` adds them to the
  generated admin registry. Connector modules keep working through
  `modConnections` with no change.
- Ids are prefixed with the module slug (`chat-adapter-slack:workspace`).
- A module that needs an API key (for example an `OPENAI_API_KEY` or
  `SENDBLUE_API_KEY`) declares it here, so its missing key shows on the page
  instead of failing at runtime.

#### The page

- **Summary bar:** "11 of 15 connected · 1 required missing · 2 errors",
  and a red banner when something required is missing in production.
- **Category tabs** (All, Platform, AI, Email, Storage, Security, Sign-in,
  Payments, Mobile, Integrations, Available) and a **Needs attention** filter.
- **Cards** (Payload components and the kit's admin CSS only; reuse the
  `kit-connection` cards and pills): name, status pill (Connected / Not
  connected / Error / Disabled / Not installed / Not checked), what uses it,
  non-secret detail, **who connected it** and "for <owner>" when the
  registry reports someone acted for the owner, and one button:
  - `connect` → **Connect** (OAuth through the registry, `returnTo =
/admin/connections#<id>`);
  - `settings` → **Open settings** / **Fix**;
  - `install` → **Install**;
  - `env` → **How to connect**: a panel listing the variable names (never
    values), where to set them (Vercel → Project → Settings → Environment
    Variables, with a deep link built from `VERCEL_GIT_REPO_OWNER` /
    the production URL when known; `.env` locally) and "Redeploy after
    saving". If Vercel is connected through the registry and the registry
    later offers setting variables, this becomes a form; not in v1.
  - **Check again** re-runs that card's status check.
- Stable anchors (`#github`, `#supabase`, `#ai-gateway`, `#<module>:<id>`).
- Status checks run in parallel with a 3-second timeout each; a timeout
  shows "Not checked" with Check again, never a blank page. Results are
  cached 60 seconds per site (Next's tagged data cache) and the tag is
  revalidated after any connect callback.
- Admins only (`isAdminUser`), as today.

#### Buttons move here; old places link here

- `/admin/updates` keeps its GitHub status line; its Connect button links to
  `/admin/connections#github`. The "Connect GitHub" links in
  `ModulesStatusBanner`, `InstallModuleAction` and `ModuleInfoPanel` do too.
- `/cms-setup/services` keeps its buttons (setup runs before `/admin`) and
  links to `/admin/connections` at the end; `supabase-setup-alert.tsx`
  links to `#supabase`.
- A connector's own settings screen keeps its connect UI; its card links to
  it.
- The admin Home's alerts get one entry when a **required** connection is
  missing or broken (through the existing Alerts mechanism), linking to its
  card.

#### Reporting to the registry

- The daily check-in (with KIT-2) adds `connections: [{ id, status }]` for
  every catalog entry: ids and statuses only, never values, hosts or
  details. The registry uses it to show a site's connections to its owner
  and to people the owner lets act for them.
- `DREAM_TELEMETRY=off` stops it with the rest of the check-in; the KIT-3
  disclosure mentions "which services are connected (not their keys)".

**Acceptance**

- A fresh local site shows every v1 entry with a correct status: Supabase
  and the database Connected, AI Gateway Not connected with How to connect
  listing `AI_GATEWAY_API_KEY`, SMTP Connected to Mailpit, Turnstile Not
  connected, Google/Apple/SAML Not connected.
- Setting `AI_GATEWAY_API_KEY` and reloading shows the AI Gateway Connected
  with the default model.
- Enabling Google in System → Authentication while Supabase has it off shows
  an Error explaining the mismatch.
- Connect GitHub from the page returns to `#github` showing the repository.
- A module that declares a connection shows its card; removing the module
  removes the card.
- With the registry unreachable the page still renders within the timeouts.
- No secret value appears in the page's HTML or in the check-in body (test
  asserts it).

**Tests:** unit tests for every catalog entry's status check (set, unset,
unreachable, mismatch) with fakes; the generated registry for
module-declared connections (`pnpm mod sync` drift test); the check-in body
shape and the no-secrets assertion; Playwright: open `/admin/connections`,
the summary and tabs, How to connect panel, Connect GitHub against the stub
registry, return to the card. Document the catalog and the manifest field
in `docs/MODULES.md` and a new `docs/CONNECTIONS.md`.

## 4. Order

One PR each, in this order: KIT-1, KIT-3, KIT-6, KIT-2, KIT-4, KIT-5. Each
PR runs `pnpm typecheck && pnpm lint && pnpm test`, plus `pnpm test:e2e` for
KIT-3, KIT-4 and KIT-6. KIT-6 can ship before the registry adds Vercel and
"connected by": those cards fill in when the registry sends them. Patch version bumps only; ask Vincent before a minor or major
bump.

## 5. Out of scope

- The registry side (counting production sites, assigning licenses, claim
  emails, people acting for accounts): built in the Dream registry.
- Any change to what is sent beyond the environment hint (the people list
  and site details stay as they are).
