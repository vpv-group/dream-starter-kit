import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import config from "@payload-config";
import { createClient } from "@supabase/supabase-js";
import { generateText, isStepCount } from "ai";
import { getPayload } from "payload";

import type { Database, Json } from "@acme/api";
import type { ChatChannel } from "@acme/config";
import { AI_MAX_OUTPUT_TOKENS } from "@acme/config";

import type { ChatSettings } from "../payload/settings";
import type { ProvidedTools } from "./provided-tools";
import type { ThreadSkillState } from "./routing";
import { getLanguageModel } from "../vendor/lib/ai/providers";
import { clip } from "./assistant-tools";
import {
  asCode,
  claimVerifyHint,
  createPendingToolCall,
  recordWrongCode,
  REDACTED_CODE,
  redeemLinkCode,
  redeemPendingToolCall,
  summarizeCall,
  TOO_MANY_WRONG_CODES_REPLY,
  verifyHint,
  WRONG_CODE_REPLY,
} from "./channel-codes";
import { complianceKeyword } from "./compliance";
import { retrieveKnowledge } from "./knowledge";
import { channelPaywallReply } from "./paywall";
import { composeSystemPrompt } from "./prompt";
import {
  findHeldTool,
  hasToolProviders,
  providedTools,
} from "./provided-tools";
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
  /**
   * Whether other people can read this thread. Provided tools are offered
   * only when an adapter says `false` (a 1:1 conversation); left out, the
   * thread counts as a group.
   */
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
    | "paywall"
    | "linked"
    | "confirmed"
    | "wrong-code";
}

/** Most model steps (tool calls and their results) in one channel reply. */
export const CHANNEL_MAX_STEPS = 4;

