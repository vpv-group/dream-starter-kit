import type { UIMessage } from "ai";

/** The chat module's routes the assistant panel uses (all authed). */
export const API = "/api/mod/chat";

export interface ThreadSummary {
  id: string;
  title: string;
  createdAt: string;
}

async function ok<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as {
      message?: string;
      error?: string;
      cause?: string;
    } | null;
    throw new Error(
      body?.message ?? body?.cause ?? body?.error ?? `HTTP ${res.status}`,
    );
  }
  return (await res.json()) as T;
}

export async function listThreads(): Promise<ThreadSummary[]> {
  const data = await ok<{ chats: ThreadSummary[] }>(
    await fetch(`${API}/history?limit=50`, { cache: "no-store" }),
  );
  return data.chats;
}

export async function loadMessages(id: string): Promise<UIMessage[]> {
  const data = await ok<{ messages: UIMessage[] }>(
    await fetch(`${API}/messages?chatId=${encodeURIComponent(id)}`, {
      cache: "no-store",
    }),
  );
  return data.messages;
}

export async function renameThread(id: string, title: string): Promise<void> {
  await ok(
    await fetch(`${API}/thread`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, title }),
    }),
  );
}

export async function deleteThread(id: string): Promise<void> {
  await ok(
    await fetch(`${API}/thread?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),
  );
}

export async function vote(
  chatId: string,
  messageId: string,
  type: "up" | "down",
): Promise<void> {
  await ok(
    await fetch(`${API}/vote`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chatId, messageId, type }),
    }),
  );
}

export async function chatConfig(): Promise<{ transcriptionEnabled: boolean }> {
  return ok(await fetch(`${API}/config`, { cache: "no-store" }));
}

export async function uploadImage(
  file: File,
): Promise<{ url: string; contentType: string; name: string }> {
  const form = new FormData();
  form.append("file", file);
  const data = await ok<{ url: string; contentType: string }>(
    await fetch(`${API}/files/upload`, { method: "POST", body: form }),
  );
  return { url: data.url, contentType: data.contentType, name: file.name };
}

export async function transcribe(audio: Blob): Promise<string> {
  const form = new FormData();
  form.append("audio", audio, "voice.webm");
  const data = await ok<{ text: string }>(
    await fetch(`${API}/transcribe`, { method: "POST", body: form }),
  );
  return data.text;
}
