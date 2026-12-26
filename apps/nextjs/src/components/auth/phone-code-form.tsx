"use client";

import { useEffect, useState } from "react";

import { phoneErrorMessage } from "@acme/app";
import {
  countryOf,
  formatPhone,
  phoneStart,
  toE164,
  typePhone,
} from "@acme/app/phone";

import { StepHeading } from "~/components/onboarding/onboarding-shell";
import { Button } from "~/components/ui/button";
import { Field, FieldError, FieldGroup } from "~/components/ui/field";
import { Input } from "~/components/ui/input";
import {
  InputOTP,
  InputOTPGroup,
  InputOTPSlot,
} from "~/components/ui/input-otp";
import { Spinner } from "~/components/ui/spinner";
import { authErrorMessage } from "~/lib/supabase/config";

/** Supabase's default gap between two texts to one number. */
const RESEND_SECONDS = 60;

const errorText = (error: unknown) =>
  phoneErrorMessage(error) ?? authErrorMessage(error);

/**
 * A phone number, then the 6-digit code texted to it. Sign-up (/welcome/phone)
 * and logging in by phone (AuthFlow) differ only in what they send and verify.
 */
export function PhoneCodeForm({
  layout = "step",
  locale,
  sendCode,
  verifyCode,
  secondary,
}: {
  /** `centered` matches the sign-in card, `step` the onboarding pages. */
  layout?: "step" | "centered";
  /** Whose country code to start with; the browser's when omitted. */
  locale?: string;
  /**
   * Text the code. `verified`: the number is already theirs, there is no code
   * to wait for, and the caller is leaving the page.
   */
  sendCode: (phone: string) => Promise<{ verified: boolean } | void>;
  /** Check the code and leave the page. Throws when it's wrong. */
  verifyCode: (phone: string, code: string) => Promise<void>;
  /** Under the buttons on the first screen, such as "Not now". */
  secondary?: React.ReactNode;
}) {
  const country = countryOf(
    locale ?? (typeof navigator === "undefined" ? null : navigator.language),
  );
  const [value, setValue] = useState(() => phoneStart(country));
  /** The number a code went to; null while asking for it. */
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [wait, setWait] = useState(0);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const centered = layout === "centered";

  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  async function send(phone: string) {
    setPending(true);
    setError(null);
    try {
      const sent = await sendCode(phone);
      if (sent?.verified) return;
      setSentTo(phone);
      setCode("");
      setWait(RESEND_SECONDS);
    } catch (e) {
      setError(errorText(e));
    }
    setPending(false);
  }

  async function verify(entered: string) {
    if (!sentTo || pending || entered.length < 6) return;
    setPending(true);
    setError(null);
    try {
      // Stays pending: the page is on its way out.
      await verifyCode(sentTo, entered);
    } catch (e) {
      setError(errorText(e));
      setCode("");
      setPending(false);
    }
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (sentTo) {
      void verify(code);
      return;
    }
    const phone = toE164(value);
    if (phone) void send(phone);
    else setError("Enter your full phone number, with its country code.");
  }

  const heading = (
    <StepHeading
      title={sentTo ? "Verify your phone number" : "What’s your phone number?"}
      description={
        sentTo ? (
          <>
            We sent a 6-digit code to{" "}
            <span className="text-foreground font-medium">
              {formatPhone(sentTo)}
            </span>
            .
          </>
        ) : (
          "We’ll text you a 6-digit code. Message and data rates may apply."
        )
      }
    />
  );

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-6">
      {centered ? <div className="text-center">{heading}</div> : heading}
      <FieldGroup className="gap-3">
        <Field data-invalid={error ? true : undefined}>
          {sentTo ? (
            <div className={centered ? "flex justify-center" : undefined}>
              <InputOTP
                key="code"
                maxLength={6}
                value={code}
                onChange={(next) => {
                  setCode(next);
                  setError(null);
                }}
                onComplete={(entered: string) => void verify(entered)}
                aria-label="6-digit code"
                autoComplete="one-time-code"
                autoFocus
              >
                <InputOTPGroup>
                  {Array.from({ length: 6 }, (_, i) => (
                    <InputOTPSlot key={i} index={i} />
                  ))}
                </InputOTPGroup>
              </InputOTP>
            </div>
          ) : (
            <Input
              key="phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              aria-label="Phone number"
              aria-invalid={!!error}
              autoFocus
              className={centered ? "text-center" : undefined}
              value={value}
              onChange={(e) => {
                setValue(typePhone(e.target.value, value, country));
                setError(null);
              }}
            />
          )}
          <FieldError className={centered ? "text-center" : undefined}>
            {error}
          </FieldError>
        </Field>
        <div
          className={`text-muted-foreground flex gap-4 text-sm ${centered ? "justify-center" : ""}`}
        >
          {sentTo ? (
            <>
              <TextButton
                disabled={pending || wait > 0}
                onClick={() => void send(sentTo)}
              >
                {wait > 0 ? `Resend code in ${wait}s` : "Resend code"}
              </TextButton>
              <TextButton
                disabled={pending}
                onClick={() => {
                  setSentTo(null);
                  setError(null);
                }}
              >
                Change number
              </TextButton>
            </>
          ) : (
            <TextButton
              disabled={pending}
              onClick={(e) => {
                setValue("+");
                setError(null);
                e.currentTarget.form?.querySelector("input")?.focus();
              }}
            >
              Change country code
            </TextButton>
          )}
        </div>
      </FieldGroup>
      <div className="flex flex-col gap-3">
        <Button
          type="submit"
          size={centered ? undefined : "lg"}
          className="w-full"
          disabled={pending || (sentTo !== null && code.length < 6)}
        >
          {pending ? <Spinner /> : null}
          Continue
        </Button>
        {!sentTo && secondary}
      </div>
    </form>
  );
}

function TextButton(props: React.ComponentProps<"button">) {
  return (
    <button
      type="button"
      className="underline underline-offset-4 disabled:no-underline disabled:opacity-60"
      {...props}
    />
  );
}
