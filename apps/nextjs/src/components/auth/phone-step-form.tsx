"use client";

import { useState } from "react";

import { sendPhoneCode, useSavePhone } from "@acme/app";
import { toast } from "@acme/ui/toast";

import { PhoneCodeForm } from "~/components/auth/phone-code-form";
import { Button } from "~/components/ui/button";
import { createClient } from "~/lib/supabase/client";

/** Prove a phone number for the signed-in account, then go on to `next`. */
export function PhoneStepForm({
  locale,
  next,
  leave,
}: {
  locale?: string;
  next: string;
  /** `skip` puts an optional step off for good; null = no way past it. */
  leave: "skip" | "cancel" | null;
}) {
  const savePhone = useSavePhone();
  const [leaving, setLeaving] = useState(false);

  async function onLeave() {
    setLeaving(true);
    try {
      if (leave === "skip") await savePhone.mutateAsync("skip");
      window.location.assign(next);
    } catch {
      setLeaving(false);
      toast.error("Something went wrong. Please try again.");
    }
  }

  return (
    <PhoneCodeForm
      locale={locale}
      sendCode={async (phone) => {
        const sent = await sendPhoneCode(createClient(), phone);
        if (sent.verified) window.location.assign(next);
        return sent;
      }}
      verifyCode={async (phone, code) => {
        await savePhone.mutateAsync({ phone, code });
        window.location.assign(next);
      }}
      secondary={
        leave && (
          <Button
            type="button"
            variant="ghost"
            disabled={leaving}
            onClick={() => void onLeave()}
          >
            {leave === "skip" ? "Not now" : "Cancel"}
          </Button>
        )
      }
    />
  );
}
