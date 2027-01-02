import "server-only";

import {
  convertToModelMessages,
  createUIMessageStream,
  createUIMessageStreamResponse,
  generateText,
  isStepCount,
  streamText,
  toUIMessageStream,
} from "ai";
import { z } from "zod/v4";

import type { Json } from "@acme/api";
import type { ChatChannel } from "@acme/config";
import type {
  ModPublicRouteTable,
  ModRouteContext,
  ModRouteTable,
} from "@acme/mod-kit/server";
import { AI_MAX_OUTPUT_TOKENS, CHAT_CHANNELS } from "@acme/config";
import { isCronRequest } from "@acme/mod-kit/cron";

import type { ChatMessage, WaitingStatusData } from "../vendor/lib/types";
import type { Viewer } from "./knowledge/text";
import type { ThreadSkillState } from "./routing";
import type { ResolvedChatSettings } from "./settings";
import { getGatewayCatalog } from "../payload/gateway-catalog";
import { generateTitleFromUserMessage } from "../vendor/lib/ai/generate-title";
import { getModelAvailability } from "../vendor/lib/ai/models";
import { getLanguageModel, resolveModelId } from "../vendor/lib/ai/providers";
import { createDocument } from "../vendor/lib/ai/tools/create-document";
import { editDocument } from "../vendor/lib/ai/tools/edit-document";
import { getWeather } from "../vendor/lib/ai/tools/get-weather";
import { requestSuggestions } from "../vendor/lib/ai/tools/request-suggestions";
import { updateDocument } from "../vendor/lib/ai/tools/update-document";
import {
  deleteChatById,
  deleteDocumentsByIdAfterTimestamp,
  deleteMessagesByChatIdAfterTimestamp,
  getChatById,
  getChatsByUserId,
  getDocumentsById,
  getMessageById,
  getMessagesByChatId,
  getSuggestionsByDocumentId,
  getVotesByChatId,
  saveChat,
  saveDocument,
  saveMessages,
  updateChatLastContextById,
  updateChatTitleById,
  updateDocumentContent,
  voteMessage,
} from "../vendor/lib/db/queries";
import { ChatbotError } from "../vendor/lib/errors";
import {
  convertToUIMessages,
  generateUUID,
  getTextFromMessage,
} from "../vendor/lib/utils";
import { resolveWelcome } from "../welcome";
import { assistantRoute } from "./assistant";
import { CHANNEL_MAX_STEPS, getServiceClient } from "./channel";
import * as channelServices from "./channel";
import { json, requireGateway, staffOnly, streamErrorMessage } from "./http";
import {
  indexKnowledge,
  knowledgeStatus,
  retrieveKnowledge,
} from "./knowledge";
import {
  paywallStatus,
  recordConversionIfNew,
  recordPaywallEvent,
  viewerEntitlement,
} from "./paywall";
import { composeSystemPrompt, persistSkillState } from "./prompt";
import { providedTools } from "./provided-tools";
import { purgeChannelBookkeeping } from "./purge";
import { gatewayPrivacyOptions, loadChatSettings } from "./settings";
import { chatToolProviders } from "./test-tools";
import { transcribeAudio } from "./transcribe";
import { mergeApprovals, saveFinishedTurn, streamBodySchema } from "./turn";

// Channel framework — the typed service that chat-adapter-* modules call
// from their webhooks (the kit's cross-module "plain typed export" pattern).
export {
  generateChatText,
  handleChannelMessage,
  linkChannelContact,
  type HandleChannelMessageParams,
  type HandleChannelMessageResult,
} from "./channel";
// Reused by channel adapters for voice-memo transcription.
export { transcribeAudio } from "./transcribe";
// Settings staff edit under AI Chat (e.g. the transcription model).
export { loadChatSettings } from "./settings";

/**
 * Services: the channel framework again, for modules that reach AI Chat at
 * runtime (`getModServices("chat")`) because chat is an optional target
 * they can't import statically, e.g. the Slack connector.
 */
export const services = {
  handleChannelMessage: channelServices.handleChannelMessage,
  linkChannelContact: channelServices.linkChannelContact,
  generateChatText: channelServices.generateChatText,
};

/** Chat's own tool names; provided tools never replace them. */
const CHAT_OWN_TOOLS = [
  "getWeather",
  "createDocument",
  "editDocument",
  "updateDocument",
  "requestSuggestions",
];

const parseChannel = (channel: string | undefined): ChatChannel =>
  channel && (CHAT_CHANNELS as readonly string[]).includes(channel)
    ? (channel as ChatChannel)
    : "web";

/** Added when the answer is read in a small space (`compact`). */
const COMPACT_PROMPT =
  "This answer is shown in a small space. Use one to three short sentences, without headings or tables, unless the person asks for more.";