/** Longest tool result sent back over a channel after a confirmation. */
const CHANNEL_RESULT_LIMIT = 1500;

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

  // The account this contact belongs to: only a verified link (the person
  // sent a code from this channel) counts. An unverified link changes
  // nothing: its chats stay with the contact, and it is answered as a
  // signed-out visitor.
  const linkedUserId = contact?.verified_at ? (contact.user_id ?? null) : null;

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
        user_id: linkedUserId,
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
  } else if (linkedUserId && thread.user_id !== linkedUserId) {
    // Contact got verified since the thread was created — adopt the owner so
    // it surfaces in that user's web/mobile history.
    await sb
      .from("mod_chat_threads")
      .update({ user_id: linkedUserId })
      .eq("id", thread.id);
  }
  const threadId = thread.id;

  // 5. A message that is only a 6-digit code: a link code (proves this
  // contact is the person's), or the confirmation of a held tool call.
  // It never reaches the model, whether it matches or not: an expired or
  // mistyped code, or one sent in the wrong place, gets a fixed reply.
  const code = asCode(text);
  if (code) {
    return handleCode(sb, {
      channel,
      contactKey,
      code,
      threadId,
      ownerId: linkedUserId,
      verified: Boolean(contact?.verified_at),
      isGroup: params.isGroup !== false,
    });
  }

  const payload = await getPayload({ config });
  const chatSettings = await loadChatSettings(payload);
  const origin = (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/+$/, "");

  // The in-app paywall applies here too: a linked contact is judged as their
  // account, an unlinked one as a signed-out visitor. A turned-away message is
  // not stored, so it doesn't use up a free message.
  const gate = await channelPaywallReply(
    sb,
    chatSettings.paywall,
    { channel, contactKey, userId: linkedUserId },
    origin,
  );
  if (gate.replyText) return { replyText: gate.replyText, reason: "paywall" };

  // 6. History from the unified messages table.
  const { data: historyRows } = await sb
    .from("mod_chat_messages")
    .select("role, content")
    .eq("thread_id", threadId)
    .order("created_at", { ascending: true });
  const history = (historyRows ?? [])
    .filter((m) => m.role === "user" || m.role === "assistant")
    .slice(-chatSettings.maxHistoryMessages)
    .map((m) => ({ role: m.role as "user" | "assistant", content: m.content }));

  // Persist the inbound user turn (a bare 6-digit code never gets here).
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
      isLoggedIn: Boolean(linkedUserId),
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

  // 7. Tools other modules give chat: only for a verified contact (linked
  // with a code they sent from this channel) in a 1:1 thread. Writes are
  // held for a reply code; destructive tools stay in the web chat.
  const ownerId = linkedUserId;
  const confirmLines: { sent: string; stored: string }[] = [];
  const provided: ProvidedTools =
    ownerId && contact?.verified_at && params.isGroup === false
      ? await providedTools(
          {
            userId: ownerId,
            isAnonymous: false,
            channel,
            getPayload: () => Promise.resolve(payload),
          },
          [],
          undefined,
          {
            webChatUrl: origin ? `${origin}/a/chat` : undefined,
            holdWrite: async (call) => {
              const summary = summarizeCall(call.tool, call.input);
              const held = await createPendingToolCall(sb, {
                threadId,
                channel,
                contactKey,
                userId: ownerId,
                provider: call.provider,
                toolName: call.tool,
                input: call.input,
                summary,
              });
              confirmLines.push({
                sent: `Reply ${held.code} to confirm: ${summary}`,
                stored: `Reply ${REDACTED_CODE} to confirm: ${summary}`,
              });
              return {
                result:
                  "Not done yet: the person has been sent a 6-digit code and the change happens only when they reply with it (within 10 minutes). Tell them it's waiting for their code; don't write a code yourself.",
              };
            },
          },
        )
      : { tools: {}, instructions: "" };
  const hasTools = Object.keys(provided.tools).length > 0;

  // 8. Generate (channels are buffered, not streamed).
  const result = await generateText({
    model: getLanguageModel(chatSettings.defaultModel),
    instructions: provided.instructions
      ? `${composed.instructions}\n\n${provided.instructions}`
      : composed.instructions,
    providerOptions: gatewayPrivacyOptions(chatSettings),
    messages: [...history, { role: "user" as const, content: text }],
    maxOutputTokens: AI_MAX_OUTPUT_TOKENS,
    ...(hasTools
      ? { tools: provided.tools, stopWhen: isStepCount(CHANNEL_MAX_STEPS) }
      : {}),
  });
  // An unverified contact in a 1:1 thread gets no tools; when the site has
  // modules that give chat tools, tell them how to link this chat (at most
  // once per thread per day, never in a group thread).
  const hint =
    !contact?.verified_at &&
    params.isGroup === false &&
    (await hasToolProviders()) &&
    (await claimVerifyHint(sb, threadId))
      ? verifyHint(origin || undefined)
      : null;

  // The codes are added here, never by the model, and stored redacted.
  const replyText = [result.text, ...confirmLines.map((l) => l.sent), hint]
    .filter(Boolean)
    .join("\n\n");
  const storedText = [result.text, ...confirmLines.map((l) => l.stored), hint]
    .filter(Boolean)
    .join("\n\n");

  // 9. Persist the assistant turn + skill stickiness.
  await sb.from("mod_chat_messages").insert({
    thread_id: threadId,
    role: "assistant",
    content: storedText,
    parts: [{ type: "text", text: storedText }] as unknown as Json,
    token_usage: result.totalUsage as unknown as Json,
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

type ServiceDb = SupabaseClient<Database>;

/**
 * A message that is only a 6-digit code. A link code made for this contact
 * links and verifies it; from a verified contact in a 1:1 thread, a
 * confirmation code runs the tool call it holds (looked up again from its
 * provider, for the contact's owner). A code that matches nothing gets a
 * fixed reply and is counted: too many wrong ones cancel the codes the
 * contact still has waiting (`recordWrongCode`). The code itself is never
 * stored in the thread, and a wrong one leaves nothing in it at all.
 */
async function handleCode(
  sb: ServiceDb,
  args: {
    channel: ChatChannel;
    contactKey: string;
    code: string;
    threadId: string;
    ownerId: string | null;
    verified: boolean;
    isGroup: boolean;
  },
): Promise<HandleChannelMessageResult> {
  const linked = await redeemLinkCode(sb, args);
  if (linked) {
    await linkChannelContact(args.channel, args.contactKey, linked.userId, {
      verifiedBy: "code",
    });
    const replyText =
      "This chat is now linked to your account. Your conversations here show up in your chat history.";
    await saveCodeTurn(sb, args.threadId, replyText);
    return { replyText, reason: "linked" };
  }

  const ownerId = args.verified && !args.isGroup ? args.ownerId : null;
  const call = ownerId
    ? await redeemPendingToolCall(sb, {
        channel: args.channel,
        contactKey: args.contactKey,
        userId: ownerId,
        code: args.code,
      })
    : null;
  if (!ownerId || !call) {
    const { canceled } = await recordWrongCode(sb, args);
    return {
      replyText: canceled ? TOO_MANY_WRONG_CODES_REPLY : WRONG_CODE_REPLY,
      reason: "wrong-code",
    };
  }

  const replyText = await runConfirmedTool(call, {
    userId: ownerId,
    channel: args.channel,
  });
  await saveCodeTurn(sb, args.threadId, replyText);
  return { replyText, reason: "confirmed" };
}

/** Run a confirmed held call and say how it went, clipped for a channel. */
export async function runConfirmedTool(
  call: { provider: string; toolName: string; input: Record<string, unknown> },
  who: { userId: string; channel: ChatChannel },
  find: typeof findHeldTool = findHeldTool,
): Promise<string> {
  try {
    const t = await find(
      {
        userId: who.userId,
        isAnonymous: false,
        channel: who.channel,
        getPayload: () => getPayload({ config }),
      },
      call.provider,
      call.toolName,
    );
    if (!t)
      return "That action isn't available anymore, so nothing was changed.";
    const out = await t.execute(call.input);
    return "error" in out
      ? `That didn't work: ${clip(out.error, CHANNEL_RESULT_LIMIT)}`
      : `Done. ${clip(out.result, CHANNEL_RESULT_LIMIT)}`;
  } catch (err) {
    console.error(
      `[chat] confirmed tool ${call.provider}/${call.toolName} failed:`,
      err instanceof Error ? err.message : String(err),
    );
    return "That didn't work, so nothing was changed. Try again later.";
  }
}

async function saveCodeTurn(
  sb: ServiceDb,
  threadId: string,
  replyText: string,
): Promise<void> {
  await sb.from("mod_chat_messages").insert([
    {
      thread_id: threadId,
      role: "user",
      content: REDACTED_CODE,
      parts: [{ type: "text", text: REDACTED_CODE }],
    },
    {
      thread_id: threadId,
      role: "assistant",
      content: replyText,
      parts: [{ type: "text", text: replyText }],
    },
  ]);
  await sb
    .from("mod_chat_threads")
    .update({ updated_at: new Date().toISOString() })
    .eq("id", threadId);
}

/**
 * Link a channel contact to an app user.
 *
 * - With `verifiedBy` (the person sent a link code from this contact) the
 *   contact is linked and verified, and its existing threads move into that
 *   user's web/mobile history.
 * - Without it the link is recorded but unverified, and changes nothing a
 *   person can see: no threads move, no tools, the contact is still answered
 *   as signed out. A contact already verified for someone else is not moved
 *   (`linked: false`), and a contact that changes owner loses its
 *   verification. Nothing in the kit links this way any more (the old
 *   `POST /channels/link` route is retired); it stays for callers of the
 *   `linkChannelContact` service.
 */
export async function linkChannelContact(
  channel: string,
  contactKey: string,
  userId: string,
  opts: { verifiedBy?: string } = {},
): Promise<{ linked: boolean }> {
  const sb = getServiceClient();
  const { data: existing } = await sb
    .from("mod_chat_channel_contacts")
    .select("user_id, verified_at")
    .eq("channel", channel)
    .eq("contact_key", contactKey)
    .maybeSingle();
  const otherOwner = Boolean(existing?.user_id && existing.user_id !== userId);
  if (!opts.verifiedBy && existing?.verified_at && otherOwner) {
    return { linked: false };
  }
  const verification = opts.verifiedBy
    ? { verified_at: new Date().toISOString(), verified_by: opts.verifiedBy }
    : otherOwner
      ? { verified_at: null, verified_by: null }
      : {};
  await sb
    .from("mod_chat_channel_contacts")
    .upsert(
      { channel, contact_key: contactKey, user_id: userId, ...verification },
      { onConflict: "channel,contact_key" },
    );
  // Only a verified link brings the contact's past chats into the account.
  if (opts.verifiedBy) {
    await sb
      .from("mod_chat_threads")
      .update({ user_id: userId })
      .eq("channel", channel)
      .eq("contact_key", contactKey);
  }
  return { linked: true };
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
