import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import config from "@payload-config";
import { createClient } from "@supabase/supabase-js";
import { generateText } from "ai";
import { getPayload } from "payload";

import type { Database, Json } from "@acme/api";
import type { ChatChannel } from "@acme/config";
import { AI_MAX_OUTPUT_TOKENS } from "@acme/config";

import type { ChatSettings } from "../payload/settings";
import type { ThreadSkillState } from "./routing";
import { getLanguageModel } from "../vendor/lib/ai/providers";
import { complianceKeyword } from "./compliance";
import { retrieveKnowledge } from "./knowledge";
import { channelPaywallReply } from "./paywall";
import { composeSystemPrompt } from "./prompt";
import { gatewayPrivacyOptions, loadChatSettings } from "./settings";

/**
 * Channel framework — the shared brain behind every chat-adapter-* module
 * (Sendblue, Slack, …). Adapter modules hand their webhook to the Chat SDK,
 * whose handlers call `handleChannelMessage`; it dedupes, applies STOP/HELP
 * compliance + a daily quota, routes the message through the channel-aware
 * prompt composer + skill router, generates a reply, and persists the turn.
 *
 * Crucially, ALL channels persist into the SAME mod_chat_threads /
 * mod_chat_messages tables that back web + mobile chat — keyed by
 * (channel, channel_thread_key) and owned by `user_id` once the channel
 * contact is linked to an app account. So a signed-in user's web/mobile chat
 * history automatically includes their Slack / Sendblue / etc. conversations.
 * Webhooks have no user session, so this uses a service-role client (golden
 * rule #2 allows service-role in server code).
 */

let serviceClient: SupabaseClient<Database> | null = null;
export function getServiceClient(): SupabaseClient<Database> {
  serviceClient ??= createClient<Database>(
    process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
    process.env.SUPABASE_SERVICE_ROLE_KEY ??
      process.env.SUPABASE_SECRET_KEY ??
      "",
    { auth: { persistSession: false } },
  );
  return serviceClient;
}

export interface HandleChannelMessageParams {
  channel: ChatChannel;
  /** Stable per-conversation id from the adapter (the Chat SDK thread id). */
  threadKey: string;
  /** Stable per-sender id (phone number, Slack user id, …). */
  contactKey: string;
  text: string;
  /** Sender id used for the daily outbound quota (e.g. the from-number). */
  quotaKey?: string;
  displayName?: string;
  isGroup?: boolean;
  /** Per-day outbound cap; 0 disables the check. */
  dailyQuota?: number;
}

export interface HandleChannelMessageResult {
  replyText: string | null;
  reason?:
    | "duplicate"
    | "opted-out"
    | "quota-exceeded"
    | "stop"
    | "help"
    | "start"
    | "paywall";
}