async function getThreadSkillState(
  supabase: ModRouteContext["supabase"],
  threadId: string,
): Promise<ThreadSkillState | null> {
  const { data } = await supabase
    .from("mod_chat_threads")
    .select("active_skill_slug, active_skill_turns_remaining")
    .eq("id", threadId)
    .maybeSingle();
  if (!data) return null;
  return {
    activeSkillSlug: data.active_skill_slug,
    activeSkillTurnsRemaining: data.active_skill_turns_remaining,
  };
}

/**
 * The paywall check for a new message (Modules → AI Chat → Paywall). Returns
 * the 402 to send when the member may not chat right now, else null.
 * Paid members are never limited, and a paid member who hit the paywall
 * before counts once as a conversion.
 */
async function paywallGate(
  ctx: ModRouteContext,
  s: ResolvedChatSettings,
  viewer: Viewer,
): Promise<Response | null> {
  if (viewer.isPremium) {
    void recordConversionIfNew(ctx.supabase, ctx.user.id);
    return null;
  }
  const p = s.paywall;
  if (!p.hardEnabled && !p.meteredEnabled) return null;
  const status = await paywallStatus(ctx.supabase, p, viewer);
  if (!status.blocked) return null;
  void recordPaywallEvent(
    ctx.supabase,
    ctx.user.id,
    status.reason === "hard" ? "blocked_hard" : "blocked_metered",
  );
  return Response.json(
    {
      code: "payment_required:chat",
      message: status.message,
      cause: status.reason,
      paywall: status,
    },
    { status: 402 },
  );
}

export interface PaywallActivity {
  days: number;
  blockedHard: number;
  blockedMetered: number;
  gatedAnswers: number;
  ctaClicks: number;
  conversions: number;
  /** Members who hit the paywall in the window (distinct). */
  membersReached: number;
}

/**
 * Paywall activity across all members for the module page: counts only,
 * read with the service-role client (each member can only read their own
 * rows under RLS).
 */
export async function paywallActivity(days: number): Promise<PaywallActivity> {
  const since = new Date(Date.now() - days * 86_400_000).toISOString();
  const db = getServiceClient();
  const count = async (kind: string) => {
    const { count: n } = await db
      .from("mod_chat_paywall_events")
      .select("id", { count: "exact", head: true })
      .eq("kind", kind)
      .gte("created_at", since);
    return n ?? 0;
  };
  const [blockedHard, blockedMetered, gatedAnswers, ctaClicks, conversions] =
    await Promise.all([
      count("blocked_hard"),
      count("blocked_metered"),
      count("gated_answer"),
      count("cta_click"),
      count("converted"),
    ]);
  const { data: reached } = await db
    .from("mod_chat_paywall_events")
    .select("user_id")
    .in("kind", ["blocked_hard", "blocked_metered", "gated_answer"])
    .gte("created_at", since)
    .limit(10000);
  return {
    days,
    blockedHard,
    blockedMetered,
    gatedAnswers,
    ctaClicks,
    conversions,
    membersReached: new Set((reached ?? []).map((r) => r.user_id)).size,
  };
}

/** The catalog's model list as the picker wants it. */
function pickerModels(s: ResolvedChatSettings) {
  return s.models.map((m) => ({
    id: m.model,
    name: m.name,
    provider: m.model.split("/")[0] ?? "",
    description: m.description ?? "",
  }));
}

/** Upstream: after this long with no model output, check the model's health. */
const HEALTH_CHECK_DELAY_MS = 9000;

const isModelStreamActivity = (chunk: { type: string }) =>
  !["start", "start-step", "finish-step", "finish", "raw"].includes(chunk.type);

/** Legacy body shape the native screens still send ({threadId, text}). */
const legacyBodySchema = z.object({
  threadId: z.uuid(),
  text: z.string().min(1).max(4000),
  /** Reply as a plain-text stream of the answer as it is written. */
  stream: z.boolean().optional(),
});

/** The native screens' thread title until its first message names it. */
const NATIVE_DEFAULT_TITLE = "New chat";

/**
 * A turn from the native screens (`{threadId, text}`): persists the user
 * turn, answers with the admin-configured prompt and the read tools other
 * modules give chat (as the web chat and channels do), persists the reply.
 * With `stream: true` the answer is sent as plain text while it is written;
 * without it (older app builds) as one JSON body. The thread's first message
 * gives it a title.
 */
