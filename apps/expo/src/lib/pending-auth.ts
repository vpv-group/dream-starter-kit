import AsyncStorage from "@react-native-async-storage/async-storage";

/**
 * What a sign-in in progress must remember while the person is in their mail
 * app: iOS and Android may close this app meanwhile, so it's stored, not held
 * in memory. Entries expire after an hour, as the emailed code does.
 */
const MAX_AGE_MS = 60 * 60_000;

/** The sign-in email the code screen is waiting on. */
export interface PendingEmail {
  email: string;
  /** "signup" = confirming a password sign-up; "otp" = a sign-in email. */
  mode: "signup" | "otp";
  /** Whether a re-sent "otp" email may create the account (sign-up only). */
  createUser: boolean;
  sentAt: number;
}

const EMAIL_KEY = "auth.pendingEmail";
const RETURN_KEY = "auth.returnTo";

async function read<T>(key: string): Promise<T | null> {
  try {
    const raw = await AsyncStorage.getItem(key);
    if (!raw) return null;
    const entry = JSON.parse(raw) as { value: T; at: number };
    return Date.now() - entry.at < MAX_AGE_MS ? entry.value : null;
  } catch {
    return null;
  }
}

async function write(key: string, value: unknown): Promise<void> {
  try {
    await AsyncStorage.setItem(key, JSON.stringify({ value, at: Date.now() }));
  } catch {
    /* best-effort: sign-in still works without it */
  }
}

async function clear(key: string): Promise<void> {
  try {
    await AsyncStorage.removeItem(key);
  } catch {
    /* it expires on its own */
  }
}

export const getPendingEmail = () => read<PendingEmail>(EMAIL_KEY);
export const setPendingEmail = (p: PendingEmail) => write(EMAIL_KEY, p);
export const clearPendingEmail = () => clear(EMAIL_KEY);

/** The screen a signed-out person tried to open. */
export const setReturnTo = (path: string) => write(RETURN_KEY, path);

/** Read it once: the next sign-in must not land there again. */
export async function takeReturnTo(): Promise<string | null> {
  const path = await read<string>(RETURN_KEY);
  await clear(RETURN_KEY);
  return path;
}
