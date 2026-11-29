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
import {
  AI_MAX_OUTPUT_TOKENS,
  CHAT_CHANNELS,
  isAiGatewayConfigured,
} from "@acme/config";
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
import { isTestEnvironment } from "../vendor/lib/constants";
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
  updateMessage,
  voteMessage,
} from "../vendor/lib/db/queries";
import { ChatbotError } from "../vendor/lib/errors";
import {
  convertToUIMessages,
  generateUUID,
  getTextFromMessage,
} from "../vendor/lib/utils";
import { getServiceClient } from "./channel";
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
import { loadChatSettings } from "./settings";
import { transcribeAudio } from "./transcribe";

// Channel framework — the typed service that chat-adapter-* modules call
// from their webhooks (the kit's cross-module "plain typed export" pattern).
export {
  handleChannelMessage,
  linkChannelContact,
  type HandleChannelMessageParams,
  type HandleChannelMessageResult,
} from "./channel";
// Reused by channel adapters for voice-memo transcription.
export { transcribeAudio } from "./transcribe";

const json = (status: number, body: Record<string, unknown>) =>
  Response.json(body, { status });

const parseChannel = (channel: string | undefined): ChatChannel =>
  channel && (CHAT_CHANNELS as readonly string[]).includes(channel)
    ? (channel as ChatChannel)
    : "web";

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

// Under Playwright the vendored mock models answer (vendor/lib/ai/providers),
// so the chat runs without a gateway key.
const requireGateway = () =>
  isAiGatewayConfigured() || isTestEnvironment
    ? null
    : new ChatbotError("bad_request:activate_gateway").toResponse();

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

async function isStaff(ctx: ModRouteContext): Promise<boolean> {
  if (ctx.user.is_anonymous) return false;
  const { data } = await ctx.supabase
    .from("profiles")
    .select("is_staff")
    .eq("id", ctx.user.id)
    .maybeSingle();
  return data?.is_staff === true;
}

function staffOnly(
  handler: (req: Request, ctx: ModRouteContext) => Promise<Response>,
) {
  return async (req: Request, ctx: ModRouteContext) =>
    (await isStaff(ctx))
      ? handler(req, ctx)
      : json(403, { error: "Staff only" });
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

const GATEWAY_CARD_ERROR =
  "AI Gateway requires a valid credit card on file to service requests";

/** The message the chat UI shows for a failed turn (upstream's wording). */
function streamErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message.includes(GATEWAY_CARD_ERROR)) {
    return `${GATEWAY_CARD_ERROR}. Add a card in your Vercel team's AI Gateway settings to unlock the free credits.`;
  }
  if (
    error instanceof Error &&
    (error.name === "GatewayAuthenticationError" ||
      error.message.includes("Unauthenticated request to AI Gateway"))
  ) {
    return "The AI Gateway rejected the API key. Check AI_GATEWAY_API_KEY.";
  }
  return "Oops, an error occurred!";
}

/** Upstream vercel/ai-chatbot request body (see VENDOR.md). `channel` feeds
 * the prompt composer; `selectedVisibilityType` is accepted but ignored
 * (chats are private this phase). */
const textPartSchema = z.object({
  type: z.literal("text"),
  text: z.string().min(1).max(8000),
});
const filePartSchema = z.object({
  type: z.literal("file"),
  mediaType: z.enum(["image/jpeg", "image/png"]),
  name: z.string().min(1).max(100),
  url: z.string().url(),
});
const userMessageSchema = z.object({
  id: z.uuid(),
  role: z.literal("user"),
  parts: z.array(z.union([textPartSchema, filePartSchema])),
});
const streamBodySchema = z.object({
  id: z.uuid(),
  message: userMessageSchema.optional(),
  messages: z
    .array(
      z.object({
        id: z.string(),
        role: z.enum(["user", "assistant"]),
        parts: z.array(z.record(z.string(), z.unknown())),
      }),
    )
    .optional(),
  selectedChatModel: z.string().optional(),
  selectedVisibilityType: z.string().optional(),
  channel: z.string().optional(),
});

/** Legacy body shape the native screens still send ({threadId, text}). */
const legacyBodySchema = z.object({
  threadId: z.uuid(),
  text: z.string().min(1).max(4000),
});

