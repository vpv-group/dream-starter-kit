/**
 * All Settings card status (W23): one line and an optional pill per kit
 * settings page, from that global's saved values. Pure, so it's tested
 * without Payload.
 */

export interface CardStatus {
  line: string;
  pill?: { label: string; style: "success" | "warning" | "light-gray" };
}

const METHOD_LABELS: Record<string, string> = {
  password: "Password",
  magicLink: "Magic Link",
  emailOtp: "Email Code",
  google: "Google",
  apple: "Apple",
  facebook: "Facebook",
  sso: "SSO",
};

const date = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });

export function authStatus(
  doc: {
    loginMethods?:
      { method?: string | null; enabled?: boolean | null }[] | null;
  } | null,
): CardStatus {
  const on = (doc?.loginMethods ?? [])
    .filter((m) => m.enabled && m.method)
    .map((m) => METHOD_LABELS[m.method ?? ""] ?? m.method ?? "");
  return on.length > 0
    ? { line: `Sign-in: ${on.join(", ")}` }
    : {
        line: "No sign-in method is on",
        pill: { label: "Check", style: "warning" },
      };
}

export function aiStatus(doc: { enabled?: boolean | null } | null): CardStatus {
  return doc?.enabled === false
    ? {
        line: "Image generation is off",
        pill: { label: "Off", style: "light-gray" },
      }
    : { line: "Image generation is on" };
}

export function communityStatus(
  doc: { commentsNeedApproval?: boolean | null } | null,
): CardStatus {
  return {
    line: doc?.commentsNeedApproval
      ? "Comments wait for approval"
      : "Comments publish at once",
  };
}

export function profileFieldsStatus(
  doc: { fields?: unknown[] | null } | null,
): CardStatus {
  const n = doc?.fields?.length ?? 0;
  return {
    line:
      n === 0
        ? "No extra fields on member profiles"
        : `${n} extra ${n === 1 ? "field" : "fields"} on member profiles`,
  };
}

/** `latest` is the newest version's status; `publishedAt` the live one's date. */
export function themeStatus(
  latest: string | null,
  publishedAt: string | null,
): CardStatus {
  const line = publishedAt
    ? `Published ${date(publishedAt)}`
    : "The built-in theme";
  return latest === "draft"
    ? { line, pill: { label: "Unpublished Changes", style: "warning" } }
    : { line };
}

export function licenseStatus(
  doc: {
    licenseKeyPrefix?: string | null;
    lastReportedAt?: string | null;
  } | null,
): CardStatus {
  if (!doc?.licenseKeyPrefix) {
    return {
      line: "Your free site license",
      pill: { label: "Not Registered", style: "warning" },
    };
  }
  return {
    line: doc.lastReportedAt
      ? `Last report ${date(doc.lastReportedAt)}`
      : "Your free site license",
    pill: { label: "Active", style: "success" },
  };
}
