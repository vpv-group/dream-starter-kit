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
  for a free license key and update checks. Dream creates accounts for the
  site's admins and sends the owner one email to claim theirs. Set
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
  - for each connection made through the registry (GitHub, Vercel,
    Supabase, Slack), who connected it and, when someone acted for the
    owner, "for <owner>", with a link to manage connections on the
    registry.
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

## 4. Order

One PR each, in this order: KIT-1, KIT-3, KIT-2, KIT-4, KIT-5. Each PR runs
`pnpm typecheck && pnpm lint && pnpm test`, plus `pnpm test:e2e` for KIT-3
and KIT-4. Patch version bumps only; ask Vincent before a minor or major
bump.

## 5. Out of scope

- The registry side (counting production sites, assigning licenses, claim
  emails, people acting for accounts): built in the Dream registry.
- Any change to what is sent beyond the environment hint (the people list
  and site details stay as they are).
