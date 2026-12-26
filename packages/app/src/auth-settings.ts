/**
 * Cross-platform shape + helpers for the front-end authentication config that
 * staff edit in the Payload `authentication-settings` global (System →
 * Authentication). The web RSC pages read it via the Local API
 * (`getAuthSettings()` in apps/nextjs/src/lib/payload.ts); the Expo app reads
 * the same data over the public `/api/auth/config` endpoint (see
 * `useAuthConfig`). Both feed the normalized {@link AuthSettings} below into the
 * shared UI logic so web and native render the same methods in the same order.
 *
 * This is a PRESENTATION layer: it decides which methods/forms render, in what
 * order, and which client-side rules apply. Supabase's GoTrue server is still
 * the source of truth for what auth actually works (see docs/AUTH.md).
 */

export type AuthMethod =
  | "password"
  | "magicLink"
  | "emailOtp"
  | "google"
  | "apple"
  | "facebook"
  | "sso";

/** Canonical method set + the order used to backfill any methods a config omits. */
export const AUTH_METHOD_ORDER: readonly AuthMethod[] = [
  "password",
  "magicLink",
  "emailOtp",
  "google",
  "apple",
  "facebook",
  "sso",
];

/** The email-based methods, which collapse into one "Continue with email" entry. */
export const EMAIL_METHODS: readonly AuthMethod[] = [
  "password",
  "magicLink",
  "emailOtp",
];

/** One row of the staff-orderable login-method list (drag to reorder, toggle on/off). */
export interface LoginMethodRow {
  method: AuthMethod;
  enabled: boolean;
}

/**
 * The kit's out-of-the-box method order + enablement (mirrors the global
 * default). Magic link leads, so the default sign-in flow sends a magic link
 * ("check your email") and email-code is the manual fallback; password stays
 * enabled (reachable via "Use password instead" / used for sign-up).
 */
export const DEFAULT_LOGIN_METHODS: LoginMethodRow[] = [
  { method: "magicLink", enabled: true },
  { method: "emailOtp", enabled: true },
  { method: "password", enabled: true },
  { method: "google", enabled: false },
  { method: "apple", enabled: false },
  { method: "facebook", enabled: false },
  { method: "sso", enabled: false },
];

export type EmailDomainMode = "off" | "allowlist" | "blocklist";

/**
 * Whether sign-up asks for a phone number and proves it with a texted code
 * (docs/AUTH.md → Phone numbers). Anything but "off" also lets people with a
 * verified number log in with a texted code.
 */
export type PhoneSignup = "off" | "optional" | "required";

export interface SsoDomain {
  domain: string;
  providerId: string | null;
}

/** Top-level chooser buttons (the three email methods collapse into "email"). */
export type ChooserEntry = "email" | SocialProvider | "sso";

/** Providers with their own "Continue with…" button. */
export type SocialProvider = "google" | "apple" | "facebook";

/**
 * Who signs up for the app (Account model tab). `consumer` is today's D2C flow
 * and the default, so existing clones never change; `business` puts every user
 * in a workspace; `hybrid` asks once after email proof. See docs/WORKSPACES.md.
 */
export type AccountModel = "consumer" | "business" | "hybrid";
export type WorkspaceOnSignup = "ask" | "auto";
export const ACCOUNT_MODELS: readonly AccountModel[] = [
  "consumer",
  "business",
  "hybrid",
];

/** Labels the founder may pick for a workspace; drives every piece of copy. */
export const WORKSPACE_LABELS = [
  "Workspace",
  "Organization",
  "Team",
  "Studio",
  "Practice",
] as const;
export type WorkspaceLabel = (typeof WORKSPACE_LABELS)[number];

/**
 * Built-in onboarding steps, in their default order. Module-contributed steps
 * (PR 3) use keys of the form `module:<slug>:<key>`.
 */
export type BuiltInOnboardingStep =
  "profile" | "invite" | "integrations" | "updates" | "plan";
export const BUILT_IN_ONBOARDING_STEPS: readonly BuiltInOnboardingStep[] = [
  "profile",
  "invite",
  "integrations",
  "updates",
  "plan",
];

/** One row of the staff-orderable onboarding-step list (like login methods). */
export interface OnboardingStepRow {
  step: string;
  enabled: boolean;
}

/** Mirrors the global's default. `plan` (choose a plan) is off by default. */
export const DEFAULT_ONBOARDING_STEPS: OnboardingStepRow[] = [
  { step: "profile", enabled: true },
  { step: "invite", enabled: true },
  { step: "integrations", enabled: true },
  { step: "updates", enabled: true },
  { step: "plan", enabled: false },
];

