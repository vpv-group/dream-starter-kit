import { useCallback } from "react";
import { useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";

import type { PostSignInResult } from "@acme/app";
import { NATIVE_ALL_SET_PATH, nativePostSignInPath } from "@acme/app";

import { signInFinished } from "./auth";
import { clientEnv } from "./env";
import { clearPendingEmail, setReturnTo, takeReturnTo } from "./pending-auth";
import { supabase } from "./supabase";

/** Never hold someone at the door for a slow server. */
const TIMEOUT_MS = 8_000;

/**
 * Run the website's after-sign-in steps (POST /api/auth/post-sign-in, the
 * app's /welcome). Null when it can't be reached: the person is signed in
 * either way, and the site's own backstops catch up later.
 */
async function postSignIn(invite?: string): Promise<PostSignInResult | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const { data } = await supabase.auth.getSession();
    if (!data.session) return null;
    const res = await fetch(
      new URL("/api/auth/post-sign-in", clientEnv.APP_URL).toString(),
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${data.session.access_token}`,
        },
        body: JSON.stringify({ invite }),
        signal: controller.signal,
      },
    );
    return res.ok ? ((await res.json()) as PostSignInResult) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Leave the sign-in screens after a session starts. Goes to the first of: the
 * path the email link named, the screen the person first tried to open, where
 * the website's rules send them, home.
 */
export function useEnterApp(): (linkPath?: string | null) => Promise<void> {
  const router = useRouter();
  const queryClient = useQueryClient();
  return useCallback(
    async (linkPath) => {
      const returnTo = await takeReturnTo();
      await clearPendingEmail();
      // Apple's name first, or the next step would ask for it.
      await signInFinished();
      const target = linkPath ?? returnTo;
      const invite = /^\/invite\/([^/?#]+)/.exec(target ?? "")?.[1];
      const result = await postSignIn(invite);
      // Signed out again (or never signed in) while waiting: stay put.
      const { data } = await supabase.auth.getSession();
      if (!data.session) return;
      // Anything cached belongs to the signed-out or previous person.
      void queryClient.invalidateQueries();
      // Finish sign-up first; each step runs this again and goes on from there.
      if (result?.reason === "signup-step") {
        if (target) await setReturnTo(target);
        router.replace(nativePostSignInPath(result) ?? "/");
        return;
      }
      const decided = result ? nativePostSignInPath(result) : null;
      // An invite the server just accepted has nothing left to show.
      const accepted =
        invite !== undefined &&
        result !== null &&
        result.reason !== "token-failed";
      const next = (accepted ? decided : (target ?? decided)) ?? "/";
      // A sign-up just finished: say so once, then go on from there.
      if (result?.signupCompleted) {
        router.replace({ pathname: NATIVE_ALL_SET_PATH, params: { next } });
        return;
      }
      router.replace(next);
    },
    [router, queryClient],
  );
}
