import "server-only";

import { after } from "next/server";
import { createMemoryState } from "@chat-adapter/state-memory";
import { Chat } from "chat";
import { createSendblueAdapter } from "chat-adapter-sendblue";

import type {
  ModPublicRouteContext,
  ModPublicRouteTable,
} from "@acme/mod-kit/server";
import {
  handleChannelMessage,
  loadChatSettings,
  transcribeAudio,
} from "@acme/mod-chat/server";
import { getAdapterSettings } from "@acme/mod-kit/payload";

import type { SendblueAdapterSettings } from "../payload/settings";
import { settings } from "../payload/settings";
import { isGroupThread } from "./thread";

/**
 * Sendblue (iMessage/SMS) channel adapter, built on the Chat SDK
 * (chat-sdk.dev/adapters/community/sendblue). `createSendblueAdapter()` reads
 * SENDBLUE_API_KEY / SENDBLUE_API_SECRET / SENDBLUE_FROM_NUMBER / webhook
 * secret from env and owns the inbound webhook (verification, dedupe, voice-
 * memo handling). Our handler runs the shared bot brain (handleChannelMessage
 * — STOP/HELP compliance, daily quota, skills, unified-thread persistence) and
 * replies via thread.post (the adapter strips markdown for iMessage). Memory
 * state avoids un-RLS'd SDK tables (golden rule #1); conversation memory lives
 * in our own mod_chat_* tables.
 */

/**
 * Settings the handlers read on every message. The bot is built once per
 * server instance, so anything staff can change in /admin lives here and is
 * refreshed by each webhook call instead of being captured at build time.
 */
const live: {
  dailyQuota: number;
  getPayload: ModPublicRouteContext["getPayload"] | null;
} = { dailyQuota: 0, getPayload: null };

function createBot() {
  const adapter = createSendblueAdapter();
  const instance = new Chat({
    userName: "assistant",
    adapters: { sendblue: adapter },
    state: createMemoryState(),
  });

  const respond = async (
    thread: { id: string; post: (text: string) => Promise<unknown> },
    message: {
      id?: string;
      text: string;
      author: { isMe: boolean; userId: string; fullName: string };
      attachments?: {
        type: string;
        fetchData?: () => Promise<ArrayBuffer | Buffer>;
      }[];
    },
  ) => {
    if (message.author.isMe) return;

    let text = message.text.trim();
    // Voice memo → transcription (when OPENAI_API_KEY is set).
    if (!text && process.env.OPENAI_API_KEY && live.getPayload) {
      const audio = message.attachments?.find((a) => a.type === "audio");
      if (audio?.fetchData) {
        try {
          const chat = await loadChatSettings(await live.getPayload());
          const buf = await audio.fetchData();
          text = (
            await transcribeAudio(new Uint8Array(buf), chat.transcriptionModel)
          ).trim();
        } catch {
          /* fall through — no text */
        }
      }
    }
    if (!text) return;

    // `message.id` is Sendblue's message_handle: chat dedupes retries on it.
    const result = await handleChannelMessage(
      {
        channel: "sms-sendblue",
        threadKey: thread.id,
        contactKey: message.author.userId,
        text,
        displayName: message.author.fullName,
        // A group iMessage is not private (AI Chat offers tools only 1:1).
        isGroup: isGroupThread(adapter, thread.id),
        quotaKey: process.env.SENDBLUE_FROM_NUMBER,
        dailyQuota: live.dailyQuota,
      },
      message.id ?? undefined,
    );
    if (result.replyText) await thread.post(result.replyText);
  };

  instance.onNewMention(respond);
  instance.onDirectMessage(respond);
  return instance;
}

let bot: ReturnType<typeof createBot> | null = null;
function getBot() {
  bot ??= createBot();
  return bot;
}

export const publicRoutes: ModPublicRouteTable = {
  "POST /webhook": async (req, ctx: ModPublicRouteContext) => {
    if (!process.env.SENDBLUE_API_KEY || !process.env.SENDBLUE_FROM_NUMBER) {
      return Response.json(
        { error: "Sendblue adapter not configured" },
        { status: 503 },
      );
    }
    const adapterSettings = await getAdapterSettings<SendblueAdapterSettings>(
      await ctx.getPayload(),
      settings,
    );
    if (!adapterSettings.enabled) return Response.json({ ok: true });

    live.dailyQuota = adapterSettings.dailyOutboundQuota;
    live.getPayload = ctx.getPayload;
    return getBot().webhooks.sendblue(req, {
      waitUntil: (task) => after(() => task),
    });
  },
};
