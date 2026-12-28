# Cloudflare Turnstile (CAPTCHA / bot protection)

The kit protects its Supabase auth endpoints — **anonymous sign-in**, sign-in,
sign-up, OTP, and password reset — with [Cloudflare Turnstile](https://www.cloudflare.com/application-services/products/turnstile/),
a free, privacy-friendly CAPTCHA. We use Supabase's **built-in** CAPTCHA support
(Supabase verifies the token server-side — there is **no** custom edge function),
following Supabase's [Enable CAPTCHA Protection](https://supabase.com/docs/guides/auth/auth-captcha)
guide. When enabled, the client renders a widget that solves silently and passes the
resulting token to `supabase.auth.*` as `options.captchaToken`. CAPTCHA is **off by
default** (no widget in the bundle); section 3 shows how to turn it on.
The Expo app has a WebView-based `CaptchaProvider` (section 3b), inert until
`EXPO_PUBLIC_TURNSTILE_SITE_KEY` is set.

> Why it matters here: enabling anonymous sign-ins (`enable_anonymous_sign_ins`)
> lets a visitor get a real `auth.uid()` on their first action (favoriting any content).
> Without a CAPTCHA, that endpoint is an open door for bots to mint accounts. Turnstile
> closes it. **Enabling CAPTCHA is global** — once on, _every_ auth call must send a
> token, so the sign-in/sign-up forms send one too.

---

## 1. Create the Turnstile widget (Cloudflare dashboard)

1. Sign in to the [Cloudflare dashboard](https://dash.cloudflare.com) → **Turnstile**
   (left nav) → **Add widget**.
2. **Widget name:** e.g. `meet-dream`.
3. **Hostnames:** add every domain the app runs on:
   - your production domain (e.g. `meetdream.com`)
   - any preview domains you use (e.g. `*.vercel.app` — or add specific preview hosts)
   - `localhost` **and** `127.0.0.1` for local development
4. **Widget Mode:** choose **Managed** (the kit renders it `interaction-only`:
   silent unless Cloudflare needs a click, which opens a "Quick security check"
   dialog). An **Invisible** widget can't show a challenge, so a flagged visitor
   gets no way to pass it.
5. Click **Create**. Cloudflare shows two values — copy both:
   - **Site Key** (public, starts with `0x...`) → goes in our app env.
   - **Secret Key** (private) → goes in **Supabase** (never in our app/client).

> Cloudflare reference: [Create a widget](https://developers.cloudflare.com/turnstile/get-started/widget-management/dashboard/).

---

## 2. Add the keys to the right places

The **Site Key is public** (compiled into the browser bundle). The **Secret Key
belongs to Supabase**, which performs the server-side `siteverify` — our Next.js
app never sees it.

### a) Site Key → our env (public)

Add to `.env` (local) and your host (e.g. Vercel project env), and it's already
declared in the zod schemas:

```bash
NEXT_PUBLIC_TURNSTILE_SITE_KEY=0xAAAAAAAAAAAAAAAAAAAAAA
```

- Declared in `apps/nextjs/src/env.ts` (`client` block + `experimental__runtimeEnv`)
  and `packages/config/src/env.ts` (`clientEnvSchema`), both **optional** — if unset,
  the app skips the widget (use only with CAPTCHA disabled in Supabase).
- Also listed in `.env.example`.

**Mobile (Expo)** takes the **same** site key under its own public name — set it
in `.env` locally and in your EAS environment / build profile for store builds:

```bash
EXPO_PUBLIC_TURNSTILE_SITE_KEY=0xAAAAAAAAAAAAAAAAAAAAAA
```

It's mapped onto `clientEnvSchema.TURNSTILE_SITE_KEY` in `apps/expo/src/lib/env.ts`
(optional; unset = the native provider is inert). `EXPO_PUBLIC_*` values are
inlined at **build** time, so changing it needs a new build/update.

### b) Secret Key → Supabase

**Hosted Supabase:** Dashboard → **Authentication** → **Bot and Abuse Protection**
→ enable **Enable CAPTCHA protection**, choose provider **Turnstile**, paste the
**Secret Key**, **Save**. (Equivalent dashboard path:
`https://supabase.com/dashboard/project/_/auth/protection`.)

**Local development** (`supabase/config.toml`) — the secret is read from an env var
so it stays out of git:

```toml
[auth.captcha]
enabled = true
provider = "turnstile"
secret_key = "env(TURNSTILE_SECRET_KEY)"
```

and in your local `.env`:

```bash
# Supabase reads this (NOT compiled into our client bundle)
TURNSTILE_SECRET_KEY=0x1111111111111111111111111111111111
```

> `enable_anonymous_sign_ins = true` must also be set under `[auth]` in
> `config.toml` for the anonymous-account flow.

**Optional: let `/admin/connections` check the secret.** The app never
verifies tokens itself, so it doesn't need the secret. Set the same
`TURNSTILE_SECRET_KEY` in the app's environment (Vercel → Environment
Variables) and the Cloudflare Turnstile card asks Cloudflare whether it is
valid, with a token no widget issued: nothing is verified or counted
against a visitor (docs/CONNECTIONS.md → turnstile). It can't see the copy
in Supabase, so keep the two the same.

---

## 3. Client usage (how the token is sent)

The auth helpers in `packages/app/src/auth.ts` already accept a token and pass it
through to Supabase as `options.captchaToken`:

- `ensureAnonSession(client, { captchaToken })` → `signInAnonymously({ options: { captchaToken } })`
- the same `captchaToken` belongs on `signInWithPassword` / `signUp` /
  `signInWithOtp` / `resetPasswordForEmail` (CAPTCHA is global once enabled).

The token is **optional**: when CAPTCHA is disabled (the default — and in local/CI),
callers pass `undefined` and everything works tokenless. **There is no CAPTCHA widget
in the bundle by default** (no `@marsidev/react-turnstile` dependency), so enabling
CAPTCHA is a deliberate, two-part step:

1. Enable it in Supabase (section 2b) and set the site key (section 2a).
2. Add the frontend widget and feed its token to the auth helper. Per the Supabase
   [auth-captcha guide](https://supabase.com/docs/guides/auth/auth-captcha), install
   the React component and capture the token:

   ```bash
   pnpm -F @acme/nextjs add @marsidev/react-turnstile
   ```

   ```tsx
   import type { TurnstileInstance } from "@marsidev/react-turnstile";
   import { Turnstile } from "@marsidev/react-turnstile";

   import { ensureAnonSession } from "@acme/app";

   const [captchaToken, setCaptchaToken] = useState<string>();
   const captcha = useRef<TurnstileInstance>(null);

   <Turnstile
     siteKey={env.NEXT_PUBLIC_TURNSTILE_SITE_KEY}
     options={{ appearance: "interaction-only", size: "normal" }}
     onSuccess={setCaptchaToken}
     ref={captcha}
   />;

   // before the first per-user write (e.g. favoriting any content):
   await ensureAnonSession(supabase, { captchaToken });
   captcha.current?.reset(); // tokens are single-use
   ```

   Never use `size: "invisible"`: Cloudflare then paints any challenge as a floating
   corner badge, and a Managed one can't be solved at all.

   The kit's own web provider (`components/captcha/captcha-provider.tsx`) does this
   for you: it mounts the widget only while a token can be used (no session, or an
   anonymous one; `isCaptchaNeeded` in `@acme/app`), so a signed-in member is never
   challenged, and it shows an interactive challenge in a centered dialog.

### 3b. Mobile (Expo)

React Native has no DOM, so the native `CaptchaProvider`
(`apps/expo/src/lib/captcha.tsx`) hosts the widget in a
[`react-native-webview`](https://github.com/react-native-webview/react-native-webview)
that loads **a real page of the web app**, `<site>/native/turnstile`
(`apps/nextjs/src/app/native/turnstile/route.ts`, which serves
`buildTurnstileHtml` from `@acme/app` with the web app's own
`NEXT_PUBLIC_TURNSTILE_SITE_KEY`). That page loads
`https://challenges.cloudflare.com/turnstile/v0/api.js` with the same
`appearance: "interaction-only"` widget and `postMessage`s each token (and
expiry / error / interactive events) back to React Native. Loading the site's
own page is what Cloudflare documents for WebViews
([mobile implementation](https://developers.cloudflare.com/turnstile/get-started/mobile-implementation));
the earlier approach, an HTML string with a `baseUrl`, looped on the
interactive challenge on iOS. The same
`getToken` / `takeToken` / `reset` state machine as the web provider
(`createCaptchaTokenStore` in `@acme/app`, unit-tested) backs `useCaptcha()`:

```tsx
const { takeToken } = useCaptcha(); // from "~/lib/captcha"
await signInWithPassword(supabase, values, { captchaToken: await takeToken() });
```

- **Mounted in `app/(auth)/_layout.tsx`** — only the auth screens (sign-in,
  sign-up, forgot-password) load the WebView; signed-in screens never do. Every
  gated call there passes `captchaToken: await takeToken()` — password sign-in,
  magic link / email code (`signInWithOtp`), sign-up, password reset and SAML SSO
  (`nativeSSO`). OAuth (`exchangeCodeForSession`) and `verifyOtp` are exempt.
- **Hostname check.** The WebView loads `<EXPO_PUBLIC_API_URL origin>/native/turnstile`
  (`turnstilePageUrl`), so Turnstile sees the **web app's own hostname**.
  Production builds must point `EXPO_PUBLIC_API_URL` at the deployed site (e.g.
  `https://example.com`). A host missing from the widget's **Hostname** list
  fails with `Turnstile error 110200` (logged as `[captcha] …`). The page answers
  404 until the web app has `NEXT_PUBLIC_TURNSTILE_SITE_KEY`. Locally, use the
  always-pass test keys (section 4), which skip the hostname check.
- **Turning it on.** `EXPO_PUBLIC_TURNSTILE_SITE_KEY` switches the mobile CAPTCHA
  on (unset = inert, no token sent). The page uses the web app's key, so set both
  to the same widget.
- **Interaction.** The WebView sits offscreen (opacity 0) while Cloudflare solves
  silently. When it demands interaction (`before-interactive-callback`) and a
  sign-in is waiting for the token, the keyboard closes and the same WebView is
  shown in a small bottom sheet ("Quick security check" + Cancel); `takeToken()`
  keeps waiting (up to 2 min) while it's up, and Cancel ends the wait at once. It's never remounted,
  so the solve isn't restarted. The default wait is 15s (the WebView has to boot
  and fetch `api.js` first).

> **Requires a new native build.** `react-native-webview` is a **native module**,
> so the change can't ship as a JS-only OTA update or run in an older dev client /
> store binary: run `eas build` (both `development` for your dev client and
> `production` for the stores) before relying on it. Expo Go already bundles
> `react-native-webview`, so it works there too.

---

## 4. Local / CI testing (always-pass keys)

Turnstile publishes [test keys](https://developers.cloudflare.com/turnstile/troubleshooting/testing/)
that never challenge — use them locally and in CI so Playwright / RLS tests and cloud
sessions aren't blocked:

| Purpose                               | Site key                   | Secret key                            |
| ------------------------------------- | -------------------------- | ------------------------------------- |
| **Always passes** (use for dev/CI)    | `1x00000000000000000000AA` | `1x0000000000000000000000000000000AA` |
| Always blocks (test the failure path) | `2x00000000000000000000AB` | `2x0000000000000000000000000000000AA` |
| Forces an interactive challenge       | `3x00000000000000000000FF` | (n/a)                                 |

So a typical local `.env`:

```bash
NEXT_PUBLIC_TURNSTILE_SITE_KEY=1x00000000000000000000AA
TURNSTILE_SECRET_KEY=1x0000000000000000000000000000000AA
```

> Use the **real** keys only on hosted/production. The cloud-session SessionStart
> hook leaves unset optional vars commented out (empty strings fail the zod
> `min(1)` checks), so CAPTCHA stays effectively off in cloud sessions unless you
> add the test keys.

---

## 5. Verify

1. With CAPTCHA enabled in Supabase but **no** token sent, an auth call should fail
   with a `captcha` error → confirms enforcement is on.
2. With the widget mounted (real or test site key), the same call succeeds — on web
   and on a native build (sign in / sign up / email code / reset password).
3. Favorite any content as a logged-out visitor → an anonymous `auth.users` row is
   created (the `signInAnonymously` call carried a valid token).