export async function handleChannelMessage(
  params: HandleChannelMessageParams,
  messageHandle?: string,
): Promise<HandleChannelMessageResult> {
  const sb = getServiceClient();
  const { channel, threadKey, contactKey, text } = params;

  // 1. Dedupe by the platform message handle (at-least-once webhooks).
  if (messageHandle) {
    const dup = await sb
      .from("mod_chat_processed_inbound")
      .insert({ message_handle: messageHandle, channel });
    if (dup.error) return { replyText: null, reason: "duplicate" };
  }

  // 2. Contact upsert + STOP/HELP compliance.
  const { data: contact } = await sb
    .from("mod_chat_channel_contacts")
    .upsert(
      {
        channel,
        contact_key: contactKey,
        display_name: params.displayName ?? null,
      },
      { onConflict: "channel,contact_key" },
    )
    .select()
    .single();

  const keyword = complianceKeyword(channel, text);
  if (keyword === "stop") {
    await sb
      .from("mod_chat_channel_contacts")
      .update({ opted_out: true })
      .eq("channel", channel)
      .eq("contact_key", contactKey);
    return {
      replyText: "You're unsubscribed and won't get more messages.",
      reason: "stop",
    };
  }
  if (contact?.opted_out) {
    if (keyword === "start") {
      await sb
        .from("mod_chat_channel_contacts")
        .update({ opted_out: false })
        .eq("channel", channel)
        .eq("contact_key", contactKey);
      return {
        replyText: "You're subscribed again. Just tell me what you need.",
        reason: "start",
      };
    }
    // HELP is answered, but only START opts a contact back in.
    if (keyword !== "help") return { replyText: null, reason: "opted-out" };
  }
  if (keyword === "help") {
    return {
      replyText:
        "Reply STOP to unsubscribe. Otherwise, just tell me what you need.",
      reason: "help",
    };
  }

  // 3. Daily outbound quota (per sender): one atomic claim, so parallel
  // messages can't all pass a check that none has counted yet.
  if (params.dailyQuota && params.dailyQuota > 0 && params.quotaKey) {
    const { data: claimed } = await sb.rpc("mod_chat_claim_outbound", {
      _sender: params.quotaKey,
      _day: new Date().toISOString().slice(0, 10),
      _limit: params.dailyQuota,
    });
    if (claimed === false) return { replyText: null, reason: "quota-exceeded" };
  }

  // 4. Resolve the unified thread row (shared with web/mobile history).
  const { data: existing } = await sb
    .from("mod_chat_threads")
    .select("*")
    .eq("channel", channel)
    .eq("channel_thread_key", threadKey)
    .maybeSingle();

  let thread = existing;
  if (!thread) {
    const title = `${params.displayName ?? contactKey} · ${channel}`.slice(
      0,
      120,
    );
    const insert = await sb
      .from("mod_chat_threads")
      .insert({
        user_id: contact?.user_id ?? null,
        channel,
        channel_thread_key: threadKey,
        contact_key: contactKey,
        title,
      })
      .select()
      .single();
    if (insert.error) {
      return { replyText: null };
    }
    thread = insert.data;
  } else if (contact?.user_id && thread.user_id !== contact.user_id) {
    // Contact got linked since the thread was created — adopt the owner so it
    // surfaces in that user's web/mobile history.
    await sb
      .from("mod_chat_threads")
      .update({ user_id: contact.user_id })
      .eq("id", thread.id);
  }
  const threadId = thread.id;

  const payload = await getPayload({ config });
  const chatSettings = await loadChatSettings(payload);
  const origin = (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/+$/, "");

  // The in-app paywall applies here too: a linked contact is judged as their
  // account, an unlinked one as a signed-out visitor. A turned-away message is
  // not stored, so it doesn't use up a free message.
  const gate = await channelPaywallReply(
    sb,
    chatSettings.paywall,
    { channel, contactKey, userId: contact?.user_id ?? null },
    origin,
  );
  if (gate.replyText) return { replyText: gate.replyText, reason: "paywall" };

  // 5. History from the unified messages table.
  const { data: historyRows } = await sb
    .from("mod_chat_messages")
    .select("role, content")
    .eq("thread_id", threadId)
    .order("created_at", { ascending: true });
  const history = (historyRows ?? [])
    .filter((m) => m.role === "user" || m.role === "assistant")
    .slice(-chatSettings.maxHistoryMessages)
    .map((m) => ({ role: m.role as "user" | "assistant", content: m.content }));

  // Persist the inbound user turn.
  await sb.from("mod_chat_messages").insert({
    thread_id: threadId,
    role: "user",
    content: text,
    parts: [{ type: "text", text }] as unknown as Json,
  });

  const priorSkill: ThreadSkillState = {
    activeSkillSlug: thread.active_skill_slug,
    activeSkillTurnsRemaining: thread.active_skill_turns_remaining,
  };

  // Site content for the answer. A channel has no member session, so only
  // free content is answered in full (members-only too once the contact is
  // linked to an account); links are absolute for SMS/Slack.
  const knowledge = await retrieveKnowledge({
    db: sb,
    settings: chatSettings,
    query: text,
    viewer: gate.viewer ?? {
      isPremium: false,
      isLoggedIn: Boolean(contact?.user_id),
    },
    origin,
  });

  const composed = await composeSystemPrompt({
    payload,
    supabase: sb,
    settings: chatSettings,
    channel,
    userText: text,
    thread: priorSkill,
    retrievalBlock: knowledge.block,
  });

  // 6. Generate (channels are buffered, not streamed).
  const result = await generateText({
    model: getLanguageModel(chatSettings.defaultModel),
    instructions: composed.instructions,
    providerOptions: gatewayPrivacyOptions(chatSettings),
    messages: [...history, { role: "user" as const, content: text }],
    maxOutputTokens: AI_MAX_OUTPUT_TOKENS,
  });
  const replyText = result.text;

  // 7. Persist the assistant turn + skill stickiness.
  await sb.from("mod_chat_messages").insert({
    thread_id: threadId,
    role: "assistant",
    content: replyText,
    parts: [{ type: "text", text: replyText }] as unknown as Json,
    token_usage: result.usage as unknown as Json,
  });

  const nextSkill = computeStickiness(
    chatSettings,
    priorSkill,
    composed.skillSlug,
  );
  await sb
    .from("mod_chat_threads")
    .update({
      active_skill_slug: nextSkill.slug,
      active_skill_turns_remaining: nextSkill.turns,
      updated_at: new Date().toISOString(),
    })
    .eq("id", threadId);

  return { replyText };
}

