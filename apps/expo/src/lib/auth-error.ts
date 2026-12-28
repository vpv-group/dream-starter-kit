/** What to tell someone when Supabase refuses a sign-in request. */
export function authErrorText(
  error: unknown,
  fallback = "Something went wrong. Please try again.",
): string {
  const { code, status } = (error ?? {}) as { code?: string; status?: number };
  const message = error instanceof Error ? error.message : "";
  // Sign-in never creates an account, so Supabase refuses an unknown address.
  if (code === "otp_disabled") {
    return "We couldn’t find an account for that email.";
  }
  if (code === "signup_disabled") return "New sign-ups are closed right now.";
  if (code === "otp_expired") {
    return "That code didn’t work. Check it, or send a new one.";
  }
  if (code === "captcha_failed") {
    return "The security check didn’t finish. Please try again.";
  }
  if (status === 429 || code?.endsWith("_rate_limit")) {
    return "Too many requests right now. Wait a minute and try again.";
  }
  if (/failed to fetch|network request failed|load failed/i.test(message)) {
    return "Couldn’t connect. Check your internet connection and try again.";
  }
  // A gateway hiccup can produce a JSON blob instead of a sentence.
  if (!message.trim() || /^[{[\]}\s]*$/.test(message)) return fallback;
  return message;
}