/** Normalized, fully-defaulted auth config consumed by the UI on both platforms. */
export interface AuthSettings {
  /** Full, deduped, ordered method list (every method present exactly once). */
  loginMethods: LoginMethodRow[];
  /** Enabled methods in the configured order; the first is the primary CTA. */
  orderedMethods: AuthMethod[];
  /** Convenience lookup of enablement by method. */
  methods: Record<AuthMethod, boolean>;
  allowSignups: boolean;
  emailDomainMode: EmailDomainMode;
  emailDomains: string[];
  termsUrl: string;
  privacyUrl: string;
  requireTermsAcceptance: boolean;
  phoneSignup: PhoneSignup;
  /**
   * A payment from someone with no account (guest checkout, a Stripe Payment
   * Link) creates their account and emails an invite. Off: payments are
   * linked to an existing account only. Read by billing's webhook.
   */
  paymentsCreateAccounts: boolean;
  /** Blank/null keeps the app's default role-based routing. */
  postLoginRedirect: string | null;
  postSignupRedirect: string | null;
  minPasswordLength: number;
  requireCaptcha: boolean;
  signInHeading: string | null;
  signUpHeading: string | null;
  subtitle: string | null;
  /** The name step after sign-up. Blank keeps "What's your name?" alone. */
  nameHeading: string | null;
  nameDescription: string | null;
  /** The text on the app's "You're all set" screen. */
  signUpCompleteText: string | null;
  ssoButtonLabel: string;
  ssoDomains: SsoDomain[];
  /** Account model (Individuals / Teams / Both). Never touches RLS. */
  accountModel: AccountModel;
  /** True once the founder (or staff in /admin) has explicitly picked the model. */
  accountModelChosen: boolean;
  /** "Workspace", "Organization", … — substituted into all workspace copy. */
  workspaceLabel: WorkspaceLabel;
  /** Shown before the slug field, e.g. "app.example.com/". Null = derive from the site URL. */
  workspaceUrlPrefix: string | null;
  inviteExpiryDays: number;
  allowInviteLinks: boolean;
  /**
   * Someone signs up with no workspace (Teams, or Both → "With my team"):
   * `ask` sends them to Name your workspace; `auto` makes one for them
   * (docs/WORKSPACES.md → A workspace for everyone).
   */
  workspaceOnSignup: WorkspaceOnSignup;
  /** Join pending invitations without the "You've been invited" step. */
  autoAcceptInvites: boolean;
  /** Full, deduped, ordered onboarding-step list (every built-in step present once). */
  onboardingSteps: OnboardingStepRow[];
}

const recordFromRows = (
  rows: LoginMethodRow[],
): Record<AuthMethod, boolean> => {
  const rec: Record<AuthMethod, boolean> = {
    password: false,
    magicLink: false,
    emailOtp: false,
    google: false,
    apple: false,
    facebook: false,
    sso: false,
  };
  for (const r of rows) rec[r.method] = r.enabled;
  return rec;
};

/** Defaults that mirror the global's field defaults and the kit's prior behavior. */
export const DEFAULT_AUTH_SETTINGS: AuthSettings = {
  loginMethods: DEFAULT_LOGIN_METHODS,
  orderedMethods: DEFAULT_LOGIN_METHODS.filter((r) => r.enabled).map(
    (r) => r.method,
  ),
  methods: recordFromRows(DEFAULT_LOGIN_METHODS),
  allowSignups: true,
  emailDomainMode: "off",
  emailDomains: [],
  termsUrl: "/legal/terms-of-service",
  privacyUrl: "/legal/privacy-policy",
  requireTermsAcceptance: false,
  phoneSignup: "off",
  paymentsCreateAccounts: true,
  postLoginRedirect: null,
  postSignupRedirect: null,
  minPasswordLength: 8,
  requireCaptcha: false,
  signInHeading: null,
  signUpHeading: null,
  subtitle: null,
  nameHeading: null,
  nameDescription: null,
  signUpCompleteText: null,
  ssoButtonLabel: "Continue with SAML SSO",
  ssoDomains: [],
  accountModel: "consumer",
  accountModelChosen: false,
  workspaceLabel: "Workspace",
  workspaceUrlPrefix: null,
  inviteExpiryDays: 7,
  allowInviteLinks: true,
  workspaceOnSignup: "ask",
  autoAcceptInvites: false,
  onboardingSteps: DEFAULT_ONBOARDING_STEPS,
};

// The raw Payload global is loosely typed (every field nullable/optional). These
// helpers coerce defensively so callers always get a complete AuthSettings.
type Raw = Record<string, unknown>;
const asRaw = (v: unknown): Raw =>
  v && typeof v === "object" ? (v as Raw) : {};

const str = (v: unknown, fallback: string): string =>
  typeof v === "string" && v.trim().length > 0 ? v : fallback;