/**
 * Link a channel contact to an app user so their channel threads merge into
 * that user's web/mobile history. Called by the authed POST /channels/link
 * route; sets the contact owner and backfills existing threads.
 */
export async function linkChannelContact(
  channel: string,
  contactKey: string,
  userId: string,
): Promise<void> {
  const sb = getServiceClient();
  await sb
    .from("mod_chat_channel_contacts")
    .upsert(
      { channel, contact_key: contactKey, user_id: userId },
      { onConflict: "channel,contact_key" },
    );
  await sb
    .from("mod_chat_threads")
    .update({ user_id: userId })
    .eq("channel", channel)
    .eq("contact_key", contactKey);
}

function computeStickiness(
  s: ChatSettings,
  prev: ThreadSkillState | null,
  selected: string | null,
): { slug: string | null; turns: number } {
  if (!s.skillsFeatureEnabled) return { slug: null, turns: 0 };
  if (selected && selected !== prev?.activeSkillSlug) {
    return { slug: selected, turns: s.stickinessTurns };
  }
  if (selected) {
    return {
      slug: selected,
      turns: Math.max(0, (prev?.activeSkillTurnsRemaining ?? 0) - 1),
    };
  }
  if ((prev?.activeSkillTurnsRemaining ?? 0) > 0) {
    return {
      slug: prev?.activeSkillSlug ?? null,
      turns: (prev?.activeSkillTurnsRemaining ?? 0) - 1,
    };
  }
  return { slug: null, turns: 0 };
}

/**
 * One buffered, token-capped completion with the site's default chat model
 * and privacy options: for server work another module does on staff-enabled
 * settings (e.g. the Slack connector extracting huddle action items). Not a
 * route: callers decide who triggers it and must rate-limit themselves.
 */
export async function generateChatText(params: {
  system: string;
  prompt: string;
  maxOutputTokens?: number;
}): Promise<{ text: string }> {
  const payload = await getPayload({ config });
  const settings = await loadChatSettings(payload);
  const result = await generateText({
    model: getLanguageModel(settings.defaultModel),
    instructions: params.system,
    providerOptions: gatewayPrivacyOptions(settings),
    messages: [{ role: "user" as const, content: params.prompt }],
    maxOutputTokens: Math.min(
      params.maxOutputTokens ?? AI_MAX_OUTPUT_TOKENS,
      AI_MAX_OUTPUT_TOKENS,
    ),
  });
  return { text: result.text };
}
