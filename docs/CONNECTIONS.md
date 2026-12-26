# Connections

`/admin/connections` (gear menu → All Settings → Connections) lists **every
service this site can connect to**: whether it's connected, whether it's
required, what uses it, who connected it when Dream knows, and the one action
that fixes it. Other pages link here; nothing about a connection is only
visible somewhere else. Admins only.

The page never shows a secret. Cards say whether a variable is **set**, and
show non-secret details only: a host, a project ref, a repository, a model.

## How it works

- **The catalog** is `apps/nextjs/src/lib/admin/connections/catalog.ts`: one
  typed entry per connection the kit knows (`ConnectionDef`: `id`, `name`,
  `category`, `required`, `uses`, a server-only `status` check, the `action`
  and its `docs`). Modules add theirs (see [Module connections](#module-connections)).
- **Checks** run on the server, in parallel, with a 3-second limit each
  (`checkConnection`). A check that is slow or fails shows **Not Checked**
  with **Check Again**; the page never waits on one service. The page runs
  the checks on every visit, so it never shows a state from before something
  was connected or disconnected.
- **Statuses:** Connected, Not Connected, Error, Disabled, Not Installed,
  Not Checked.
- **Required** is `true`, `false` or `"production"` (required only on the
  production site; `DREAM_SITE_KIND`, else `VERCEL_ENV`). On production a red
  banner says when something required is missing, and the admin Home gets one
  alert per required connection that is missing or broken, linking to its
  card (`connectionAlerts`). The alerts reuse the last finished run
  (`latestConnectionCards`, `lib/admin/connections/run-cache.ts`): one from
  the last minute as it is; one up to five minutes old while a refresh runs
  behind the response (Next's `after()`, so a serverless host lets it
  finish); and with nothing that recent, such as a new server instance, they
  wait for the run for at most 2.5 seconds. A run older than five minutes is
  never shown. The alerts never start a second run while one is in
  progress, and the Connections page shares its run with the alerts on it
  (it joins a run that began within the last second, never an older one,
  which may predate what was just connected). Nothing runs before the CMS is
  seeded.
- **Actions:**
  - **Connect**: through Dream (GitHub, Supabase sign-in setup, and Vercel
    once Dream offers it). You come back to this page, on the card.
  - **Open Settings** / **Fix**: a page in `/admin`.
  - **How to Connect**: the environment variables to set, by name, where to
    set them (Vercel → Project → Settings → Environment Variables, linked when
    the deployment names its repository; `.env` locally), and "Redeploy after
    saving".
  - **Install**: the Modules page, for a connector that isn't installed.
- **Anchors** are stable: `/admin/connections#github`, `#supabase`,
  `#ai-gateway`, `#<module>:<id>`.
- Connection statuses stay on the site: the daily check-in doesn't send them.

## The kit's connections

### Platform

#### dream-license

**Dream License**: the site license (docs/MODULES.md → Site license). Shows
Production / Staging / Development, that it registered and its last
check-in. `DREAM_TELEMETRY=off` shows it Disabled. Opens System → Dream Site.

#### supabase

**Supabase**: the database, sign-in, file storage and background jobs.
Connected when real keys are set (not the one-click deploy's placeholders),
Supabase Auth answers and `SUPABASE_SERVICE_ROLE_KEY` is set. Shows the
project ref (or "Local Supabase"). When Dream can set up sign-in links and
emails for this project, the button is **Connect**; otherwise How to Connect
lists `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` and
`SUPABASE_SERVICE_ROLE_KEY`. Required.

#### database

**Database (Payload)**: the CMS's Postgres connection: `PAYLOAD_DATABASE_URL`,
else `POSTGRES_URL`, else `SUPABASE_DB_URL`. Shows which variable and its
host; an Error when the runtime database setup failed
(`lib/db/bootstrap.ts`). Required.

#### vercel

**Hosting: Vercel**: Connected when the app runs on Vercel (`VERCEL_ENV`),
with the environment and production address, or when Dream reports the
Vercel project it deployed. Required on production when the site runs on
Vercel. A site hosted somewhere else shows it Not Connected ("This site
isn't running on Vercel.") and never required, so it raises no banner and no
alert. "Connected when you deploy through Dream."

#### github

**Source: GitHub**: the Meet Dream AI GitHub App on this app's repository,
for kit and module updates (docs/MODULES.md → Admin panel + automatic
updates). Shows the repository. Needs the site license first.

#### jobs

**Background Jobs and Cron**: Supabase Cron calling the app every minute
(`public.kit_scheduler_status`): set up, reachable and when it last ran.
`CRON_SECRET` is optional (derived from the service key when unset). Opens
Background Jobs. Required.

### AI

#### ai-gateway

**Vercel AI Gateway**: AI chat, the admin assistant and image generation.
Connected when `AI_GATEWAY_API_KEY` is set (or the app runs on Vercel, which
provides its own token) and the gateway's model list answers; shows the
default model (`DEFAULT_AI_MODEL`). The model list is kept an hour.

#### image-generation

**Image Generation**: the model in `IMAGE_GENERATION_MODEL` (or the default)
through the gateway. Not Checked when the gateway doesn't list it. Opens AI
Settings.

### Email

#### smtp

**Email Delivery (SMTP)**: the app's own emails. With `SMTP_HOST` set, the
check connects to the server, upgrades to TLS when it offers it and signs in
with `SMTP_USER`/`SMTP_PASS`, then hangs up: it never sends an email
(`lib/email/smtp-verify.ts`). Connected when the server accepts; an Error
says whether the sign-in was refused, the server didn't answer or the
secure connection failed. The answer is kept 10 minutes per server and
account (Check Again asks again), so the admin alerts don't open a session
on every page. Shows the host, port and sender. Locally that is Mailpit.
**Send Test Email** sends one to you. Required on production. Variables:
`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM_ADDRESS`.

#### auth-emails

**Sign-In Emails (Supabase)**: codes, magic links, invites and password
resets, sent by Supabase. Supabase doesn't tell the app which sender it uses,
so a hosted project shows Not Checked with a link to its SMTP settings;
Supabase's built-in sender only sends a few an hour, so set custom SMTP
before launch. **Send Test Email** sends you a sign-in email. Required on
production.

It also compares Supabase's **Site URL** with this app's URL, because every
emailed link starts with the Site URL. When they differ it shows an error
naming both hosts, with a link to **URL Configuration**; the usual case is an
app on a subdomain whose Site URL points at a marketing site on the root
domain (docs/AUTH.md → Site URL and the email links). Supabase doesn't expose
the Site URL, so the check reads it from where Supabase redirects a verify
request with a token no account holds; that request changes nothing.

### Storage

#### storage

**File Storage**: uploads. With `S3_ACCESS_KEY_ID` and
`S3_SECRET_ACCESS_KEY`, the S3 bucket (`S3_BUCKET`, `S3_ENDPOINT`,
`S3_REGION`); otherwise Supabase Storage, the default, with the service key.
Either way the check sends a HEAD for the bucket with the same settings the
uploads use (`resolveS3Config`, `lib/admin/connections/bucket.ts`), which
reads and writes nothing. Connected when the bucket answers; an Error when
it doesn't exist, the keys can't open it, or the store doesn't answer.

### Security

#### turnstile

**Cloudflare Turnstile**: the captcha on sign-in, sign-up and guest checkout
(docs/TURNSTILE.md). Connected when `NEXT_PUBLIC_TURNSTILE_SITE_KEY` is set
and the captcha is on in System → Authentication; an Error when the captcha
is on without the key. Required on production while anonymous sign-in is on
in Supabase. The secret key lives in Supabase; when `TURNSTILE_SECRET_KEY`
is set on the app too, the check asks Cloudflare's siteverify about a token
no widget issued: a valid secret gets the token refused
(`invalid-input-response`), a wrong one gets `invalid-input-secret` and the
card shows an Error. Cloudflare's test secrets count as valid. Without the
variable the card says the secret isn't checked here. The app can't read the
copy in Supabase, so keep the two the same.

### Sign-in

#### google

#### apple

#### facebook

#### sso

**Google**, **Apple**, **Facebook** and **SAML SSO**, one card each: on in System →
Authentication **and** in Supabase (`/auth/v1/settings`). On here but off in
Supabase is an **Error**: the button would fail. Opens System →
Authentication, with a link to Supabase's providers page.

#### sms

**Text Messages**: the codes that verify a phone number at sign-up and log
people in (docs/AUTH.md → Phone numbers). Connected when **Phone Number** is
optional or required in System → Authentication and Supabase has an SMS
provider with phone confirmations on; the card names the provider. On here
without one is an **Error**: sign-up skips the phone step until it's fixed.
The check never sends a text, so it can't tell whether the provider's keys
work.

### Payments

**Stripe** (`#stripe`): the billing Stripe Connector's own status (Connect
with Stripe, or your own keys; docs/STRIPE.md). Not Installed offers Install.

### Mobile

**Expo Push** (`#expo-push`): `EXPO_PUBLIC_EAS_PROJECT_ID` set, and how many
devices registered for push (docs/NATIVE.md).

### Integrations

**MCP and AI Chat** (`#mcp`): the remote MCP server (on unless
`MCP_ENABLED=off`) and the clients connected to it (docs/MCP.md). Opens AI
Agents, where a client can be disconnected.

Every installed **connector module** (Slack, Sendblue, …) has a card from
its `admin.connection` status, with its settings.

### Available

Connectors in the Dream catalog that aren't installed, with **Install**.

## Module connections

A module that needs an outside service declares it in its manifest, so a
missing key shows here instead of failing at runtime:

```ts
// module.config.ts
admin: {
  connections: [
    {
      id: "api",
      name: "Example API",
      category: "integrations", // platform, ai, email, storage, security,
      //                           sign-in, payments, mobile, integrations
      required: false, // or true, or "production"
      uses: "Syncing contacts",
      envVars: ["EXAMPLE_API_KEY"], // names only
      settingsPath: "/modules/example", // optional: Open Settings
      check: true, // optional: a status check in ./admin-server
      docs: "https://example.com/docs", // optional
    },
  ],
},
```

```ts
// src/admin-server/index.ts
import type { ModuleConnectionChecks } from "@acme/mod-kit/admin";

export const connections: ModuleConnectionChecks = {
  api: async ({ req }) => ({ status: "connected", detail: "Workspace Acme." }),
};
```

**A live example:** AI Chat declares `chat:transcription`, "OpenAI (Voice
Input)" on the AI tab (`modules/chat/module.config.ts`). Voice input calls
OpenAI directly with `OPENAI_API_KEY`, so its check
(`src/admin-server/connections.ts`) asks OpenAI to list models with the key:
Connected when OpenAI accepts it, an Error when it rejects it, Not Connected
without the key, and a note when voice input is off in AI Chat's settings.

- The card's id is `<module>:<id>` (`#example:api`).
- Without `check`, a card with `envVars` is Connected when every variable is
  set and lists the missing ones by name otherwise.
- A check returns `connected`, `not-connected`, `error` or `disabled` and a
  short non-secret `detail`. It runs with the same 3-second limit.
- `pnpm mod sync` puts the declarations and checks in the generated admin
  registry (`modDeclaredConnections`, `modConnectionChecks`).
- A turned-off module's connections show Disabled; a removed module's are
  gone.
- Connector modules keep reporting through `admin.connection` with no
  change.

## Adding a kit connection

When a kit feature needs an outside service, add its catalog entry in the
same change: one `ConnectionDef` in `KIT_CONNECTIONS`, a test in
`catalog.test.ts`, and a section here.
