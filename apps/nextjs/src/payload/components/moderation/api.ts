/** Client side of /api/cms/moderation (lib/admin/moderation.ts). */
export type ModerationRequest =
  | {
      collection: "reports";
      id: string | number;
      action: "resolve" | "dismiss" | "remove-content" | "suspend-user";
    }
  | {
      collection: "comments";
      ids: (string | number)[];
      action: "approve" | "hide";
    };

/** Run one moderation action; resolves to the message to show in a toast. */
export async function moderate(body: ModerationRequest): Promise<string> {
  const res = await fetch("/api/cms/moderation", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as {
    error?: string;
    message?: string;
  };
  if (!res.ok) throw new Error(data.error ?? "Something went wrong.");
  return data.message ?? "Done.";
}

export const errorMessage = (e: unknown) =>
  e instanceof Error ? e.message : "Something went wrong.";
