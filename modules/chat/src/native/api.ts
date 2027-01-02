import { useMemo } from "react";
import { File } from "expo-file-system";
import { fetch as expoFetch } from "expo/fetch";

import { useSupabase } from "@acme/api";

import {
  ChatRequestError,
  OFFLINE_MESSAGE,
  requestError,
} from "../chat-errors";

// `EXPO_PUBLIC_*` is inlined by Metro at build time — literal reads only.
declare const process: { env: Record<string, string | undefined> };

/** The website this app talks to. */
export const API_BASE = process.env.EXPO_PUBLIC_API_URL ?? "";
export const CHAT_API = `${API_BASE}/api/mod/chat`;

type Init = NonNullable<Parameters<typeof expoFetch>[1]>;

/** expo/fetch can be read while it arrives; a refusal throws its own words. */
export async function chatFetch(url: string, init?: Init) {
  const res = await expoFetch(url, init);
  if (!res.ok) {
    throw requestError(res.status, await res.json().catch(() => null));
  }
  return res;
}

/** The chat's routes, called as the signed-in member. */
export function useChatApi() {
  const supabase = useSupabase();
  return useMemo(() => {
    const headers = async () => {
      const { data } = await supabase.auth.getSession();
      if (!data.session) {
        throw new ChatRequestError("Please sign in again to use the chat.");
      }
      return { Authorization: `Bearer ${data.session.access_token}` };
    };
    return {
      headers,
      async get<T>(path: string): Promise<T> {
        const res = await chatFetch(CHAT_API + path, {
          headers: await headers(),
        });
        return (await res.json()) as T;
      },
      /** A change; what it answers isn't read. */
      async send(
        method: "POST" | "PATCH" | "DELETE",
        path: string,
        body?: unknown,
      ): Promise<void> {
        await chatFetch(CHAT_API + path, {
          method,
          headers: {
            ...(await headers()),
            "Content-Type": "application/json",
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        });
      },
      async upload<T>(
        path: string,
        field: string,
        file: { uri: string; name: string; type: string },
      ): Promise<T> {
        const form = new FormData();
        // expo/fetch reads a file through `bytes()`; it has no `{ uri }` parts.
        form.append(field, {
          name: file.name,
          type: file.type,
          bytes: () => new File(file.uri).bytes(),
        } as unknown as Blob);
        const res = await chatFetch(CHAT_API + path, {
          method: "POST",
          headers: await headers(),
          body: form,
        });
        return (await res.json()) as T;
      },
    };
  }, [supabase]);
}

/** What went wrong, in words a person can use. */
export const problem = (error: unknown) =>
  error instanceof ChatRequestError ? error.message : OFFLINE_MESSAGE;
