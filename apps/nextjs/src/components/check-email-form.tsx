"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";

import { resendSignUpEmail, verifySignUpCode } from "@acme/app";
import { cn } from "@acme/ui";
import { toast } from "@acme/ui/toast";

import { useCaptcha } from "~/components/captcha/captcha-provider";
import { Button } from "~/components/ui/button";
import { Field, FieldDescription, FieldGroup } from "~/components/ui/field";
import { Input } from "~/components/ui/input";
import {
  InputOTP,
  InputOTPGroup,
  InputOTPSlot,
} from "~/components/ui/input-otp";
import { authCallbackUrl } from "~/lib/site-url";
import { createClient } from "~/lib/supabase/client";
import { authErrorMessage, localMailpitUrl } from "~/lib/supabase/config";

/**
 * Post-sign-up "Check your email" screen (email confirmations are on, the
 * hosted Supabase default). Three views:
 *
 * - `link` (default, arriving with ?email=): the confirmation email is out;
 *   its link lands on /confirm-email, which verifies the token_hash (works
 *   from any browser/device, including for re-sent emails).
 * - `code`: manual entry of the 6-digit code from the same email — verifyOtp
 *   establishes the session right here.
 * - `email` (no ?email=, e.g. direct navigation): ask for the address and
 *   re-send the confirmation email.
 *
 * On success we hard-navigate to /welcome (same reasoning as signup-form: the
 * server must re-read the fresh auth cookie), which routes the founder into
 * /cms-setup and everyone else to /a.
 */
export function CheckEmailForm({
  className,
  ...props
}: React.ComponentProps<"div">) {
  const supabase = createClient();
  const { token: captchaToken, reset: resetCaptcha } = useCaptcha();
  const emailParam = useSearchParams().get("email");

  const [email, setEmail] = useState(emailParam ?? "");
  const [view, setView] = useState<"link" | "code" | "email">(
    emailParam ? "link" : "email",
  );
  const [code, setCode] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // On a local Supabase stack no email is ever sent — Mailpit captures it.
  // Point the developer straight at the inbox. The fixed `id` dedupes the
  // StrictMode double-effect; stays up until dismissed since the emailed
  // link/code is the only way forward.
  useEffect(() => {
    const mailpit = localMailpitUrl();
    if (!mailpit) return;
    toast.info("Local dev: emails land in Mailpit", {
      id: "mailpit-hint",
      description: "Confirmation emails are captured locally, never sent.",
      duration: Infinity,
      action: {
        label: "Open Mailpit",
        onClick: () => window.open(mailpit, "_blank", "noopener,noreferrer"),
      },
    });
    return () => {
      toast.dismiss("mailpit-hint");
    };
  }, []);

  async function onVerifyCode(e: React.FormEvent) {
    e.preventDefault();
    if (code.trim().length < 6) {
      setError("Please enter a valid verification code.");
      return;
    }
    setPending(true);
    setError(null);
    try {
      await verifySignUpCode(supabase, email, code.trim());
      window.location.assign("/welcome");
    } catch (err) {
      setError(authErrorMessage(err, "That code didn’t work. Try again."));
      setPending(false);
    }
  }

  async function onResend(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    try {
      await resendSignUpEmail(supabase, email, {
        emailRedirectTo: authCallbackUrl("/welcome"),
        captchaToken,
      });
      setView("link");
    } catch (err) {
      setError(authErrorMessage(err, "Could not send the email. Try again."));
    } finally {
      setPending(false);
      resetCaptcha();
    }
  }

  return (
    <div className={cn("flex flex-col gap-6", className)} {...props}>
      <FieldGroup>
        <div className="flex flex-col items-center gap-2 text-center">
          <div className="flex size-8 items-center justify-center rounded-md">
            {/* Brand mark from the favicon set (auto light/dark). */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/favicon.svg" alt="" aria-hidden className="size-6" />
          </div>
          {view === "email" ? (
            <h1 className="text-xl font-bold">What’s your email address?</h1>
          ) : (
            <>
              <h1 className="text-xl font-bold">Check your email</h1>
              <FieldDescription>
                We’ve sent you a temporary login{" "}
                {view === "code" ? "code" : "link"}.
                <br />
                Please check your inbox at{" "}
                <span className="text-foreground font-medium">{email}</span>.
              </FieldDescription>
            </>
          )}
        </div>

        {view === "link" && (
          <Field>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setError(null);
                setView("code");
              }}
            >
              Enter code manually
            </Button>
          </Field>
        )}

        {view === "code" && (
          <form onSubmit={(e) => void onVerifyCode(e)}>
            <FieldGroup>
              <Field>
                <div className="flex justify-center">
                  <InputOTP
                    maxLength={6}
                    value={code}
                    onChange={setCode}
                    aria-label="Login code"
                    autoFocus
                  >
                    <InputOTPGroup>
                      <InputOTPSlot index={0} />
                      <InputOTPSlot index={1} />
                      <InputOTPSlot index={2} />
                      <InputOTPSlot index={3} />
                      <InputOTPSlot index={4} />
                      <InputOTPSlot index={5} />
                    </InputOTPGroup>
                  </InputOTP>
                </div>
              </Field>
              <Field>
                <Button type="submit" disabled={pending || !code.trim()}>
                  {pending ? "Verifying…" : "Continue with login code"}
                </Button>
              </Field>
            </FieldGroup>
          </form>
        )}

        {view === "email" && (
          <form onSubmit={(e) => void onResend(e)}>
            <FieldGroup>
              <Field>
                <Input
                  type="email"
                  aria-label="Email"
                  placeholder="m@example.com"
                  autoComplete="email"
                  className="text-center"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </Field>
              <Field>
                <Button type="submit" disabled={pending || !email.trim()}>
                  {pending ? "Sending…" : "Continue with email"}
                </Button>
              </Field>
            </FieldGroup>
          </form>
        )}

        {error && (
          <FieldDescription className="text-destructive text-center">
            {error}
          </FieldDescription>
        )}

        <FieldDescription className="text-center">
          <Link href="/sign-in">Back to login</Link>
        </FieldDescription>
      </FieldGroup>
    </div>
  );
}
