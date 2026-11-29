import "server-only";

import {
  convertToModelMessages,
  createUIMessageStream,
  createUIMessageStreamResponse,
  isStepCount,
  streamText,
  toUIMessageStream,
} from "ai";

import type { ModHostMcpSession, ModRouteContext } from "@acme/mod-kit/server";
import { AI_MAX_OUTPUT_TOKENS } from "@acme/config";
import { getHostServices, withRateLimit } from "@acme/mod-kit/server";

import type { ChatMessage } from "../vendor/lib/types";
import { generateTitleFromUserMessage } from "../vendor/lib/ai/generate-title";
import { getLanguageModel, resolveModelId } from "../vendor/lib/ai/providers";
import {
  getChatById,
  getMessagesByChatId,
  saveChat,
  saveMessages,
  updateChatTitleById,
} from "../vendor/lib/db/queries";
import { ChatbotError } from "../vendor/lib/errors";
import { convertToUIMessages, generateUUID } from "../vendor/lib/utils";
import { assistantInstructions } from "./assistant-prompt";
import { assistantTools } from "./assistant-tools";
import { json, requireGateway, staffOnly, streamErrorMessage } from "./http";
import { loadChatSettings } from "./settings";
import { mergeApprovals, saveFinishedTurn, streamBodySchema } from "./turn";

/** Each tool call's audit row (host service `mcp`). */
export const ASSISTANT_AUDIT_ACTION = "chat.assistant.tool";

/** Model steps per turn: a few lookups, then an answer or a proposed change. */
const ASSISTANT_MAX_STEPS = 8;

async function staffRoles(ctx: ModRouteContext): Promise<string[]> {
  try {
    const payload = await ctx.getPayload();
    const { docs } = await payload.find({
      collection: "users",
      where: { supabaseUserId: { equals: ctx.user.id } },
      limit: 1,
      depth: 0,
    });
    const roles = (docs[0] as { roles?: unknown } | undefined)?.roles;
    return Array.isArray(roles) ? roles.map(String) : [];
  } catch {
    return [];
  }
}

/**
 * `POST /api/mod/chat/assistant`: one turn of the admin assistant (the
 * panel docked in /admin). Staff only; the kit's MCP tools run in-process as
 * the signed-in staff member (host service `mcp`), writes wait for Confirm,
 * and threads are ordinary chat threads (they show in /a/chat too).
 */
async function assistantTurn(
  req: Request,
  ctx: ModRouteContext,
): Promise<Response> {
  const unconfigured = requireGateway();
  if (unconfigured) return unconfigured;

  const parsed = streamBodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return new ChatbotError("bad_request:api").toResponse();
  const { id, message, messages, selectedChatModel } = parsed.data;

  let session: ModHostMcpSession | null = null;
  try {
    session =
      (await ctx.host.mcp?.connect({
        auditAction: ASSISTANT_AUDIT_ACTION,
      })) ?? null;
  } catch (err) {
    console.error("[chat] assistant: MCP connect failed", err);
  }
  if (!session) {
    return json(403, {
      error: "assistant_unavailable",
      message:
        "The assistant isn't available: it needs a staff account and the kit's MCP tools (kit 2.10 or later).",
    });
  }
  const mcp = session;
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    void mcp.close().catch(() => undefined);
  };

  try {
    const payload = await ctx.getPayload();
    const settings = await loadChatSettings(payload);
    const chatModel = resolveModelId(
      selectedChatModel,
      settings.models.map((m) => m.model),
      settings.defaultModel,
    );

    const isApproval = Boolean(messages);
    const chat = await getChatById(ctx.supabase, { id });
    let saved: Awaited<ReturnType<typeof getMessagesByChatId>> = [];
    let titlePromise: Promise<string> | null = null;
    if (chat) {
      saved = await getMessagesByChatId(ctx.supabase, { id });
    } else if (message) {
      await saveChat(ctx.supabase, {
        id,
        userId: ctx.user.id,
        title: "New chat",
        visibility: "private",
      });
      titlePromise = generateTitleFromUserMessage({ message });
    } else {
      close();
      return new ChatbotError("not_found:chat").toResponse();
    }

    const uiMessages: ChatMessage[] =
      isApproval && messages
        ? mergeApprovals(convertToUIMessages(saved), messages)
        : [
            ...convertToUIMessages(saved).slice(-settings.maxHistoryMessages),
            message as ChatMessage,
          ];

    if (message) {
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

    const [roles, branding] = await Promise.all([
      staffRoles(ctx),
      getHostServices()
        ?.getBranding()
        .catch(() => null) ?? Promise.resolve(null),
    ]);
    const instructions = assistantInstructions({
      appName: branding?.appName ?? "this site",
      roles,
      mcpInstructions: mcp.instructions,
      today: new Date().toISOString().slice(0, 10),
    });
    const modelMessages = await convertToModelMessages(uiMessages);
    const tools = assistantTools(mcp);

    const stream = createUIMessageStream({
      originalMessages: isApproval ? uiMessages : undefined,
      execute: ({ writer }) => {
        const result = streamText({
          model: getLanguageModel(chatModel),
          instructions,
          messages: modelMessages,
          tools,
          stopWhen: isStepCount(ASSISTANT_MAX_STEPS),
          maxOutputTokens: AI_MAX_OUTPUT_TOKENS,
        });
        writer.merge(
          toUIMessageStream({
            onError: streamErrorMessage,
            sendReasoning: false,
            stream: result.stream,
          }),
        );
        if (titlePromise) {
          void titlePromise
            .then((title) => {
              writer.write({ type: "data-chat-title", data: title });
              void updateChatTitleById(ctx.supabase, { chatId: id, title });
            })
            .catch(() => undefined);
        }
      },
      generateId: generateUUID,
      onEnd: async ({ messages: finished }) => {
        try {
          await saveFinishedTurn(ctx.supabase, {
            chatId: id,
            finished,
            resumed: isApproval ? uiMessages : null,
          });
        } finally {
          close();
        }
      },
      onError: (error) => {
        close();
        console.error("[chat] assistant turn failed", error);
        return streamErrorMessage(error);
      },
    });
    return createUIMessageStreamResponse({ stream });
  } catch (err) {
    close();
    throw err;
  }
}

/** Staff only, and its own budget: 20 turns a minute per person. */
export const assistantRoute = withRateLimit(staffOnly(assistantTurn), {
  limit: 20,
});
