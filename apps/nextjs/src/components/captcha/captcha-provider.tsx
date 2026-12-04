"use client";

// Cloudflare Turnstile token provider (Supabase built-in CAPTCHA — see
// docs/TURNSTILE.md and https://supabase.com/docs/guides/auth/auth-captcha).
//
// Renders one Turnstile widget for the app, but only while a token can be
// useful: a visitor with no session, or an anonymous one, is about to hit a
// gated auth call. Once a permanent user is signed in nothing needs a token,
// so no widget is mounted (and it never re-challenges them mid-session).
//
// The widget solves silently (`interaction-only`). In the rare case Cloudflare
// demands a click, the widget is shown in a centered "Quick security check"
// dialog instead of a floating corner badge. Auth calls read `token` and pass
// it as `options.captchaToken`, then call `reset()` (tokens are single-use).
// When no site key is set the provider is inert and `token` is undefined.
//
// The context itself lives in @acme/app so modules (billing's paywall) can
// read the token without importing host code.
import type { TurnstileInstance } from "@marsidev/react-turnstile";
import { useCallback, useMemo, useRef, useState } from "react";
import { Turnstile } from "@marsidev/react-turnstile";
import { ShieldCheckIcon } from "lucide-react";

import type { CaptchaContextValue } from "@acme/app";
import { useSession } from "@acme/api";
import { CaptchaContext, isCaptchaNeeded } from "@acme/app";
import { cn } from "@acme/ui";

export { useCaptcha } from "@acme/app";

export function CaptchaProvider({
  siteKey,
  children,
}: {
  /** NEXT_PUBLIC_TURNSTILE_SITE_KEY; when empty the provider is inert. */
  siteKey?: string;
  children: React.ReactNode;
}) {
  const ref = useRef<TurnstileInstance | undefined>(undefined);
  const [token, setToken] = useState<string>();
  const [interactive, setInteractive] = useState(false);
  const { user, isLoading } = useSession();

  const needed = Boolean(siteKey) && isCaptchaNeeded({ user, isLoading });

  const reset = useCallback(() => ref.current?.reset(), []);
  const value = useMemo<CaptchaContextValue>(
    () => ({ token: needed ? token : undefined, reset }),
    [needed, token, reset],
  );

  return (
    <CaptchaContext.Provider value={value}>
      {children}
      {siteKey && needed && (
        <div
          role={interactive ? "dialog" : undefined}
          aria-modal={interactive ? true : undefined}
          aria-label={interactive ? "Quick security check" : undefined}
          className={cn(
            interactive
              ? "fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4"
              : "pointer-events-none fixed top-0 left-0 size-px overflow-hidden opacity-0",
          )}
        >
          <div
            className={cn(
              interactive &&
                "bg-background grid w-full max-w-sm justify-items-center gap-4 rounded-lg border p-6 shadow-lg",
            )}
          >
            {interactive && (
              <div className="grid justify-items-center gap-1 text-center">
                <ShieldCheckIcon className="text-muted-foreground size-6" />
                <h2 className="text-lg leading-none font-semibold">
                  Quick security check
                </h2>
                <p className="text-muted-foreground text-sm">
                  Confirm you&rsquo;re human to continue.
                </p>
              </div>
            )}
            <Turnstile
              ref={ref}
              siteKey={siteKey}
              options={{ appearance: "interaction-only", size: "normal" }}
              onSuccess={(t) => {
                setToken(t);
                setInteractive(false);
              }}
              onExpire={() => {
                setToken(undefined);
                ref.current?.reset();
              }}
              onError={() => {
                setToken(undefined);
                setInteractive(false);
              }}
              onBeforeInteractive={() => setInteractive(true)}
              onAfterInteractive={() => setInteractive(false)}
              onUnsupported={() => setInteractive(false)}
            />
          </div>
        </div>
      )}
    </CaptchaContext.Provider>
  );
}