/**
 * Legacy non-streaming turn for the native screens: persists the user turn,
 * generates with the admin-configured prompt, persists the reply. Kept until
 * the native screens move to useChat streaming.
 */
async function legacyStream(
  body: z.infer<typeof legacyBodySchema>,
  ctx: ModRouteContext,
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

  const messages = (history ?? [])
    .filter((m) => m.role === "user" || m.role === "assistant")
    .slice(-chatSettings.maxHistoryMessages)
    .map((m) => ({
      role: m.role as "user" | "assistant",
      content: m.content,
    }));

  const knowledge = await retrieveKnowledge({
    db: getServiceClient(),
    settings: chatSettings,
    query: text,
    viewer,
  });
  if (knowledge.gated.length > 0) {
    void recordPaywallEvent(ctx.supabase, ctx.user.id, "gated_answer");
  }

  const { instructions } = await composeSystemPrompt({
    payload,
    supabase: ctx.supabase,
    settings: chatSettings,
    channel: "native",
    userText: text,
    thread: null,
    retrievalBlock: knowledge.block,
  });

  try {
    const result = await generateText({
      model: getLanguageModel(chatSettings.defaultModel),
      instructions,
      messages,
      maxOutputTokens: AI_MAX_OUTPUT_TOKENS,
    });

    await ctx.supabase.from("mod_chat_messages").insert({
      thread_id: threadId,
      role: "assistant",
      content: result.text,
      token_usage: result.usage as unknown as Json,
    });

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
    if (legacy.success) return legacyStream(legacy.data, ctx);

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
      });
      titlePromise = generateTitleFromUserMessage({ message });
    }

    let uiMessages: ChatMessage[];

    if (isToolApprovalFlow && messages) {
      const dbMessages = convertToUIMessages(messagesFromDb);
      const approvalStates = new Map(
        messages.flatMap((m) =>
          m.parts
            .filter(
              (p) =>
                p.state === "approval-responded" || p.state === "output-denied",
            )
            .map(
              (p) =>
                [
                  typeof p.toolCallId === "string" ? p.toolCallId : "",
                  p,
                ] as const,
            ),
        ),
      );
      uiMessages = dbMessages.map((msg) => ({
        ...msg,
        parts: msg.parts.map((part) => {
          if (
            "toolCallId" in part &&
            approvalStates.has(String(part.toolCallId))
          ) {
            return { ...part, ...approvalStates.get(String(part.toolCallId)) };
          }
          return part;
        }),
      }));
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
          instructions: composed.instructions,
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
        if (isToolApprovalFlow) {
          for (const finishedMsg of finishedMessages) {
            const existingMsg = uiMessages.find((m) => m.id === finishedMsg.id);
            if (existingMsg) {
              await updateMessage(ctx.supabase, {
                id: finishedMsg.id,
                parts: finishedMsg.parts,
              });
            } else {
              await saveMessages(ctx.supabase, {
                messages: [
                  {
                    id: finishedMsg.id,
                    role: finishedMsg.role,
                    parts: finishedMsg.parts,
                    createdAt: new Date(),
                    attachments: [],
                    chatId: id,
                  },
                ],
              });
            }
          }
        } else if (finishedMessages.length > 0) {
          await saveMessages(ctx.supabase, {
            messages: finishedMessages.map((currentMessage) => ({
              id: currentMessage.id,
              role: currentMessage.role,
              parts: currentMessage.parts,
              createdAt: new Date(),
              attachments: [],
              chatId: id,
            })),
          });
        }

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
      { transcriptionEnabled: chatSettings.transcriptionEnabled, paywall },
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

  // Link a channel identity (e.g. a Slack user id or phone number) to the
  // signed-in user, so that channel's threads merge into their chat history.
  "POST /channels/link": async (req, ctx) => {
    const parsed = z
      .object({ channel: z.string().min(1), contactKey: z.string().min(1) })
      .safeParse(await req.json().catch(() => null));
    if (parsed.success === false) {
      return json(400, { error: "Invalid request" });
    }
    const { linkChannelContact } = await import("./channel");
    await linkChannelContact(
      parsed.data.channel,
      parsed.data.contactKey,
      ctx.user.id,
    );
    return Response.json({ ok: true });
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
    const report = await indexKnowledge({
      payload,
      db: getServiceClient(),
      settings: chatSettings,
    });
    return Response.json(report);
  },
};