async function legacyStream(
  body: z.infer<typeof legacyBodySchema>,
  ctx: ModRouteContext,
  origin: string,
): Promise<Response> {
  const { threadId, text } = body;

  const payload = await ctx.getPayload();
  const chatSettings = await loadChatSettings(payload);
  const viewer = await viewerEntitlement(ctx.supabase);
  const blocked = await paywallGate(ctx, chatSettings, viewer);
  if (blocked) return blocked;

  const insertUser = await ctx.supabase
    .from("mod_chat_messages")
    .insert({ thread_id: threadId, role: "user", content: text });
  if (insertUser.error) return json(403, { error: "Thread not found" });

  const { data: history } = await ctx.supabase
    .from("mod_chat_messages")
    .select("role, content")
    .eq("thread_id", threadId)
    .order("created_at", { ascending: true });

  const turns = (history ?? []).filter(
    (m) => m.role === "user" || m.role === "assistant",
  );
  const messages = turns.slice(-chatSettings.maxHistoryMessages).map((m) => ({
    role: m.role as "user" | "assistant",
    content: m.content,
  }));

  // The first message names the thread (best-effort, never blocks the turn).
  if (turns.length === 1) void nameNativeThread(ctx, threadId, text);

  const knowledge = await retrieveKnowledge({
    db: getServiceClient(),
    settings: chatSettings,
    query: text,
    viewer,
  });
  if (knowledge.gated.length > 0) {
    void recordPaywallEvent(ctx.supabase, ctx.user.id, "gated_answer");
  }

  const composed = await composeSystemPrompt({
    payload,
    supabase: ctx.supabase,
    settings: chatSettings,
    channel: "native",
    userText: text,
    thread: null,
    retrievalBlock: knowledge.block,
  });

  // What other modules tell chat about this person, and their read tools.
  // Builds that send this body have no Approve step, so writes stay out.
  const provided = await providedTools(
    {
      userId: ctx.user.id,
      isAnonymous: ctx.user.is_anonymous === true,
      channel: "native",
      getPayload: ctx.getPayload,
    },
    [],
    undefined,
    { webChatUrl: `${origin}/a/chat` },
  );
  const hasTools = Object.keys(provided.tools).length > 0;
  const generation = {
    model: getLanguageModel(chatSettings.defaultModel),
    instructions: provided.instructions
      ? `${composed.instructions}\n\n${provided.instructions}`
      : composed.instructions,
    providerOptions: gatewayPrivacyOptions(chatSettings),
    messages,
    maxOutputTokens: AI_MAX_OUTPUT_TOKENS,
    ...(hasTools
      ? { tools: provided.tools, stopWhen: isStepCount(CHANNEL_MAX_STEPS) }
      : {}),
  };
  const saveReply = async (content: string, usage: unknown) => {
    await ctx.supabase.from("mod_chat_messages").insert({
      thread_id: threadId,
      role: "assistant",
      content,
      token_usage: (usage ?? null) as Json,
    });
  };

  if (body.stream) {
    const result = streamText(generation);
    const encoder = new TextEncoder();
    let full = "";
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        try {
          for await (const delta of result.textStream) {
            full += delta;
            controller.enqueue(encoder.encode(delta));
          }
        } catch (e) {
          console.error("[chat] native stream failed", (e as Error).message);
        }
        // Saved before the stream closes, so the app's refetch finds it.
        // Nothing written means the turn failed: the app says so.
        if (full.trim()) {
          const usage = await Promise.resolve(result.usage).catch(() => null);
          await saveReply(full, usage).catch(() => undefined);
        }
        controller.close();
      },
    });
    return new Response(stream, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store, no-transform",
        "X-Accel-Buffering": "no",
      },
    });
  }

  try {
    const result = await generateText(generation);
    await saveReply(result.text, result.usage);
    return Response.json({
      message: { role: "assistant", content: result.text },
      usage: result.usage,
    });
  } catch (e) {
    return json(500, {
      error: e instanceof Error ? e.message : "AI request failed",
    });
  }
}

/** Title a native thread from its first message, if it still has none. */
async function nameNativeThread(
  ctx: ModRouteContext,
  threadId: string,
  text: string,
): Promise<void> {
  try {
    const title = await generateTitleFromUserMessage({
      message: {
        id: threadId,
        role: "user",
        parts: [{ type: "text", text }],
      },
    });
    if (!title) return;
    await ctx.supabase
      .from("mod_chat_threads")
      .update({ title: title.slice(0, 80) })
      .eq("id", threadId)
      .eq("title", NATIVE_DEFAULT_TITLE);
  } catch {
    /* the thread keeps its default title */
  }
}

/**
 * The vendored Chat SDK surface, served via the host dispatcher at
 * /api/mod/chat/* — every route below is already authenticated + rate-limited
 * (golden rule #6) and queries run through the caller's RLS-scoped client.
 * Ids travel as query strings (the dispatcher matches exact "METHOD /path"
 * keys). Model ids come from the admin-curated catalog (Modules → AI Chat →
 * Models), defaulting to @acme/config (golden rule #5).
 */
