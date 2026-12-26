# Authentication settings (System → Authentication)

The **Authentication** settings screen (Payload admin → **System → Authentication**)
lets staff choose which sign-in methods the app offers, in what order, plus
sign-up access rules, password strength, copy, and SAML SSO routing — without
touching code. It is a standard staff-editable Payload global
(`authentication-settings`), read at request time by the web auth pages and the
Expo app.

## The mental model: this is a presentation layer

**Supabase's GoTrue server (its `config.toml` / hosted dashboard) is the source
of truth for what auth actually works** — which OAuth providers exist, whether
sign-up is open, whether captcha is enforced, whether SAML is enabled. Our
Next.js app **cannot change those at request time**.

So this screen controls the **UI + client logic**: which methods/forms render,
which is the primary call-to-action, the order they appear, client-side
validation, and copy. Each method that depends on a matching Supabase setting
carries an inline note linking back to this doc. We do **not** call the Supabase
Management API.

Practically: enabling "Google" here shows the Google button, but Google must
_also_ be enabled in Supabase with a client id/secret or the button errors.

## Where it's read

- **Web** (`apps/nextjs`): the sign-in / sign-up / forgot-password RSC pages call
  `getAuthSettings()` (`src/lib/payload.ts`) and pass the normalized settings to
  the shared `AuthFlow` client component (`src/components/auth/auth-flow.tsx`).
  Reads are cached per request and degrade to safe defaults when the CMS is
  unreachable, so the auth screens always render.
- **Mobile** (`apps/expo`): the screens use the `useAuthConfig()` hook
  (`@acme/app`), which fetches the public **`GET /api/auth/config`** endpoint
  (the CMS REST bridge is staff-only today). The endpoint returns the same
  normalized config (no secrets).
- The cross-platform shape, defaults, and helpers live in
  `packages/app/src/auth-settings.ts` (`AuthSettings`, `normalizeAuthSettings`,
  `chooserEntries`, `isEmailDomainAllowed`, `ssoParamsForEmail`).

## Account model tab

