import type { Provider } from "@supabase/supabase-js";
import type * as AppleModule from "expo-apple-authentication";
import type * as CryptoModule from "expo-crypto";
import { Platform } from "react-native";
import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";

import {
  OAUTH_FAILURE_TEXT,
  readOAuthCallback,
  signInWithAppleToken,
  signInWithOAuth,
  signInWithSSO,
} from "@acme/app";

import { clientEnv } from "./env";
import { supabase } from "./supabase";

const exchanges = new Map<string, Promise<void>>();

/**
 * Exchange an authorization code for a session. A code works once, and on
 * Android the redirect reaches both the browser session here and the
 * /auth-callback screen, so both share one exchange.
 */
export function exchangeCode(code: string): Promise<void> {
  const running = exchanges.get(code);
  if (running) return running;
  const exchange = supabase.auth
    .exchangeCodeForSession(code)
    .then(({ error }) => {
      if (error) throw error;
    });
  exchanges.set(code, exchange);
  return exchange;
}

/** Open a sign-in page in the phone's secure browser and finish back here. */
async function openSignInPage(url: string, redirectTo: string): Promise<void> {
  const result = await WebBrowser.openAuthSessionAsync(url, redirectTo);
  if (result.type !== "success") return; // closed by the person

  const back = readOAuthCallback(new URL(result.url).searchParams);
  if (back.kind === "code") return exchangeCode(back.code);
  const text = OAUTH_FAILURE_TEXT[back.kind];
  if (text) throw new Error(text);
}

/**
 * Sign in with a provider's page in the phone's secure browser, which shares
 * the person's Google or Facebook login and hides it from the app. The new
 * session is picked up by useSession (AuthGate goes on into the app).
 */
async function browserSignIn(provider: Provider): Promise<void> {
  const redirectTo = Linking.createURL("/auth-callback");
  const { data, error } = await signInWithOAuth(supabase, provider, {
    redirectTo,
    skipBrowserRedirect: true,
  });
  if (error) throw error;
  if (!data.url) throw new Error("No OAuth URL returned");
  await openSignInPage(data.url, redirectTo);
}

/** Set while Apple's name is being saved; useEnterApp waits for it. */
let finishing: Promise<unknown> = Promise.resolve();
export const signInFinished = (): Promise<unknown> => finishing;

/**
 * iPhone's own Sign in with Apple sheet. False when this build doesn't have
 * it: another platform, or EXPO_PUBLIC_APPLE_SIGN_IN is off.
 */
async function appleSheet(): Promise<boolean> {
  if (Platform.OS !== "ios" || clientEnv.APPLE_SIGN_IN !== "true") return false;
  // Loaded here because a build made before these packages doesn't have them.
  const Apple =
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require("expo-apple-authentication") as typeof AppleModule;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const Crypto = require("expo-crypto") as typeof CryptoModule;
  if (!(await Apple.isAvailableAsync())) return false;

  // Ties Apple's answer to this request, so a stolen token can't be replayed.
  const nonce = Crypto.randomUUID();
  const hashed = await Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    nonce,
  );
  let credential: AppleModule.AppleAuthenticationCredential;
  try {
    credential = await Apple.signInAsync({
      requestedScopes: [
        Apple.AppleAuthenticationScope.FULL_NAME,
        Apple.AppleAuthenticationScope.EMAIL,
      ],
      nonce: hashed,
    });
  } catch (e) {
    if ((e as { code?: string }).code === "ERR_REQUEST_CANCELED") return true;
    throw new Error("Sign in with Apple didn’t work. Please try again.", {
      cause: e,
    });
  }
  if (!credential.identityToken) throw new Error("Apple sent no token");

  const signIn = signInWithAppleToken(supabase, {
    identityToken: credential.identityToken,
    nonce,
    firstName: credential.fullName?.givenName,
    lastName: credential.fullName?.familyName,
  });
  finishing = signIn.catch(() => undefined);
  await signIn;
  return true;
}

/**
 * Continue with Apple, Google or Facebook. Resolves without a session when
 * the person closes the sheet or the page.
 */
export async function nativeOAuth(
  provider: "apple" | "google" | "facebook",
): Promise<void> {
  if (provider === "apple" && (await appleSheet())) return;
  await browserSignIn(provider);
}

/**
 * Native SAML SSO: resolve the identity provider (by `providerId` or email
 * `domain`), then the same browser flow. Requires SAML enabled in Supabase
 * (see docs/AUTH.md); gated in the UI by the auth-settings global.
 */
export async function nativeSSO(
  params: {
    domain?: string;
    providerId?: string;
  },
  /** Required once Supabase CAPTCHA is on (`POST /sso` is gated). */
  opts?: { captchaToken?: string },
): Promise<void> {
  const redirectTo = Linking.createURL("/auth-callback");

  const { data, error } = await signInWithSSO(supabase, params, {
    redirectTo,
    skipBrowserRedirect: true,
    captchaToken: opts?.captchaToken,
  });
  if (error) throw error;
  if (!data.url) throw new Error("SSO is not available for that email");
  await openSignInPage(data.url, redirectTo);
}
