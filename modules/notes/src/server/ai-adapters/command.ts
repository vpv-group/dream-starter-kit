import "server-only";

/**
 * Notes AI command — Plate editor tools over the kit's Vercel AI SDK gateway.
 * Does not use Plate's demo `createGateway({ apiKey })` path or client secrets.
 * Prompt builders stay in the vendored `ai/command/prompt` tree (syncable).
 */
import type { LanguageModel, UIMessageStreamWriter } from "ai";
import {
  createUIMessageStream,
  createUIMessageStreamResponse,
  generateText,
  Output,
  streamText,
  tool,
  toUIMessageStream,
} from "ai";
import type { SlateEditor } from "platejs";
import { createSlateEditor, nanoid } from "platejs";
import { z } from "zod";

import { AI_MAX_OUTPUT_TOKENS } from "@acme/config";

import { BaseEditorKit } from "../../web/plate/components/editor/editor-base-kit";
import type {
  ChatMessage,
  ToolName,
} from "../../web/plate/components/editor/use-chat";
import { markdownJoinerTransform } from "../../web/plate/lib/markdown-joiner-transform";
import {
  buildEditTableMultiCellPrompt,
  getChooseToolPrompt,
  getCommentPrompt,
  getEditPrompt,
  getGeneratePrompt,
} from "../ai/command/prompt";

import {
  getNotesLanguageModel,
  getNotesRoutingModel,
  notesAiAvailable,
  resolveNotesModelId,
} from "./model";

export async function notesAiCommand(req: Request): Promise<Response> {
  if (!notesAiAvailable()) {
    return Response.json(
      { error: "AI Gateway is not configured on this server." },
      { status: 503 },
    );
  }

  const body = (await req.json().catch(() => null)) as {
    ctx?: {
      children?: unknown;
      selection?: unknown;
      toolName?: ToolName;
    };
    messages?: ChatMessage[];
    model?: string;
  } | null;

  if (!body?.ctx || !Array.isArray(body.messages)) {
    return Response.json({ error: "Invalid request" }, { status: 400 });
  }

  const { children, selection, toolName: toolNameParam } = body.ctx;
  const messagesRaw = body.messages;
  const modelId = resolveNotesModelId(body.model);

  const editor = createSlateEditor({
    plugins: BaseEditorKit,
    selection: selection as never,
    value: children as never,
  });
  const isSelecting = editor.api.isExpanded();

  try {
    const stream = createUIMessageStream<ChatMessage>({
      execute: async ({ writer }) => {
        let toolName = toolNameParam;

        if (!toolName) {
          const prompt = getChooseToolPrompt({
            isSelecting,
            messages: messagesRaw,
          });
          const enumOptions = isSelecting
            ? ["generate", "edit", "comment"]
            : ["generate", "comment"];

          const { output: AIToolName } = await generateText({
            model: getNotesRoutingModel(),
            output: Output.choice({ options: enumOptions }),
            prompt,
          });

          writer.write({
            data: AIToolName as ToolName,
            type: "data-toolName",
          });
          toolName = AIToolName as ToolName;
        } else {
          writer.write({
            data: toolName,
            type: "data-toolName",
          });
        }

        const primary = getNotesLanguageModel(modelId);
        const tools = {
          comment: getCommentTool(editor, {
            messagesRaw,
            model: primary,
            writer,
          }),
          table: getTableTool(editor, {
            messagesRaw,
            model: primary,
            writer,
          }),
        };

        const result = streamText({
          experimental_transform: markdownJoinerTransform(),
          model: primary,
          maxOutputTokens: AI_MAX_OUTPUT_TOKENS,
          prompt: "",
          tools,
          prepareStep: (step) => {
            if (toolName === "comment") {
              return {
                ...step,
                toolChoice: { toolName: "comment", type: "tool" },
              };
            }

            if (toolName === "edit") {
              const [editPrompt, editType] = getEditPrompt(editor, {
                isSelecting,
                messages: messagesRaw,
              });

              if (editType === "table") {
                return {
                  ...step,
                  toolChoice: { toolName: "table", type: "tool" },
                };
              }

              return {
                ...step,
                activeTools: [],
                model: primary,
                messages: [{ content: editPrompt, role: "user" }],
              };
            }

            const generatePrompt = getGeneratePrompt(editor, {
              isSelecting,
              messages: messagesRaw,
            });
            return {
              ...step,
              activeTools: [],
              messages: [{ content: generatePrompt, role: "user" }],
              model: primary,
            };
          },
        });

        writer.merge(
          toUIMessageStream({
            sendFinish: false,
            stream: result.stream,
            tools,
          }),
        );
      },
    });

    return createUIMessageStreamResponse({ stream });
  } catch (error) {
    console.error("[notes ai/command]", error);
    return Response.json(
      { error: "Failed to process AI request" },
      { status: 500 },
    );
  }
}

const getCommentTool = (
  editor: SlateEditor,
  {
    messagesRaw,
    model,
    writer,
  }: {
    messagesRaw: ChatMessage[];
    model: LanguageModel;
    writer: UIMessageStreamWriter<ChatMessage>;
  },
) =>
  tool({
    description: "Comment on the content",
    inputSchema: z.object({}),
    strict: true,
    execute: async () => {
      const commentSchema = z.object({
        blockId: z
          .string()
          .describe(
            "The id of the starting block. If the comment spans multiple blocks, use the id of the first block.",
          ),
        comment: z
          .string()
          .describe("A brief comment or explanation for this fragment."),
        content: z
          .string()
          .describe(
            String.raw`The original document fragment to be commented on.It can be the entire block, a small part within a block, or span multiple blocks. If spanning multiple blocks, separate them with two \n\n.`,
          ),
      });

      const { elementStream } = streamText({
        model,
        maxOutputTokens: AI_MAX_OUTPUT_TOKENS,
        output: Output.array<z.infer<typeof commentSchema>>({
          element: commentSchema,
        }),
        prompt: getCommentPrompt(editor, { messages: messagesRaw }),
      });

      for await (const comment of elementStream) {
        writer.write({
          id: nanoid(),
          data: { comment, status: "streaming" },
          type: "data-comment",
        });
      }

      writer.write({
        id: nanoid(),
        data: { comment: null, status: "finished" },
        type: "data-comment",
      });
    },
  });

const getTableTool = (
  editor: SlateEditor,
  {
    messagesRaw,
    model,
    writer,
  }: {
    messagesRaw: ChatMessage[];
    model: LanguageModel;
    writer: UIMessageStreamWriter<ChatMessage>;
  },
) =>
  tool({
    description: "Edit table cells",
    inputSchema: z.object({}),
    strict: true,
    execute: async () => {
      const cellUpdateSchema = z.object({
        content: z
          .string()
          .describe(
            String.raw`The new content for the cell. Can contain multiple paragraphs separated by \n\n.`,
          ),
        id: z.string().describe("The id of the table cell to update."),
      });

      const { elementStream } = streamText({
        model,
        maxOutputTokens: AI_MAX_OUTPUT_TOKENS,
        output: Output.array<z.infer<typeof cellUpdateSchema>>({
          element: cellUpdateSchema,
        }),
        prompt: buildEditTableMultiCellPrompt(editor, messagesRaw),
      });

      for await (const cellUpdate of elementStream) {
        writer.write({
          id: nanoid(),
          data: { cellUpdate, status: "streaming" },
          type: "data-table",
        });
      }

      writer.write({
        id: nanoid(),
        data: { cellUpdate: null, status: "finished" },
        type: "data-table",
      });
    },
  });
