import "server-only";

import { after } from "next/server";
import { createSlackAdapter } from "@chat-adapter/slack";
import { createMemoryState } from "@chat-adapter/state-memory";
import { Chat } from "chat";

import type {
  ModPublicRouteContext,
  ModPublicRouteTable,
} from "@acme/mod-kit/server";
import { handleChannelMessage } from "@acme/mod-chat/server";
import { getAdapterSettings } from "@acme/mod-kit/payload";

import type { SlackAdapterSettings } from "../payload/settings";
import { settings } from "../payload/settings";

/**
 * Slack channel adapter, built on the Chat SDK (chat-sdk.dev). `createSlackAdapter()`
 * auto-detects SLACK_BOT_TOKEN + SLACK_SIGNING_SECRET from env and owns the
 * Events-API webhook (signature verification, url_verification, dedupe). Our
 * onNewMention/onDirectMessage handlers run the shared bot brain
 * (handleChannelMessage) and reply via thread.post — which also persists the
 * turn into the unified mod_chat_threads/messages tables. Memory state keeps
 * the kit free of un-RLS'd SDK tables (golden rule #1; `state-pg` would
 * create its own un-RLS'd ones). Dedupe lives in chat's RLS-protected
 * `mod_chat_processed_inbound` and conversation memory in its own tables, so
 * cold-start subscription loss only means a Slack follow-up in a thread
 * needs a re-mention.
 */

/**
 * Settings the handlers read on every message. The bot is built once per
 * server instance, so anything staff can change in /admin is refreshed by
 * each webhook call instead of being captured at build time.
 */
const live: { dailyQuota: number } = { dailyQuota: 0 };

function createBot() {
  const instance = new Chat({
    userName: "assistant",
    adapters: { slack: createSlackAdapter() },
    state: createMemoryState(),
  });

  const respond = async (
    thread: {
      id: string;
      isDM?: boolean;
      post: (text: string) => Promise<unknown>;
    },
    message: {
      id?: string;
      text: string;
      author: { isMe: boolean; userId: string; fullName: string };
    },
  ) => {
    if (message.author.isMe || !message.text.trim()) return;
    // `message.id` is Slack's message timestamp: unchanged on a retry, so
    // chat's inbound dedupe stops a redelivered event from answering twice.
    const result = await handleChannelMessage(
      {
        channel: "slack",
        threadKey: thread.id,
        contactKey: message.author.userId,
        text: message.text,
        displayName: message.author.fullName,
        // Only a 1:1 DM is private (AI Chat offers tools only there).
        isGroup: thread.isDM !== true,
        quotaKey: "slack",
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
    if (!process.env.SLACK_BOT_TOKEN || !process.env.SLACK_SIGNING_SECRET) {
      return Response.json(
        { error: "Slack adapter not configured" },
        { status: 503 },
      );
    }
    const adapterSettings = await getAdapterSettings<SlackAdapterSettings>(
      await ctx.getPayload(),
      settings,
    );
    if (!adapterSettings.enabled) return Response.json({ ok: true });

    live.dailyQuota = adapterSettings.dailyOutboundQuota;
    // The SDK verifies the signature, answers url_verification, dedupes, and
    // dispatches to our handlers; waitUntil keeps the webhook ack fast.
    return getBot().webhooks.slack(req, {
      waitUntil: (task) => after(() => task),
    });
  },
};