export const routes: ModRouteTable = {
  "POST /stream": async (req, ctx) => {
    const unconfigured = requireGateway();
    if (unconfigured) return unconfigured;

    const raw: unknown = await req.json().catch(() => null);

    // Native back-compat: {threadId, text} → buffered turn.
    const legacy = legacyBodySchema.safeParse(raw);
    if (legacy.success)
      return legacyStream(legacy.data, ctx, new URL(req.url).origin);

    const parsed = streamBodySchema.safeParse(raw);
    if (parsed.success === false) {
      return new ChatbotError("bad_request:api").toResponse();
    }
    const { id, message, messages, selectedChatModel, channel } = parsed.data;

    const payload = await ctx.getPayload();
    const chatSettings = await loadChatSettings(payload);

    // A slug from the admin's model catalog (unknown or removed → default).
    const chatModel = resolveModelId(
      selectedChatModel,
      chatSettings.models.map((m) => m.model),
      chatSettings.defaultModel,
    );
    const modelName =
      chatSettings.models.find((m) => m.model === chatModel)?.name ?? chatModel;
    const session = { user: { id: ctx.user.id }, db: ctx.supabase };

    const isToolApprovalFlow = Boolean(messages);

    // Paywall (hard / metered) before anything is saved. Tool approvals
    // continue a turn that was already allowed.
    const viewer = await viewerEntitlement(ctx.supabase);
    if (!isToolApprovalFlow) {
      const blocked = await paywallGate(ctx, chatSettings, viewer);
      if (blocked) return blocked;
    }

    const chat = await getChatById(ctx.supabase, { id });
    let messagesFromDb: Awaited<ReturnType<typeof getMessagesByChatId>> = [];
    let titlePromise: Promise<string> | null = null;

    if (chat) {
      // RLS already scopes reads to the owner; a thread that exists but isn't
      // ours is invisible, so reaching here with a mismatch is impossible.
      messagesFromDb = await getMessagesByChatId(ctx.supabase, { id });
    } else if (message?.role === "user") {
      await saveChat(ctx.supabase, {
        id,
        userId: ctx.user.id,
        title: "New chat",
        visibility: "private",
        channel: parsed.data.source,
      });
      titlePromise = generateTitleFromUserMessage({ message });
    }

    let uiMessages: ChatMessage[];

    if (isToolApprovalFlow && messages) {
      uiMessages = mergeApprovals(
        convertToUIMessages(messagesFromDb),
        messages,
      );
    } else {
      uiMessages = [
        ...convertToUIMessages(messagesFromDb).slice(
          -chatSettings.maxHistoryMessages,
        ),
        message as ChatMessage,
      ];
    }

    if (message?.role === "user") {
      await saveMessages(ctx.supabase, {
        messages: [
          {
            chatId: id,
            id: message.id,
            role: "user",
            parts: message.parts,
            attachments: [],
            createdAt: new Date(),
          },
        ],
      });
    }

    const modelMessages = await convertToModelMessages(uiMessages);

    // Compose the channel-aware system prompt (universal + channel sub-prompts
    // + routed skill persona + artifacts) and remember the prior skill state
    // so stickiness can be persisted after the turn.
    const latestUserText = message ? getTextFromMessage(message) : "";
    const priorSkillState: ThreadSkillState | null = chat
      ? await getThreadSkillState(ctx.supabase, id)
      : null;

    // Site content matching the message (Knowledge tab), split by what this
    // member may read; locked matches follow the soft paywall.
    const knowledge = await retrieveKnowledge({
      db: getServiceClient(),
      settings: chatSettings,
      query: latestUserText,
      viewer,
    });
    if (knowledge.gated.length > 0) {
      void recordPaywallEvent(
        ctx.supabase,
        ctx.user.id,
        "gated_answer",
        knowledge.gated.map((g) => `${g.collection}:${g.docId}`).join(","),
      );
    }

    const composed = await composeSystemPrompt({
      payload,
      supabase: ctx.supabase,
      settings: chatSettings,
      channel: parseChannel(channel),
      userText: latestUserText,
      thread: priorSkillState,
      retrievalBlock: knowledge.block,
    });

    // Tools other installed modules give chat (their services'
    // `chatTools`); writes wait for the person's Approve. None when no
    // module offers any.
    const provided = await providedTools(
      {
        userId: ctx.user.id,
        isAnonymous: ctx.user.is_anonymous === true,
        channel: parseChannel(channel),
        getPayload: ctx.getPayload,
      },
      CHAT_OWN_TOOLS,
      // Plus a test-only write tool under the E2E switch (test-tools.ts).
      chatToolProviders,
      // Whoever speaks this protocol shows the Approve step, the app included.
      { canApprove: true },
    );
    const instructions = [
      composed.instructions,
      provided.instructions,
      parsed.data.compact ? COMPACT_PROMPT : null,
    ]
      .filter(Boolean)
      .join("\n\n");

    const stream = createUIMessageStream({
      originalMessages: isToolApprovalFlow ? uiMessages : undefined,
      execute: ({ writer: dataStream }) => {
        // Upstream's waiting status: "Waiting..." until the model streams,
        // then "Thinking..."; a slow start checks the model's gateway health.
        let hasModelActivity = false;
        const writeWaitingStatus = (
          phase: WaitingStatusData["phase"],
          messageText: string,
        ) => {
          if (hasModelActivity && phase !== "thinking") return;
          dataStream.write({
            data: {
              message: messageText,
              modelId: chatModel,
              modelName,
              phase,
            },
            transient: true,
            type: "data-waiting-status",
          });
        };

        writeWaitingStatus("waiting", "Waiting...");

        const healthCheckTimer = setTimeout(() => {
          getModelAvailability(chatModel)
            .then((availability) => {
              if (availability === "impacted") {
                writeWaitingStatus(
                  "health",
                  `${modelName} may be slow or unavailable right now...`,
                );
              } else {
                writeWaitingStatus("still-waiting", "Still waiting...");
              }
            })
            .catch(() => {
              writeWaitingStatus("still-waiting", "Still waiting...");
            });
        }, HEALTH_CHECK_DELAY_MS);

        const stopWaitingStatus = () => {
          hasModelActivity = true;
          clearTimeout(healthCheckTimer);
        };

        const markModelActive = () => {
          if (hasModelActivity) return;
          stopWaitingStatus();
          writeWaitingStatus("thinking", "Thinking...");
        };

        const result = streamText({
          model: getLanguageModel(chatModel),
          instructions,
          messages: modelMessages,
          stopWhen: isStepCount(5),
          maxOutputTokens: AI_MAX_OUTPUT_TOKENS,
          onAbort: stopWaitingStatus,
          onChunk({ chunk }) {
            if (isModelStreamActivity(chunk)) markModelActive();
          },
          onEnd: stopWaitingStatus,
          onError: stopWaitingStatus,
          tools: {
            getWeather,
            createDocument: createDocument({
              session,
              dataStream,
              modelId: chatModel,
            }),
            editDocument: editDocument({ dataStream, session }),
            updateDocument: updateDocument({
              session,
              dataStream,
              modelId: chatModel,
            }),
            requestSuggestions: requestSuggestions({
              session,
              dataStream,
              modelId: chatModel,
            }),
            ...provided.tools,
          },
        });

        dataStream.merge(
          toUIMessageStream({
            onError: streamErrorMessage,
            sendReasoning: false,
            stream: result.stream,
          }),
        );

        if (titlePromise) {
          void titlePromise
            .then((title) => {
              dataStream.write({ type: "data-chat-title", data: title });
              void updateChatTitleById(ctx.supabase, { chatId: id, title });
            })
            .catch(() => {
              /* non-fatal */
            });
        }

        void Promise.resolve(result.usage)
          .then((usage) => {
            void updateChatLastContextById(ctx.supabase, {
              chatId: id,
              context: usage as unknown as Json,
            });
          })
          .catch(() => {
            /* non-fatal */
          });
      },
      generateId: generateUUID,
      onEnd: async ({ messages: finishedMessages }) => {
        await saveFinishedTurn(ctx.supabase, {
          chatId: id,
          finished: finishedMessages,
          resumed: isToolApprovalFlow ? uiMessages : null,
        });

        await persistSkillState(
          ctx.supabase,
          id,
          chatSettings,
          priorSkillState,
          composed.skillSlug,
        );
      },
      onError: (error) => {
        console.error("[chat] stream failed", error);
        return streamErrorMessage(error);
      },
    });

    return createUIMessageStreamResponse({ stream });
  },

  "GET /history": async (req, ctx) => {
    const { searchParams } = new URL(req.url);
    const limit = Math.min(
      Math.max(Number.parseInt(searchParams.get("limit") ?? "10", 10), 1),
      50,
    );
    const startingAfter = searchParams.get("starting_after");
    const endingBefore = searchParams.get("ending_before");

    if (startingAfter && endingBefore) {
      return new ChatbotError(
        "bad_request:api",
        "Only one of starting_after or ending_before can be provided.",
      ).toResponse();
    }

    const chats = await getChatsByUserId(ctx.supabase, {
      id: ctx.user.id,
      limit,
      startingAfter,
      endingBefore,
    });

    return Response.json(chats);
  },

  "GET /messages": async (req, ctx) => {
    const { searchParams } = new URL(req.url);
    const chatId = searchParams.get("chatId");
    if (!chatId) return json(400, { error: "chatId required" });

    const chat = await getChatById(ctx.supabase, { id: chatId });
    if (!chat) {
      return Response.json({
        messages: [],
        visibility: "private",
        userId: null,
        isReadonly: false,
      });
    }

    const messages = await getMessagesByChatId(ctx.supabase, { id: chatId });
    return Response.json({
      messages: convertToUIMessages(messages),
      visibility: chat.visibility,
      userId: chat.userId,
      isReadonly: false,
    });
  },

  // Deletes a message and everything after it in its thread (message edits).
  "DELETE /messages": async (req, ctx) => {
    const { searchParams } = new URL(req.url);
    const messageId = searchParams.get("messageId");
    if (!messageId) {
      return new ChatbotError(
        "bad_request:api",
        "Parameter messageId is required.",
      ).toResponse();
    }

    const [message] = await getMessageById(ctx.supabase, { id: messageId });
    if (!message) {
      return new ChatbotError("not_found:chat").toResponse();
    }

    await deleteMessagesByChatIdAfterTimestamp(ctx.supabase, {
      chatId: message.chatId,
      timestamp: message.createdAt,
    });

    return Response.json({ ok: true });
  },

  // Rename a thread (the assistant's Conversations list; RLS: own threads).
  "PATCH /thread": async (req, ctx) => {
    const parsed = z
      .object({ id: z.uuid(), title: z.string().trim().min(1).max(120) })
      .safeParse(await req.json().catch(() => null));
    if (!parsed.success)
      return new ChatbotError("bad_request:api").toResponse();
    const chat = await getChatById(ctx.supabase, { id: parsed.data.id });
    if (!chat) return new ChatbotError("not_found:chat").toResponse();
    await updateChatTitleById(ctx.supabase, {
      chatId: parsed.data.id,
      title: parsed.data.title,
    });
    return Response.json({ ok: true });
  },

  // The admin assistant (docked in /admin): staff only, the kit's MCP tools.
  "POST /assistant": assistantRoute,

  "DELETE /thread": async (req, ctx) => {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    if (!id) return new ChatbotError("bad_request:api").toResponse();

    const deleted = await deleteChatById(ctx.supabase, { id });
    return Response.json(deleted ?? { ok: true });
  },

  "GET /document": async (req, ctx) => {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    if (!id) {
      return new ChatbotError(
        "bad_request:api",
        "Parameter id is missing",
      ).toResponse();
    }

    const documents = await getDocumentsById(ctx.supabase, { id });
    if (documents.length === 0) {
      return new ChatbotError("not_found:document").toResponse();
    }
    return Response.json(documents);
  },

  "POST /document": async (req, ctx) => {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    if (!id) {
      return new ChatbotError(
        "bad_request:api",
        "Parameter id is required.",
      ).toResponse();
    }

    const bodySchema = z.object({
      content: z.string(),
      title: z.string(),
      kind: z.enum(["text", "code", "image", "sheet"]),
      isManualEdit: z.boolean().optional(),
    });
    const parsed = bodySchema.safeParse(await req.json().catch(() => null));
    if (parsed.success === false) {
      return new ChatbotError(
        "bad_request:api",
        "Invalid request body.",
      ).toResponse();
    }
    const { content, title, kind, isManualEdit } = parsed.data;

    const documents = await getDocumentsById(ctx.supabase, { id });

    if (isManualEdit && documents.length > 0) {
      const result = await updateDocumentContent(ctx.supabase, {
        id,
        content,
      });
      return Response.json(result);
    }

    const document = await saveDocument(ctx.supabase, {
      id,
      content,
      title,
      kind,
      userId: ctx.user.id,
    });

    return Response.json(document);
  },

  "DELETE /document": async (req, ctx) => {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    const timestamp = searchParams.get("timestamp");
    if (!id || !timestamp) {
      return new ChatbotError(
        "bad_request:api",
        "Parameters id and timestamp are required.",
      ).toResponse();
    }

    const parsedTimestamp = new Date(timestamp);
    if (Number.isNaN(parsedTimestamp.getTime())) {
      return new ChatbotError(
        "bad_request:api",
        "Invalid timestamp.",
      ).toResponse();
    }

    const documentsDeleted = await deleteDocumentsByIdAfterTimestamp(
      ctx.supabase,
      { id, timestamp: parsedTimestamp },
    );

    return Response.json(documentsDeleted);
  },

  "GET /suggestions": async (req, ctx) => {
    const { searchParams } = new URL(req.url);
    const documentId = searchParams.get("documentId");
    if (!documentId) {
      return new ChatbotError(
        "bad_request:api",
        "Parameter documentId is required.",
      ).toResponse();
    }

    const suggestions = await getSuggestionsByDocumentId(ctx.supabase, {
      documentId,
    });
    return Response.json(suggestions);
  },

  "GET /vote": async (req, ctx) => {
    const { searchParams } = new URL(req.url);
    const chatId = searchParams.get("chatId");
    if (!chatId) {
      return new ChatbotError(
        "bad_request:api",
        "Parameter chatId is required.",
      ).toResponse();
    }

    const votes = await getVotesByChatId(ctx.supabase, { id: chatId });
    return Response.json(votes);
  },

  "PATCH /vote": async (req, ctx) => {
    const voteSchema = z.object({
      chatId: z.string(),
      messageId: z.string(),
      type: z.enum(["up", "down"]),
    });
    const parsed = voteSchema.safeParse(await req.json().catch(() => null));
    if (parsed.success === false) {
      return new ChatbotError(
        "bad_request:api",
        "Parameters chatId, messageId, and type are required.",
      ).toResponse();
    }

    await voteMessage(ctx.supabase, parsed.data);
    return new Response("Message voted", { status: 200 });
  },

  "POST /files/upload": async (req, ctx) => {
    // Cast: react-native's global FormData type (pulled in by the native
    // entry's tsconfig) lacks .get(); at runtime this is the web FormData.
    const formData = (await req.formData().catch(() => null)) as {
      get(name: string): unknown;
    } | null;
    const file = formData?.get("file");
    if (!(file instanceof Blob)) {
      return json(400, { error: "No file uploaded" });
    }
    if (file.size > 5 * 1024 * 1024) {
      return json(400, { error: "File size should be less than 5MB" });
    }
    if (!["image/jpeg", "image/png"].includes(file.type)) {
      return json(400, { error: "File type should be JPEG or PNG" });
    }

    const originalName = file instanceof File ? file.name : "upload";
    const safeName = originalName.replace(/[^a-zA-Z0-9._-]/g, "_");
    const path = `${ctx.user.id}/${generateUUID()}-${safeName}`;

    const upload = await ctx.supabase.storage
      .from("chat-uploads")
      .upload(path, await file.arrayBuffer(), { contentType: file.type });
    if (upload.error) {
      return json(500, { error: "Upload failed" });
    }

    // Signed URL (24h): long enough for the gateway to fetch image parts and
    // for the attachment preview; messages persist the URL as sent.
    const signed = await ctx.supabase.storage
      .from("chat-uploads")
      .createSignedUrl(path, 60 * 60 * 24);
    if (signed.error || !signed.data.signedUrl) {
      return json(500, { error: "Upload failed" });
    }

    return Response.json({
      url: signed.data.signedUrl,
      pathname: path,
      contentType: file.type,
    });
  },

  // The admin-curated model catalog (Modules → AI Chat → Models), with each
  // model's capabilities from the AI Gateway's public model list.
  "GET /models": async (_req, ctx) => {
    const chatSettings = await loadChatSettings(await ctx.getPayload());
    const models = pickerModels(chatSettings);
    const catalog = await getGatewayCatalog();
    const capabilities = Object.fromEntries(
      models.map((m) => {
        const tags = catalog?.get(m.id)?.tags;
        return [
          m.id,
          tags
            ? {
                tools: tags.includes("tool-use"),
                vision: tags.includes("vision"),
                reasoning: tags.includes("reasoning"),
              }
            : { tools: true, vision: true, reasoning: false },
        ];
      }),
    );
    return Response.json(
      { capabilities, models, defaultModel: chatSettings.defaultModel },
      { headers: { "Cache-Control": "private, max-age=60" } },
    );
  },

  // Client config: the mic button, and the member's paywall status (free
  // messages left, or blocked with the upgrade link).
  "GET /config": async (_req, ctx) => {
    const chatSettings = await loadChatSettings(await ctx.getPayload());
    const viewer = await viewerEntitlement(ctx.supabase);
    const p = chatSettings.paywall;
    const paywall =
      p.hardEnabled || p.meteredEnabled
        ? await paywallStatus(ctx.supabase, p, viewer)
        : null;
    return Response.json(
      {
        transcriptionEnabled: chatSettings.transcriptionEnabled,
        paywall,
        welcome: resolveWelcome(chatSettings),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  },

  // The paywall's upgrade button was clicked (Activity numbers).
  "POST /paywall/click": async (req, ctx) => {
    const body = (await req.json().catch(() => null)) as {
      source?: string;
    } | null;
    await recordPaywallEvent(
      ctx.supabase,
      ctx.user.id,
      "cta_click",
      typeof body?.source === "string" ? body.source : undefined,
    );
    return Response.json({ ok: true });
  },

  // --- Staff: the Knowledge and Activity panels on the module page ---------

  "GET /admin/knowledge": staffOnly(async (_req, ctx) => {
    const chatSettings = await loadChatSettings(await ctx.getPayload());
    return Response.json(
      await knowledgeStatus(getServiceClient(), chatSettings),
    );
  }),

  // Index now (`full` re-embeds everything). Bounded per call; the panel
  // calls again while `pending` > 0.
  "POST /admin/knowledge/reindex": staffOnly(async (req, ctx) => {
    const body = (await req.json().catch(() => null)) as {
      full?: boolean;
    } | null;
    const payload = await ctx.getPayload();
    const chatSettings = await loadChatSettings(payload);
    const report = await indexKnowledge({
      payload,
      db: getServiceClient(),
      settings: chatSettings,
      full: body?.full === true,
      budget: 40,
    });
    return Response.json(report);
  }),

  "GET /admin/activity": staffOnly(async () => {
    return Response.json(await paywallActivity(30));
  }),

  // Retired: this linked any phone number or Slack id to the caller without
  // proof, and moved that contact's past chats into their account. Linking
  // now needs a code sent from the contact (POST /channels/link/code).
  "POST /channels/link": () =>
    Promise.resolve(
      json(410, {
        error:
          "Linking a chat needs a code sent from it: use POST /api/mod/chat/channels/link/code",
      }),
    ),

  // Verify a channel identity: a 6-digit code the person sends FROM that
  // phone number or Slack user within 10 minutes. Sending it links the
  // contact to this account and marks it verified (handleChannelMessage).
  "POST /channels/link/code": async (req, ctx) => {
    if (ctx.user.is_anonymous === true) {
      return json(403, { error: "Sign in to link a chat" });
    }
    const parsed = z
      .object({
        channel: z
          .enum(CHAT_CHANNELS)
          .refine((c) => c !== "web" && c !== "native"),
        contactKey: z.string().trim().min(1).max(200),
      })
      .safeParse(await req.json().catch(() => null));
    if (parsed.success === false) {
      return json(400, { error: "Invalid request" });
    }
    const { createLinkCode } = await import("./channel-codes");
    const { code, expiresAt } = await createLinkCode(getServiceClient(), {
      channel: parsed.data.channel,
      contactKey: parsed.data.contactKey,
      userId: ctx.user.id,
    });
    return Response.json({
      code,
      expiresAt,
      instructions: `Send ${code} as a message from that account within 10 minutes.`,
    });
  },

  // Voice input: multipart audio → text via the configured transcription model.
  "POST /transcribe": async (req, ctx) => {
    if (!process.env.OPENAI_API_KEY) {
      return json(503, { error: "Transcription is not configured" });
    }
    const chatSettings = await loadChatSettings(await ctx.getPayload());
    if (!chatSettings.transcriptionEnabled) {
      return json(403, { error: "Transcription is disabled" });
    }

    const formData = (await req.formData().catch(() => null)) as {
      get(name: string): unknown;
    } | null;
    const audio = formData?.get("audio");
    if (!(audio instanceof Blob)) {
      return json(400, { error: "No audio uploaded" });
    }
    if (audio.size > chatSettings.maxAudioMB * 1024 * 1024) {
      return json(400, {
        error: `Audio exceeds ${chatSettings.maxAudioMB}MB`,
      });
    }

    try {
      const text = await transcribeAudio(
        new Uint8Array(await audio.arrayBuffer()),
        chatSettings.transcriptionModel,
      );
      return Response.json({ text });
    } catch (e) {
      return json(500, {
        error: e instanceof Error ? e.message : "Transcription failed",
      });
    }
  },
};

/**
 * Unauthenticated routes (manifest `server.publicRoutes`), guarded by the
 * kit's cron secret: the knowledge indexer, run every 5 minutes by Supabase
 * Cron (migration 008).
 */
export const publicRoutes: ModPublicRouteTable = {
  "GET /cron/index": async (req) => {
    if (!isCronRequest(req)) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }
    const { getPayload } = await import("payload");
    const { default: config } = await import("@payload-config");
    const payload = await getPayload({ config });
    const chatSettings = await loadChatSettings(payload);
    const db = getServiceClient();
    const report = await indexKnowledge({
      payload,
      db,
      settings: chatSettings,
    });
    const purged = await purgeChannelBookkeeping(db).catch(() => null);
    return Response.json({ ...report, purged });
  },
};