const optStr = (v: unknown): string | null =>
  typeof v === "string" && v.trim().length > 0 ? v.trim() : null;

const bool = (v: unknown, fallback: boolean): boolean =>
  typeof v === "boolean" ? v : fallback;

const num = (v: unknown, fallback: number): number =>
  typeof v === "number" && Number.isFinite(v) ? v : fallback;

const isMethod = (v: unknown): v is AuthMethod =>
  typeof v === "string" && (AUTH_METHOD_ORDER as readonly string[]).includes(v);

/** Read + normalize the orderable `loginMethods` array: dedupe, then backfill any
 * missing methods (disabled) so the list always contains all methods once. */
function normalizeMethods(raw: Raw): LoginMethodRow[] {
  const rowsIn = Array.isArray(raw.loginMethods)
    ? raw.loginMethods.map(asRaw)
    : [];
  if (rowsIn.length === 0) return DEFAULT_LOGIN_METHODS;

  const seen = new Set<AuthMethod>();
  const out: LoginMethodRow[] = [];
  for (const row of rowsIn) {
    if (!isMethod(row.method) || seen.has(row.method)) continue;
    seen.add(row.method);
    out.push({ method: row.method, enabled: bool(row.enabled, false) });
  }
  // Any method the admin removed entirely is backfilled as disabled.
  for (const method of AUTH_METHOD_ORDER) {
    if (!seen.has(method)) out.push({ method, enabled: false });
  }
  return out;
}

const STEP_KEY_RE = /^[a-z0-9][a-z0-9:_-]{0,63}$/;

/** Read + normalize the orderable `onboardingSteps` array: dedupe valid keys,
 * then backfill any missing built-in steps (disabled) at the end. */
function normalizeOnboardingSteps(raw: Raw): OnboardingStepRow[] {
  const rowsIn = Array.isArray(raw.onboardingSteps)
    ? raw.onboardingSteps.map(asRaw)
    : [];
  if (rowsIn.length === 0) return DEFAULT_ONBOARDING_STEPS;

  const seen = new Set<string>();
  const out: OnboardingStepRow[] = [];
  for (const row of rowsIn) {
    const step = typeof row.step === "string" ? row.step.trim() : "";
    if (!STEP_KEY_RE.test(step) || seen.has(step)) continue;
    seen.add(step);
    out.push({ step, enabled: bool(row.enabled, false) });
  }
  for (const step of BUILT_IN_ONBOARDING_STEPS) {
    if (!seen.has(step)) out.push({ step, enabled: false });
  }
  return out;
}

/**
 * Coerce the raw `authentication-settings` global (or the JSON returned by
 * `/api/auth/config`) into a complete {@link AuthSettings}. Idempotent — running
 * it on already-normalized data returns an equivalent value. Unknown/missing
 * fields fall back to {@link DEFAULT_AUTH_SETTINGS}.
 */
