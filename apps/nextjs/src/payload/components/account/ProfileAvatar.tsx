"use client";

import { useEffect, useState } from "react";
import { useAuth, useConfig } from "@payloadcms/ui";

import "./account.css";

interface Upload {
  url?: string | null;
  thumbnailURL?: string | null;
}

/** The first letters of a name or email, for the fallback avatar. */
export function initials(name: string): string {
  const words = name
    .replace(/@.*$/, "")
    .split(/[\s._-]+/)
    .filter(Boolean);
  return (
    words
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? "")
      .join("") || "?"
  );
}

/**
 * The admin header's account picture (`admin.avatar`, PLAN §23.11): the
 * person's profile photo from Users → Avatar, else their initials.
 */
export function ProfileAvatar() {
  const { user } = useAuth<{
    avatar?: number | string | Upload | null;
    displayName?: string | null;
    email?: string | null;
  }>();
  const {
    config: {
      routes: { api: apiRoute },
    },
  } = useConfig();
  const avatar = user?.avatar;
  const direct =
    avatar && typeof avatar === "object"
      ? (avatar.thumbnailURL ?? avatar.url ?? null)
      : null;
  const avatarId =
    typeof avatar === "string" || typeof avatar === "number"
      ? String(avatar)
      : null;
  const [fetched, setFetched] = useState<{ id: string; url: string } | null>(
    null,
  );

  useEffect(() => {
    if (!avatarId) return;
    let cancelled = false;
    void fetch(`${apiRoute}/media/${avatarId}?depth=0`, {
      credentials: "include",
    })
      .then((res) => (res.ok ? (res.json() as Promise<Upload>) : null))
      .then((doc) => {
        const url = doc?.thumbnailURL ?? doc?.url;
        if (!cancelled && url) setFetched({ id: avatarId, url });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [apiRoute, avatarId]);

  const url = direct ?? (fetched?.id === avatarId ? fetched.url : null);
  const name = user?.displayName ?? user?.email ?? "";
  return url ? (
    // eslint-disable-next-line @next/next/no-img-element -- admin chrome, tiny
    <img alt="" className="kit-avatar" src={url} />
  ) : (
    <span aria-hidden className="kit-avatar kit-avatar--initials">
      {initials(name)}
    </span>
  );
}