**Who signs up for your app?** One founder-level setting decides whether the app
is for **Individuals** (`consumer`, the default — today's flow, unchanged),
**Teams and companies** (`business` — every user lives in a workspace), or
**Both** (`hybrid` — personal by default, anyone can create or join a workspace).
The founder answers it once as the first screen of `/cms-setup`, before the CMS
seed; staff can change it here afterwards. Full model, routing and data:
[`WORKSPACES.md`](./WORKSPACES.md).

| Field                  | Default                                             | What it does                                                                                                                                                                                        |
| ---------------------- | --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `accountModel`         | `consumer`                                          | Individuals / Teams and companies / Both. Changes UI and routing only — **never RLS**.                                                                                                              |
| `accountModelChosenAt` | —                                                   | Hidden. Stamped by the `/cms-setup` picker, or by the first save here that changes the model, so the picker shows exactly once.                                                                     |
| `workspaceLabel`       | Workspace                                           | Workspace / Organization / Team / Studio / Practice — substituted into all workspace copy.                                                                                                          |
| `workspaceUrlPrefix`   | site host                                           | Shown before the URL field on Name your workspace. Blank = the host of `getSiteUrl()`.                                                                                                              |
| `inviteExpiryDays`     | 7                                                   | Days before an emailed invite expires (1–30): workspace invites **and** invites from /admin → Users (see [Invites](#invites)).                                                                      |
| `allowInviteLinks`     | on                                                  | Whether workspace admins may share a join link.                                                                                                                                                     |
| `workspaceOnSignup`    | `ask`                                               | Someone who wants a team but has no workspace: **Ask them to name one**, or **Create one automatically** (docs/WORKSPACES.md → A workspace for everyone).                                           |
| `autoAcceptInvites`    | off                                                 | Join pending invitations without the "You've been invited" step.                                                                                                                                    |
| `onboardingSteps`      | profile, invite, integrations, updates on; plan off | Orderable, toggleable welcome steps (like the method list). Steps this build doesn't ship yet are skipped silently: invite (invitations), integrations (module steps) and plan (workspace billing). |

Sign-up copy follows the model when the **Copy** headings are blank: Teams uses
"Create your {label}" + "Free to start. You'll name your {label} after you
confirm your email."; Both uses "Create your account"; Individuals keeps the
kit's existing copy. In Teams/Both the chooser also shows a "You used {method}
last time." hint (first-party cookie `last_auth_method`).

Switching **Individuals → Teams** sends existing members to "Name your
workspace" when they next reach the app. Switching **Teams → Individuals** keeps
all workspace data and hides the UI.

## Methods: reorder + toggle

The **Methods** tab is an orderable list. **Drag to reorder, toggle to
enable/disable.** The **first enabled method is the primary** (filled) button;
the rest stack below it. The login UI follows the shadcn **login-05** pattern: a
centered card with "Continue with …" buttons.

The three email methods collapse into a single **"Continue with email"** button
(positioned at the first enabled email method), which opens a short
email → password / check-your-email sub-flow:

| Method               | UI                                  | Supabase mechanism              | Prerequisite               |
| -------------------- | ----------------------------------- | ------------------------------- | -------------------------- |
| **Email + password** | password field after the email step | `signInWithPassword` / `signUp` | none                       |
| **Magic link**       | "Email me a link" → check email     | `signInWithOtp` (link)          | none                       |
| **Email code (OTP)** | "Email me a code" → enter code      | `signInWithOtp` + `verifyOtp`   | none                       |
| **Google**           | "Continue with Google"              | `signInWithOAuth`               | see [#google](#google)     |
| **Apple**            | "Continue with Apple"               | `signInWithOAuth`               | see [#apple](#apple)       |
| **Facebook**         | "Continue with Facebook"            | `signInWithOAuth`               | see [#facebook](#facebook) |
| **SAML 2.0 SSO**     | "Continue with SAML SSO"            | `signInWithSSO`                 | see [#sso](#sso)           |

A new app has Facebook in the list, off. A site whose list was saved before
Facebook existed keeps its list as it was: press **Add Method** and
choose Facebook.

## Sign-up & access tab

- **Allow sign-ups** — off = invite-only (see [#invite-only](#invite-only)).
- **Phone Number** (`phoneSignup`: off, optional or required; off by
  default) — ask new accounts for a phone number and verify it with a texted
  code. See [Phone numbers](#phone-numbers).
- **Email domain mode** + **domains** — allow/block sign-ups by email domain
  (checked client-side and should be re-checked in any server route that creates
  accounts).
- **Terms / Privacy URLs** + **Require terms acceptance** — the footer links and
  an optional "I agree" checkbox shown before sign-up.
- **Post-login / post-signup redirect** — override the default `/welcome`
  role-based routing.
- **Create Accounts For New Buyers** (`paymentsCreateAccounts`, on by
  default) — someone who pays without signing in (a guest checkout, a hosted
  Stripe Checkout, or a Stripe Payment Link made in the Stripe dashboard) and
  has no account gets one, with an invite email. Turn it off when the
  payment provider's account also takes payments that shouldn't open this app
  to the buyer (a sales team's payment links, a second site): the payment is
  then linked only to an account that already has that email, and no invite
  is sent. Billing reads it through the host services (`docs/BILLING.md` →
  Guest buyers).
- **Prefilled email** — link to `/sign-up?email=<address>` to fill in the
  email step with an editable suggestion (trimmed, a plausible address of at
  most 254 characters, otherwise ignored; `lib/workspaces/invite-params.ts`).
  With `invite=1` the address is locked instead (workspace invites).

## Security tab

<a id="passwords"></a>

- **Minimum password length** — drives the client-side password rule. It must be
  **≥ Supabase's server-side `minimum_password_length`** (in `config.toml`) to be
  enforced end-to-end; the app can only make the UI rule _stricter_, not the
  server.

<a id="captcha"></a>

- **Require Cloudflare Turnstile** — surfaces intent to require a Turnstile token
  on auth actions. Full enforcement also needs the Turnstile **site key** set
  (`NEXT_PUBLIC_TURNSTILE_SITE_KEY`) and Supabase's `[auth.captcha]` enabled. See
  `docs/TURNSTILE.md`.

## Copy tab

Optional **sign-in heading**, **sign-up heading**, and **subtitle**. Blank uses
the kit defaults ("Welcome to Acme Inc", "Create your workspace"). The brand icon
is the fixed `GalleryVerticalEnd` mark.

The steps after sign-up have their own wording, also blank by default:

- **Name step heading** and **description** (website and app). For example "What's
  your legal name?" with a line about matching an ID, for an app that verifies
  identity. Blank asks "What's your name?" with no extra line.
- **All set text** (app only): the line under "You're all set". Blank says the
  account is ready.

## SSO tab

<a id="sso"></a>

SAML 2.0 SSO routes by email domain. Map a domain to a registered Supabase SSO
provider (or leave the provider id blank to let Supabase resolve it from the
domain). **This screen only surfaces the entry point** — SAML must be enabled in
Supabase and the identity provider registered:

```toml
# supabase/config.toml
[auth.sso]
enabled = true
```

```bash
# register an identity provider (per domain)
supabase sso add --type saml --metadata-url <IdP metadata> --domains acme.com
```

## Supabase prerequisites by method

<a id="google"></a>

### Google

```toml
# supabase/config.toml
[auth.external.google]
enabled = true
client_id = "env(SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID)"
secret = "env(SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET)"
skip_nonce_check = true   # required for local sign-in
```

Set `SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID` / `_SECRET` (and the same in the
hosted dashboard for production).

<a id="apple"></a>

### Apple

```toml
[auth.external.apple]
enabled = true
client_id = "env(SUPABASE_AUTH_EXTERNAL_APPLE_CLIENT_ID)"
secret = "env(SUPABASE_AUTH_EXTERNAL_APPLE_SECRET)"
```

This is the browser flow, used by the website and Android. Its client id is a
Services ID, and Apple makes you create its secret again every 6 months.
iPhone's own sheet doesn't use the secret; see
[Apple, Google and Facebook in the app](#apple-google-and-facebook-in-the-app).

<a id="facebook"></a>

### Facebook

```toml
[auth.external.facebook]
enabled = true
client_id = "env(SUPABASE_AUTH_EXTERNAL_FACEBOOK_CLIENT_ID)"
secret = "env(SUPABASE_AUTH_EXTERNAL_FACEBOOK_SECRET)"
```

1. Create an app at [developers.facebook.com](https://developers.facebook.com)
   with **Facebook Login**, and allow the `email` and `public_profile`
   permissions. Supabase needs the email.
2. Add `https://<project ref>.supabase.co/auth/v1/callback` to its **Valid OAuth
   Redirect URIs** (locally, `http://127.0.0.1:54321/auth/v1/callback`).
3. Put the app id and secret in Supabase → Authentication → Providers →
   Facebook, and switch the Meta app to **Live**. Until then only people with a
   role on the Meta app can sign in.
4. Turn on Facebook in the Methods tab.

Some Facebook accounts have no email address. Those people are told so and
asked to continue with email.

<a id="invite-only"></a>

### Invite-only sign-up

Turning **Allow sign-ups** off hides the public sign-up UI and shows an
invite-only notice. For **hard** server enforcement also set:

```toml
[auth]
enable_signup = false
```

New staff are still invited from `/admin → Users → Create New` (choose the
Admin, Editor or Author role — the role decides staff access).

## Names and the steps after sign-up

A new account ends up with a first and last name in `profiles`
(`first_name`, `last_name`) whichever way it was created:

- **The website's sign-up form** offers both fields and sends them as auth
  `user_metadata`. `handle_new_user` copies them to the profile, for password
  sign-ups and for emailed links and codes alike.
- **Everyone else** (the app's sign-up, Google, Apple, Facebook, SSO, or a form left
  blank)
  gets one short step right after signing in: `/welcome/name` on the website,
  `your-name` in the app. It's prefilled with whatever the provider sent.
  iPhone's Apple sheet saves the name itself, so that step is skipped.

`nextSignupStep()` in `packages/app/src/signup-steps.ts` decides whether
anything is left to ask, for both platforms. `runPostSignIn` checks it before
workspaces and invites (the invite is kept for afterwards), and the signed-in
shells of the website and the app check it again, so someone who leaves halfway
resumes at the same step.

- `profiles.signup_completed_at` records that a person is done. Only the server
  writes it. The migration marks every existing account complete, so nobody who
  already signed up is asked.
- Staff aren't asked: `/admin` → Users → Create New has the name fields.
- **Display name** stays the public name. It follows the first and last name
  until the person picks their own (the `profiles_follow_names` trigger), whoever
  makes the edit.
- Names sync both ways with `/admin` → Users. A name staff typed there before
  the person gave one isn't cleared by the sync.

Between the emailed code and the name comes the phone step, when it's on.

## Phone numbers

Off by default: texts need a paid SMS provider. With **Phone Number** set to
Optional or Required (System → Authentication → Sign-Up):

- **Sign-up** asks for a phone number and texts a 6-digit code:
  `/welcome/phone` on the website, `your-phone` in the app. Optional adds
  "Not now", which is remembered (`profiles.phone_skipped_at`). Accounts that
  had already finished signing up aren't asked.
- **Log in** offers "Continue with phone" to people with a verified number. It
  never creates an account: an account always starts from an email.
- **`/profile`** (both apps) shows whether the number is verified, with a link
  to verify it.

The website turns the step off by itself while Supabase can't text
(`lib/auth/phone-texts.ts`), so a missing provider never blocks sign-up. The
**Text Messages** card in `/admin/connections` says so.

**Set up Supabase** (hosted: Authentication → Sign In / Providers → Phone):

1. Turn Phone on and enter a provider's keys: Twilio, Twilio Verify,
   MessageBird, Vonage or TextLocal. The provider charges for each text, and
   some countries need the sender registered first.
2. Keep **Enable phone confirmations** on. Without it Supabase accepts any
   number unproven, so the kit treats phone as off.
3. Set the code's expiry to about 5 minutes (300 seconds). Texts can be slow,
   and the screens don't name a duration, so any value works.
4. Limit the cost: turn the captcha on (docs/TURNSTILE.md), which covers log in
   by phone, and review the SMS limit under Authentication → Rate Limits. A
   number gets one code a minute.

**What counts as verified.** `profiles.phone_verified_at` is set by the
database only, and only while the profile's number is the one Supabase Auth
confirmed. `/admin` → Users → Contact shows it as **Phone Verified**. Changing
or removing the number, by the member or by staff, clears it and ends log in
with the old number (the `profiles_release_phone_login` trigger). Spacing the
same number differently changes nothing. One number verifies one account.

**Testing.** Locally nothing is texted. The numbers `+1 555 555 0100` to
`0105` always take the code `123456` (`supabase/config.toml` →
`[auth.sms.test_otp]`); any other number fails to send. Hosted projects have
the same list under the Phone provider: remove test numbers before launch.

## The app's sign-in screens

The app follows the same settings as the website, one question per screen. The
colors come from the app's theme, in light and dark.

| Screen                    | File (`apps/expo/src/app/`)                 | Notes                                                                                                                                                                   |
| ------------------------- | ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Welcome                   | `(auth)/welcome`                            | Opens first when signed out: the slides from /admin → App Onboarding (docs/CMS.md), with Log in and Sign up. A link to a screen, and signing out, go straight to Log in |
| Log in, Sign up           | `(auth)/sign-in`, `(auth)/sign-up`          | The enabled methods in the admin's order, the terms line or checkbox. Sign up goes to Log in when sign-ups are off                                                      |
| Email                     | `(auth)/email`                              | Goes to the first enabled email method. "Use a password instead" when that's on too                                                                                     |
| Password, Forgot password | `(auth)/password`, `(auth)/forgot-password` | "Email me a code instead" when a link or code is enabled                                                                                                                |
| Code                      | `(auth)/enter-code`                         | Submits at the sixth digit. A new email after a minute                                                                                                                  |
| Phone, and its code       | `(app)/your-phone`                          | When Phone Number is on; "Not now" when it's optional. Also opened from Profile to verify a number                                                                      |
| Log in by phone           | `(auth)/phone`                              | "Continue with phone" on Log in, when Phone Number is on                                                                                                                |
| Name                      | `(app)/your-name`                           | Skipped when the account already has names                                                                                                                              |
| You're all set            | `(app)/all-set`                             | Once, right after a sign-up. `POST /api/auth/post-sign-in` answers `signupCompleted: true` only to the call that finished it                                            |

The shared pieces are in `apps/expo/src/components/auth/`, and the steps between
screens in `apps/expo/src/lib/auth-steps.ts`. A module can add a button to the
last screen through the `sign-up.complete` native slot; Notifications offers
"Turn on push notifications" there. The logo is `apps/expo/assets/icon.png`
(docs/BRAND.md).

## Apple, Google and Facebook in the app

The buttons follow the Methods tab, as on the website. All of them end in the
same Supabase account and the same after-sign-in steps, and none asks for an
emailed code.

- **Google and Facebook** open the provider's page in the phone's secure
  browser (`ASWebAuthenticationSession` on iPhone, Custom Tabs on Android), so
  the app never sees the password. The app gets a one-time code back and
  exchanges it with PKCE; no session token travels through the link.
- **Apple on iPhone** can show Apple's own sheet, with Face ID. The app sends
  Apple's token to Supabase (`signInWithIdToken`) with a nonce. Apple gives the
  person's name only the first time, so the app saves it to an empty profile
  right then.
- **Apple on Android**, and on an iPhone build without the sheet, uses the
  browser like the others.

Closing the page or the sheet goes back to the sign-in screen with no error.
The code is `apps/expo/src/lib/auth.ts` and `packages/app/src/social-sign-in.ts`.

### Turn on Apple's sheet

It's off by default, because Apple and Supabase both have to know this app's
bundle id first. Without that the build can't be signed, or the sheet ends in an
error. It needs a paid Apple Developer account.

1. In Supabase → Authentication → Providers → Apple, add the app's bundle id to
   **Client IDs**. Keep the Services ID first: the browser flow uses the first
   one.
2. Turn on **Sign in with Apple** for the app's identifier in the Apple Developer
   portal. EAS Build does this for you when it manages your credentials.
3. Set `EXPO_PUBLIC_APPLE_SIGN_IN="true"` for the build (and in `.env`).
4. Make a new native build. An over-the-air update can't add the capability.

### Before you submit to the App Store

- An app that offers Google or Facebook must also offer a privacy-focused
  option, and Sign in with Apple is the usual one
  ([guideline 4.8](https://developer.apple.com/app-store/review/guidelines/#login-services)).
  Turn on Apple whenever you turn on either of the others.
- Apple asks apps to revoke a person's Apple tokens when they delete their
  account ([TN3194](https://developer.apple.com/documentation/technotes/tn3194-handling-account-deletions-and-revoking-tokens-for-sign-in-with-apple)).
  The kit deletes the account but **doesn't revoke the Apple tokens yet**.

## Account settings (`/profile` + `/admin` Users)

Members manage their own account on **`/profile`** (web) and the native
**Profile** screen; admins manage anyone's from **`/admin/collections/users/:id`**.
Shared logic lives in `@acme/app` (`useUpdateProfile`, `useChangeEmail`,
`useChangePassword`, validators in `validators/auth.ts`), so web and native
behave the same.

| What                     | Member (`/profile`)                                                                                          | Admin (`/admin` → Users)                                                                                            |
| ------------------------ | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| Names, job title, avatar | `profiles` (RLS) + `user_metadata`, then synced to `cms.users`                                               | Edit the CMS fields → written through to `profiles` + `user_metadata`                                               |
| Phone                    | Same as above. Typing a number doesn't verify it: that takes a texted code ([Phone numbers](#phone-numbers)) | Contact tab → written through to `profiles.phone`; a new number is unverified                                       |
| Email                    | `supabase.auth.updateUser({ email })` — **secure email change**                                              | `auth.admin.updateUserById(id, { email, email_confirm: true })` — applies immediately, no emails (admin-only field) |
| Password                 | **Change password** dialog: `reauthenticate()` emails a code → then `updateUser({ password, nonce })`        | Sidebar **Password** panel → `POST /api/cms/user-password` (admin role; never stored in the CMS)                    |

**Secure email change** (`double_confirm_changes = true` locally; on by default
on hosted Supabase). Supabase emails a confirmation link to **both** the current
and the new address, and `auth.users.email` changes only after **both** are
confirmed — until then the pending address is `user.new_email`, which `/profile`
shows with a _Resend_ action. The kit's
[`email_change.html`](../supabase/templates/email_change.html) template links to
`/confirm-email?token_hash=…&type=email_change`: the first link shows "One more
step", the second completes the change and returns to `/profile`. The
`on_auth_user_updated` trigger mirrors the new email into `profiles.email`, and
the signup mirror (`ensureCmsUser`) brings `cms.users.email` in line — Supabase
Auth is always the source of truth for the login email.

**Password change** (`secure_password_change = true` locally; turn on
**Authentication → Providers → Email → Secure password change** on hosted).
The card shows a **Change password** button; the dialog (a step-by-step form on
native) first calls `supabase.auth.reauthenticate()`, which emails a 6-digit
code (template [`reauthentication.html`](../supabase/templates/reauthentication.html)),
and shows the new/confirm password fields only after the code is entered. The
code is sent as the `nonce` in `updateUser({ password, nonce })`. GoTrue
verifies the nonce only for sessions older than 24 hours — a wrong or expired
code then returns `reauthentication_not_valid` and the dialog goes back to the
code step. For a fresh session Supabase accepts the password without checking
the code, so there the step confirms the user can read the inbox but is not
enforced on the server. Users who signed up without a password (magic link /
OAuth) can set one here.

**Admin write-through** (`payload/hooks/sync-user-to-supabase.ts`): a
`beforeChange` hook on the Users collection diffs `email`, `displayName`,
`firstName`, `lastName`, `phone` and `jobTitle` on admin updates and applies them with the service-role
client; a Supabase error (e.g. the email is taken) aborts the save with a toast.
Server-side writes whose values came _from_ Supabase (the mirror, the SSO
bridge) don't trigger it (`context.skipSupabaseSync`, or no `req.user`).

**Confirmations.** Every account change is confirmed on screen and, for the
security-relevant ones, by email:

| Change                          | On screen (top-center toast / native alert)                                 | Email                                                                                                                                                                                                |
| ------------------------------- | --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Email (after the 2nd link)      | "Email address changed" — `?notice=email-changed` on the `emailRedirectTo`  | — (both addresses already got a confirmation link)                                                                                                                                                   |
| Password (member)               | "Password changed"                                                          | Supabase **Password changed** security notification ([`password_changed_notification.html`](../supabase/templates/password_changed_notification.html), `[auth.email.notification.password_changed]`) |
| Password (admin reset)          | "Password changed for <name>." in the admin panel (Users → Change Password) | App email "Your password was changed" (`/api/cms/user-password`) — Supabase doesn't notify for admin updates                                                                                         |
| Reset link (admin sends)        | "Reset email sent to <name>." (Change Password → Send Reset Email Instead)  | App email "Set a new password" with a one-time link (`/api/cms/user-password-reset` → `/confirm-email?type=recovery` → `/reset-password`)                                                            |
| Phone added / changed / removed | "Phone number changed" / "…removed"                                         | App email (`payload/hooks/notify-contact-change.ts`, number masked to its last 4 digits) — member or admin edit                                                                                      |

App emails go through Payload's nodemailer adapter (`payload.config.ts`
`email`, `lib/email/smtp.ts`) using `SMTP_*` (`.env.example` → "Outgoing
email"); locally that's Mailpit's SMTP port, so they land in Mailpit next to
the auth emails. Unset in production → Payload only logs them. The member
phone notice is sent when the profile sync reaches `cms.users`
(`/api/cms/mirror-self`, best-effort).

**Hosted setup:** paste the **Change Email Address** and **Reauthentication**
templates into **Authentication → Emails** (see README → Deploy), keep
**Secure email change** on, turn on **Security notifications → Password
changed** with the kit template, and set `SMTP_*` (same provider as Supabase's
custom SMTP) for the app's own notices.

**URL status toasts.** `<AuthUrlMessage />` (front-end root layout,
`lib/auth/url-message.ts`) turns auth status in the URL into a top-center toast
on whatever page it lands on, then strips those params: the kit's
`?notice=email-changed`, and — for a project still on Supabase's default
templates, whose GoTrue redirect-style links land on the Site URL — the first
email-change link's `?message=Confirmation+link+accepted…#message=…&sb=` and a
failed link's `#error_code=…&error_description=…`. The URL is
attacker-controlled, so **only allowlisted copy is shown**: unknown `message` /
`notice` values are dropped and `error_description` is never rendered (errors
map by `error_code` to fixed text). A bare `?error=` (used by `/sign-in` and the
invite pages) is left alone. Pasting the kit templates is still preferred — the
first link then opens `/confirm-email` and its full "One more step" page.

## Email links open the app

Every sign-in email carries **a link and a 6-digit code**. The link is
`https://<site>/confirm-email?token_hash=…&type=…` (the kit's templates in
`supabase/templates/`). With verified links set up, that same link **opens the
native app when it's installed** and the website when it isn't. The two share
one use: finishing with either ends the other.

**In the app.** `apps/expo/src/app/(auth)/confirm-email.tsx` verifies the token
with `verifyOtp` (`verifyEmailLink` in `@acme/app`), which needs no CAPTCHA and
no PKCE verifier. `planEmailLink` (`packages/app/src/email-link.ts`) decides
where it leads:

| Link                                                                   | In the app                                         |
| ---------------------------------------------------------------------- | -------------------------------------------------- |
| Sign-up confirmation, magic link                                       | Signs in, then the after-sign-in rules below       |
| …heading to a page the app has a screen for (`lib/app-screens.ts`)     | Signs in and opens that screen                     |
| …heading to a page only the website has (`/oauth/authorize`, checkout) | Opened on the website, with the token still unused |
| Password reset                                                         | Signs in and opens **Set a new password**          |
| Email change                                                           | Confirms it and opens Profile                      |

The code is typed on `(auth)/enter-code.tsx`, which can send a new email after a
minute. It remembers the address for an hour, so it survives the phone closing
the app while the person reads their mail.

**In a phone's browser.** Some mail apps open links in their own browser, so the
app never gets them. A web page can't open an app by itself, so on a phone, and
only when the site has a native app configured, `/confirm-email` first asks
**Open the app** or **Continue on the website** and leaves the token unused
until then (`openAppOffer`):

- **Android:** the button is an `intent:` URL limited to the app's package. It
  carries the link, and falls back to the website when the app isn't installed.
- **iPhone:** the button opens the code screen (`<scheme>://enter-code`) and the
  person types the code from the same email. The token never goes through the
  custom scheme, because another app could claim that scheme.
- The page can't tell whether the app is installed, so people without it get
  this one tap too. Computers, and sites with no app set up, sign in right away.

**After sign-in.** The app calls `POST /api/auth/post-sign-in`, which runs the
same code as the website's `/welcome` (`lib/auth/post-sign-in.ts`): CMS mirror,
billing tags, invites, workspace placement. `nativePostSignInPath` turns the
answer into a screen. Someone who opened a deep link while signed out goes to
that screen instead. If the server can't be reached in 8 seconds they go home.

iOS (Universal Links) and Android (App Links) check both sides, so no other app
can claim these links:

| Side | What                                                                                         | Where                                                                                                       |
| ---- | -------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Site | `/.well-known/apple-app-site-association` lists the app ids allowed to open `/confirm-email` | `NATIVE_IOS_APP_IDS` = `<TeamID>.<bundle id>` (comma list)                                                  |
| Site | `/.well-known/assetlinks.json` lists the Android package and its signing certificate         | `NATIVE_ANDROID_PACKAGE`, `NATIVE_ANDROID_CERT_SHA256` (Play Console → App integrity, or `eas credentials`) |
| Site | the app's URL scheme, for "Open the app" in iPhone browsers                                  | `NATIVE_APP_SCHEME` (same as `EXPO_PUBLIC_AUTH_SCHEME`)                                                     |
| App  | claims the site's host (`associatedDomains`, verified `intentFilters`)                       | `EXPO_PUBLIC_APP_LINK_HOSTS` (comma list), then a **new native build**                                      |

Only `/confirm-email` opens the app (`APP_LINK_PATHS` in
`apps/nextjs/src/lib/native-app-links.ts` and `apps/expo/app.config.ts`); every
other page stays on the website. Both files answer 404 until configured.

Setup checklist:

1. Supabase **Site URL** is the host the emails link to. Use the host that serves
   the site **without a redirect** (e.g. `https://www.example.com` if the apex
   redirects to `www`): iOS won't follow a redirect to read the association file.
2. Paste the kit's templates into the Supabase dashboard (Authentication → Emails:
   Magic Link, Confirm signup, Change Email Address, Reset Password), since hosted Supabase
   doesn't read `supabase/templates/`.
3. Set the four `NATIVE_*` variables on the web app and redeploy. Check that
   `https://<host>/.well-known/apple-app-site-association` returns JSON.
4. Set `EXPO_PUBLIC_APP_LINK_HOSTS` to that host in the EAS environment and make a
   new native build. On iOS, EAS turns on the Associated Domains capability when
   it manages the credentials.

Until this is set up, the email's 6-digit code still signs people in to the app,
and the code screen doesn't mention the link.

## Auth events

`public.auth_events` records, per user, every **auth email** Supabase sends
(sign-up confirmation, magic link / email code or password reset, invite,
email change, reauthentication), every **sign-in**, and account changes
(signed up, password updated). A trigger on Supabase's
`auth.audit_log_entries` derives the rows; links, codes and tokens are never
stored. Read-own under RLS; modules may attach `mod_<slug>_*` triggers to it
(`database.triggersOn`), for example to show these events on a CRM timeline.

- GoTrue logs **magic link / email OTP sign-ins and password resets the same
  way** (`user_recovery_requested`), so they share the kind
  `sign_in_or_recovery`.
- An **email change** has no audit action of its own; the trigger detects it
  from the user row GoTrue just updated.
- **Hosted projects:** the trigger needs the auth audit log to be written to
  the database (Supabase's default). If the migration role can't attach a
  trigger to `auth.audit_log_entries`, the migration logs a notice and auth
  events stay empty — check with
  `select count(*) from public.auth_events;` after a sign-in.

## Schema / migration

The global lives in the `cms` schema. After changing the global config,
regenerate types and the migration on a machine with a running database:

```bash
pnpm cms:gen-types        # regenerates packages/cms/src/payload-types.ts
pnpm cms:migrate:create   # generates the cms migration — commit it
```

In dev/CI the table is created by Payload's dev "push"; production runs committed
migrations on first boot (`prodMigrations`). See `CLAUDE.md` → "How to add a
Payload content type".

## What stays in Supabase (not configurable here)

Session/JWT expiry, refresh-token rotation, server-side password requirements,
OTP length/expiry, rate limits, and MFA live in `supabase/config.toml` (or the
hosted dashboard) and are **not** controllable from this screen.

## Invites

Every invite email goes through one sender, `issueInvite`
(`apps/nextjs/src/lib/invites/issue-invite.ts`):

| Invite                                 | Sent from                                                              | Token stored in                      |
| -------------------------------------- | ---------------------------------------------------------------------- | ------------------------------------ |
| Site invite (staff, partner or member) | /admin → Users → Create New, and Users → ⋯ → Resend Invites            | `public.site_invitations` (deny-all) |
| Workspace invite                       | the workspace's Invite step or Settings → Members (docs/WORKSPACES.md) | `public.invitations`                 |

- The token is 32 random bytes, stored only as SHA-256, and expires after
  **Invite Expiry Days** (Authentication → Account Model, default 7).
- Supabase's **Invite user** template (`supabase/templates/invite.html`)
  delivers it and creates the account. The link opens the kit's
  `/invite/{token}` page, not Supabase's one-time token, so Supabase's
  **Email OTP Expiration** (one hour by default) doesn't limit it.
- On that page, **Continue** signs the invited account in
  (`lib/invites/start-session.ts` mints a Supabase sign-in token with the
  admin API and verifies it in the same request), `/accept-invite` sets a
  password, and `/welcome` accepts the invite. Expired, cancelled and used
  links show "Ask for a new invite".
- Resending rotates the token: the old link stops working and the new one
  gets a fresh Invite Expiry Days.
- An address that already has an account gets no email (Supabase refuses
  `email_exists`): a site invite links the account and sets its role, a
  workspace invite shows in the app and gives the admin a link to share.
- Re-inviting an account that never accepted (including one invited before
  kit 2.21.2) first merges the new invite's details into that account, so
  the email gets the new link: Supabase otherwise re-sends the template with
  the details from the first invite.
- Hosted Supabase doesn't read the template file: re-paste
  `supabase/templates/invite.html` into **Authentication → Emails → Invite
  user** after updating to kit 2.21.2. Until you do, invites keep working but
  expire with Supabase's email OTP.
- The billing module's guest-checkout invites don't use a kit token yet; the
  template gives them the `/accept-invite?token_hash=…` link as before. They
  set `redirect_is_accept_invite`, so that link starts with the invite's
  redirect (this app's own origin) instead of the Site URL; see
  [Site URL](#site-url-and-the-email-links). Re-paste the template to get it.

## Site URL and the email links

Every Supabase auth email links into this app: `/confirm-email` (sign-up
confirmation, magic link, password reset, email change) and `/accept-invite`.
The templates build those links from `{{ .SiteURL }}`, so **Supabase's Site
URL (Authentication → URL Configuration) must be the origin this app is
served from**, whether that is the root domain (`example.com`) or a subdomain
(`app.example.com`). The app's own redirects already use its own origin
(`getSiteUrl()`, or the request's origin); only the Site URL is set by hand.

The usual way it goes wrong: the app runs on `app.example.com` and a
marketing site on `example.com` or `www.example.com` shares the same Supabase
project. If the Site URL points at the marketing site, every emailed link
opens a page that site doesn't have, a 404. Set the Site URL to the app and
list the marketing site under **Redirect URLs** (`https://example.com/**`) so
it can still send people back to its own pages.

- **/admin/connections → Sign-In Emails** checks this: it reads the Site URL
  from Supabase (a verify request with a token no account holds, which
  Supabase answers by redirecting to its Site URL and changes nothing) and
  shows an error naming both hosts when they differ
  (`lib/auth/supabase-site-url.ts`).
- Invites sent with a redirect to this app's `/accept-invite` page (billing's
  guest buyers) carry `redirect_is_accept_invite`, and the invite template
  then builds the link from `{{ .RedirectTo }}`, so those links reach the app
  even while the Site URL is wrong. The URL never comes from user metadata:
  an unconfirmed sign-up can choose its own metadata, but only the server
  sets `redirectTo`, and Supabase replaces one that isn't in Redirect URLs
  with the Site URL. The other templates keep `{{ .SiteURL }}`, because a
  signed-in user can change their own metadata.