export function normalizeAuthSettings(input: unknown): AuthSettings {
  const raw = asRaw(input);
  const d = DEFAULT_AUTH_SETTINGS;

  const loginMethods = normalizeMethods(raw);
  const orderedMethods = loginMethods
    .filter((r) => r.enabled)
    .map((r) => r.method);

  const mode = ((): EmailDomainMode => {
    const v = raw.emailDomainMode;
    return v === "allowlist" || v === "blocklist" || v === "off"
      ? v
      : d.emailDomainMode;
  })();

  const domains = Array.isArray(raw.emailDomains)
    ? raw.emailDomains
        .map((row) =>
          typeof row === "string" ? row : (optStr(asRaw(row).domain) ?? ""),
        )
        .map((s) => s.trim().toLowerCase())
        .filter((s) => s.length > 0)
    : d.emailDomains;

  const ssoDomains: SsoDomain[] = Array.isArray(raw.ssoDomains)
    ? raw.ssoDomains
        .map((row) => asRaw(row))
        .map((row) => ({
          domain: (optStr(row.domain) ?? "").toLowerCase(),
          providerId: optStr(row.providerId),
        }))
        .filter((row) => row.domain.length > 0)
    : d.ssoDomains;

  return {
    loginMethods,
    orderedMethods,
    methods: recordFromRows(loginMethods),
    allowSignups: bool(raw.allowSignups, d.allowSignups),
    emailDomainMode: mode,
    emailDomains: domains,
    termsUrl: str(raw.termsUrl, d.termsUrl),
    privacyUrl: str(raw.privacyUrl, d.privacyUrl),
    requireTermsAcceptance: bool(
      raw.requireTermsAcceptance,
      d.requireTermsAcceptance,
    ),
    phoneSignup:
      raw.phoneSignup === "optional" || raw.phoneSignup === "required"
        ? raw.phoneSignup
        : d.phoneSignup,
    paymentsCreateAccounts: bool(
      raw.paymentsCreateAccounts,
      d.paymentsCreateAccounts,
    ),
    postLoginRedirect: optStr(raw.postLoginRedirect),
    postSignupRedirect: optStr(raw.postSignupRedirect),
    minPasswordLength: Math.min(
      72,
      Math.max(6, num(raw.minPasswordLength, d.minPasswordLength)),
    ),
    requireCaptcha: bool(raw.requireCaptcha, d.requireCaptcha),
    signInHeading: optStr(raw.signInHeading),
    signUpHeading: optStr(raw.signUpHeading),
    subtitle: optStr(raw.subtitle),
    nameHeading: optStr(raw.nameHeading),
    nameDescription: optStr(raw.nameDescription),
    signUpCompleteText: optStr(raw.signUpCompleteText),
    ssoButtonLabel: str(raw.ssoButtonLabel, d.ssoButtonLabel),
    ssoDomains,
    accountModel: (ACCOUNT_MODELS as readonly unknown[]).includes(
      raw.accountModel,
    )
      ? (raw.accountModel as AccountModel)
      : d.accountModel,
    // The global stores a timestamp; the normalized API JSON stores a boolean.
    accountModelChosen:
      raw.accountModelChosen === true ||
      (typeof raw.accountModelChosenAt === "string" &&
        raw.accountModelChosenAt.length > 0),
    workspaceLabel: (WORKSPACE_LABELS as readonly unknown[]).includes(
      raw.workspaceLabel,
    )
      ? (raw.workspaceLabel as WorkspaceLabel)
      : d.workspaceLabel,
    workspaceUrlPrefix: optStr(raw.workspaceUrlPrefix),
    inviteExpiryDays: Math.min(
      30,
      Math.max(1, Math.round(num(raw.inviteExpiryDays, d.inviteExpiryDays))),
    ),
    allowInviteLinks: bool(raw.allowInviteLinks, d.allowInviteLinks),
    workspaceOnSignup:
      raw.workspaceOnSignup === "auto" || raw.workspaceOnSignup === "ask"
        ? raw.workspaceOnSignup
        : d.workspaceOnSignup,
    autoAcceptInvites: bool(raw.autoAcceptInvites, d.autoAcceptInvites),
    onboardingSteps: normalizeOnboardingSteps(raw),
  };
}

/** True when the app runs workspaces (Teams or Both). */
export function isWorkspaceMode(s: AuthSettings): boolean {
  return s.accountModel !== "consumer";
}

/** Enabled methods in the configured order (the first is the primary CTA). */
export function enabledMethodsInOrder(s: AuthSettings): AuthMethod[] {
  return s.orderedMethods;
}

/** The effective primary method: the first enabled one in the configured order. */
export function resolveDefaultMethod(s: AuthSettings): AuthMethod | null {
  return s.orderedMethods[0] ?? null;
}

/**
 * Top-level chooser buttons in order, collapsing the three email methods into a
 * single "email" entry at the position of the first enabled email method.
 */
export function chooserEntries(s: AuthSettings): ChooserEntry[] {
  const out: ChooserEntry[] = [];
  let emailAdded = false;
  for (const method of s.orderedMethods) {
    if (EMAIL_METHODS.includes(method)) {
      if (!emailAdded) {
        out.push("email");
        emailAdded = true;
      }
    } else {
      out.push(method as SocialProvider | "sso");
    }
  }
  return out;
}

/** The email method "Continue with email" leads to: the first enabled one. */
export function primaryEmailMethod(s: AuthSettings): AuthMethod | null {
  return s.orderedMethods.find((m) => EMAIL_METHODS.includes(m)) ?? null;
}

/**
 * True when `email` is permitted by the domain allow/block rules. An off mode or
 * empty list permits everything; malformed emails are left for the email schema.
 */
export function isEmailDomainAllowed(email: string, s: AuthSettings): boolean {
  if (s.emailDomainMode === "off" || s.emailDomains.length === 0) return true;
  const at = email.lastIndexOf("@");
  if (at < 0) return true;
  const domain = email
    .slice(at + 1)
    .trim()
    .toLowerCase();
  const match = s.emailDomains.includes(domain);
  return s.emailDomainMode === "allowlist" ? match : !match;
}

/** The SSO provider params for an email, if its domain maps to a configured provider. */
export function ssoParamsForEmail(
  email: string,
  s: AuthSettings,
): { domain?: string; providerId?: string } | null {
  const at = email.lastIndexOf("@");
  if (at < 0) return null;
  const domain = email
    .slice(at + 1)
    .trim()
    .toLowerCase();
  const entry = s.ssoDomains.find((row) => row.domain === domain);
  if (!entry) return null;
  return entry.providerId
    ? { providerId: entry.providerId }
    : { domain: entry.domain };
}
