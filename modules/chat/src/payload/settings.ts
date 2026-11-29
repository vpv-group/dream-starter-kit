import {
  AI_MODEL_SELECT_OPTIONS,
  CHAT_CHANNELS,
  CHAT_MODELS,
  DEFAULT_AI_MODEL,
  DEFAULT_TRANSCRIPTION_MODEL,
  ROUTING_AI_MODEL,
} from "@acme/config";
import {
  defineModuleSettings,
  modAdminComponent,
  ROW_LABEL_COMPONENT,
} from "@acme/mod-kit/payload";

import { validateChatModelSlug } from "./gateway-catalog";

/** Knowledge sources a fresh install offers (collections that exist in the kit). */
export const DEFAULT_KNOWLEDGE_SOURCES = [
  { collection: "posts", label: "Posts", urlPattern: "/posts/{slug}" },
  { collection: "events", label: "Events", urlPattern: "/events/{slug}" },
  {
    collection: "locations",
    label: "Locations",
    urlPattern: "/locations/{slug}",
  },
  { collection: "legal", label: "Legal", urlPattern: "/legal/{slug}" },
  { collection: "videos", label: "Videos", urlPattern: "/videos" },
  { collection: "audio", label: "Audio", urlPattern: "/audio" },
];

const PERIOD_OPTIONS = [
  { label: "Day", value: "day" },
  { label: "Week", value: "week" },
  { label: "Month", value: "month" },
  { label: "Year", value: "year" },
  { label: "Lifetime", value: "lifetime" },
];

/**
 * Runtime-tunable chat settings — edited by admins in /admin under the
 * Modules group, read by the server (stream route + bot brain) via
 * getModuleSettings with these defaults applied. Organized as tabs:
 * General · Models · System Prompts · Skills · Routing · Knowledge · Paywall ·
 * Privacy · Transcription · Activity. The default model catalog comes from
 * @acme/config (golden rule #5) and staff curate it here; secrets stay in the
 * zod env schema (golden rule #3).
 */
export const settings = defineModuleSettings({
  slug: "chat",
  name: "AI Chat",
  // Own admin nav group so the settings screen, the Chat Skills collection, and
  // the adapter tabs all cluster under "AI Chat".
  group: "AI Chat",
  fields: [
    {
      type: "tabs",
      tabs: [
        {
          label: "General",
          description: "Conversation basics.",
          fields: [
            {
              name: "maxHistoryMessages",
              type: "number",
              min: 1,
              max: 200,
              defaultValue: 20,
              admin: {
                description:
                  "How many prior messages of a thread are sent to the model.",
              },
            },
          ],
        },
        {
          label: "Models",
          description:
            "The models members can pick in the chat. Any language model the " +
            "Vercel AI Gateway serves works; add it by its slug.",
          fields: [
            {
              name: "modelsHelp",
              type: "ui",
              admin: {
                components: { Field: modAdminComponent("chat", "ModelsHelp") },
              },
            },
            {
              name: "models",
              type: "array",
              labels: { singular: "Model", plural: "Models" },
              minRows: 1,
              defaultValue: CHAT_MODELS.map((m) => ({
                model: m.id,
                name: m.name,
                description: m.description,
              })),
              admin: {
                components: { RowLabel: ROW_LABEL_COMPONENT },
                description:
                  "Shown in this order in the chat's model picker. Removing a " +
                  "model here hides it from members right away.",
              },
              fields: [
                {
                  type: "row",
                  fields: [
                    {
                      name: "model",
                      type: "text",
                      required: true,
                      label: "AI Gateway Slug",
                      validate: (value: unknown) =>
                        validateChatModelSlug(value),
                      admin: {
                        placeholder: "anthropic/claude-sonnet-5.5",
                        width: "50%",
                      },
                    },
                    {
                      name: "name",
                      type: "text",
                      required: true,
                      label: "Name",
                      admin: { placeholder: "Claude Sonnet 5.5", width: "50%" },
                    },
                  ],
                },
                {
                  name: "description",
                  type: "text",
                  admin: { placeholder: "Fast, capable default with tool use" },
                },
              ],
            },
            {
              name: "defaultModel",
              type: "text",
              label: "Default Model",
              defaultValue: DEFAULT_AI_MODEL,
              validate: (
                value: unknown,
                { siblingData }: { siblingData: Record<string, unknown> },
              ) => {
                const rows = (siblingData.models ?? []) as { model?: string }[];
                if (typeof value !== "string" || value === "") {
                  return "Choose the default model's slug.";
                }
                return rows.some((r) => r.model === value)
                  ? true
                  : "The default model must be one of the models above.";
              },
              admin: {
                description:
                  "Slug of the model new chats start with (and the mobile app " +
                  "uses). Must be one of the models above.",
              },
            },
          ],
        },
        {
          label: "System Prompts",
          description:
            "The always-applied base prompt, plus optional channel-scoped " +
            "sub-prompts appended for matching channels.",
          fields: [
            {
              name: "universalPrompt",
              type: "textarea",
              defaultValue:
                "You are a concise, friendly assistant inside the Dream app.",
              admin: {
                description:
                  "Applied to every conversation across every channel.",
              },
            },
            {
              name: "channelPrompts",
              type: "array",
              labels: {
                singular: "Channel sub-prompt",
                plural: "Channel sub-prompts",
              },
              admin: {
                description:
                  "Appended to the universal prompt only on the selected " +
                  "channels. Leave channels empty to apply everywhere.",
              },
              fields: [
                { name: "label", type: "text" },
                {
                  name: "channels",
                  type: "select",
                  hasMany: true,
                  options: CHAT_CHANNELS.map((c) => ({ label: c, value: c })),
                },
                { name: "prompt", type: "textarea", required: true },
              ],
            },
          ],
        },
        {
          label: "Skills",
          description:
            "Routable personas live in the Chat Skills collection; this " +
            "toggle turns skill routing on or off.",
          fields: [
            {
              name: "skillsLink",
              type: "ui",
              admin: {
                components: { Field: modAdminComponent("chat", "SkillsLink") },
              },
            },
            {
              name: "skillsFeatureEnabled",
              type: "checkbox",
              defaultValue: false,
              label: "Enable skill routing",
              admin: {
                description:
                  "When on, each message is routed to a matching skill " +
                  "persona from the Chat Skills list.",
              },
            },
          ],
        },
        {
          label: "Routing",
          description: "How the bot brain selects a skill per message.",
          fields: [
            {
              name: "keywordThreshold",
              type: "number",
              defaultValue: 0.6,
              admin: {
                description:
                  "Minimum keyword score to route to a skill before the LLM " +
                  "fallback is considered.",
              },
            },
            {
              name: "useLlmFallback",
              type: "checkbox",
              defaultValue: true,
              admin: {
                description:
                  "When keyword routing is inconclusive, ask a small model " +
                  "to classify among the top candidates.",
              },
            },
            {
              name: "llmFallbackModel",
              type: "select",
              defaultValue: ROUTING_AI_MODEL,
              options: [...AI_MODEL_SELECT_OPTIONS],
            },
            {
              name: "stickinessTurns",
              type: "number",
              defaultValue: 2,
              admin: {
                description:
                  "Turns an active skill stays selected before re-routing.",
              },
            },
          ],
        },
        {
          label: "Knowledge",
          description:
            "Let the chat answer from your CMS content. Published items are " +
            "indexed in the background (semantic search, pgvector) and every " +
            "answer respects each item's Access Level.",
          fields: [
            {
              name: "knowledgeStatus",
              type: "ui",
              admin: {
                components: {
                  Field: modAdminComponent("chat", "KnowledgeStatus"),
                },
              },
            },
            {
              name: "knowledgeEnabled",
              type: "checkbox",
              defaultValue: false,
              label: "Answer from site content",
              admin: {
                description:
                  "Indexes the collections below every 5 minutes and adds the " +
                  "best-matching passages to each answer, with links. " +
                  "Embeddings go through the AI Gateway (a small cost per " +
                  "indexed passage and per message).",
              },
            },
            {
              name: "knowledgeSources",
              type: "array",
              labels: { singular: "Collection", plural: "Collections" },
              defaultValue: DEFAULT_KNOWLEDGE_SOURCES,
              admin: {
                components: { RowLabel: ROW_LABEL_COMPONENT },
                description:
                  "Which collections the chat may answer from. Each item's " +
                  "Access Level (Public, Members, Premium) decides who gets a " +
                  "full answer; see the Paywall tab for everyone else.",
              },
              fields: [
                {
                  type: "row",
                  fields: [
                    {
                      name: "collection",
                      type: "text",
                      required: true,
                      label: "Collection Slug",
                      admin: { placeholder: "posts", width: "34%" },
                    },
                    {
                      name: "label",
                      type: "text",
                      admin: { placeholder: "Posts", width: "33%" },
                    },
                    {
                      name: "urlPattern",
                      type: "text",
                      label: "Page URL",
                      admin: {
                        placeholder: "/posts/{slug}",
                        width: "33%",
                        description:
                          "Where an item is read. {slug} and {id} are filled in.",
                      },
                    },
                  ],
                },
              ],
            },
            {
              type: "row",
              fields: [
                {
                  name: "knowledgeMaxPassages",
                  type: "number",
                  label: "Passages per Answer",
                  defaultValue: 6,
                  min: 1,
                  max: 20,
                  admin: { width: "50%" },
                },
                {
                  name: "knowledgeMinSimilarity",
                  type: "number",
                  label: "Minimum Match (0–1)",
                  defaultValue: 0.3,
                  min: 0,
                  max: 1,
                  admin: {
                    width: "50%",
                    step: 0.05,
                    description:
                      "Raise it if answers cite loosely related content.",
                  },
                },
              ],
            },
          ],
        },
        {
          label: "Paywall",
          description:
            "Turn on one or more paywalls. Members with a paid plan are never " +
            "limited.",
          fields: [
            {
              name: "paywall",
              type: "group",
              label: false,
              fields: [
                {
                  name: "hardEnabled",
                  type: "checkbox",
                  defaultValue: false,
                  label: "Hard paywall",
                  admin: {
                    description:
                      "The chat only works for people who meet the requirement " +
                      "below (combine with Metered to allow a free trial first).",
                  },
                },
                {
                  name: "hardRequires",
                  type: "select",
                  defaultValue: "premium",
                  label: "Requires",
                  options: [
                    { label: "A paid plan", value: "premium" },
                    { label: "A registered account", value: "members" },
                  ],
                  admin: {
                    condition: (_data, siblingData) =>
                      Boolean(siblingData.hardEnabled),
                    description:
                      "The chat is already for signed-in members only, so " +
                      "“registered account” only changes something once " +
                      "guests can chat.",
                  },
                },
                {
                  name: "softEnabled",
                  type: "checkbox",
                  defaultValue: true,
                  label: "Soft paywall",
                  admin: {
                    description:
                      "Free content is answered in full. Content above the " +
                      "member's access level is answered as set below, with a " +
                      "link to unlock it. Off: that content is never used.",
                  },
                },
                {
                  name: "gatedAnswer",
                  type: "select",
                  defaultValue: "summary",
                  label: "Locked Content Is Answered With",
                  options: [
                    {
                      label: "A short summary, then the unlock link",
                      value: "summary",
                    },
                    {
                      label: "Its title only, then the unlock link",
                      value: "title",
                    },
                  ],
                  admin: {
                    condition: (_data, siblingData) =>
                      Boolean(siblingData.softEnabled),
                  },
                },
                {
                  name: "meteredEnabled",
                  type: "checkbox",
                  defaultValue: false,
                  label: "Metered paywall",
                  admin: {
                    description:
                      "Members without a paid plan get a number of free " +
                      "messages per period.",
                  },
                },
                {
                  type: "row",
                  admin: {
                    condition: (_data, siblingData) =>
                      Boolean(siblingData.meteredEnabled),
                  },
                  fields: [
                    {
                      name: "meteredLimit",
                      type: "number",
                      label: "Free Messages",
                      defaultValue: 10,
                      min: 0,
                      admin: { width: "50%" },
                    },
                    {
                      name: "meteredPeriod",
                      type: "select",
                      label: "Per",
                      defaultValue: "month",
                      options: PERIOD_OPTIONS,
                      admin: { width: "50%" },
                    },
                  ],
                },
                {
                  name: "blockedMessage",
                  type: "textarea",
                  label: "Message When Blocked",
                  defaultValue:
                    "You've reached the free limit for the chat. Upgrade to keep chatting.",
                },
                {
                  type: "row",
                  fields: [
                    {
                      name: "ctaLabel",
                      type: "text",
                      label: "Upgrade Button",
                      defaultValue: "Upgrade",
                      admin: { width: "50%" },
                    },
                    {
                      name: "ctaUrl",
                      type: "text",
                      label: "Upgrade Link",
                      defaultValue: "/pricing",
                      admin: {
                        width: "50%",
                        description:
                          "Where the button goes. Locked content links to its " +
                          "own page, which shows the paywall.",
                      },
                    },
                  ],
                },
              ],
            },
          ],
        },
        {
          label: "Privacy",
          description:
            "How the AI Gateway routes chat requests. Vercel itself keeps no " +
            "prompts or responses; these options limit which providers may.",
          fields: [
            {
              name: "privacyHelp",
              type: "ui",
              admin: {
                components: { Field: modAdminComponent("chat", "PrivacyHelp") },
              },
            },
            {
              name: "disallowPromptTraining",
              type: "checkbox",
              defaultValue: true,
              label: "Never let providers train on chats",
              admin: {
                description:
                  "Routes only to providers that don't train on prompts " +
                  "(AI Gateway disallowPromptTraining; free on every plan). A " +
                  "model with no such provider fails instead.",
              },
            },
            {
              name: "zeroDataRetention",
              type: "checkbox",
              defaultValue: false,
              label: "Zero data retention",
              admin: {
                description:
                  "Routes only to providers that keep nothing (AI Gateway " +
                  "zeroDataRetention). Needs a Vercel Pro or Enterprise plan " +
                  "or purchased AI Gateway credits; otherwise chats fail with " +
                  "a permission error.",
              },
            },
          ],
        },
        {
          label: "Transcription",
          description: "Voice-message transcription for the chat input.",
          fields: [
            {
              name: "transcriptionEnabled",
              type: "checkbox",
              defaultValue: false,
              label: "Enable voice input",
            },
            {
              name: "transcriptionModel",
              type: "text",
              defaultValue: DEFAULT_TRANSCRIPTION_MODEL,
              admin: {
                description:
                  'A "provider/model" id. Only openai/* is wired up ' +
                  "(needs OPENAI_API_KEY).",
              },
            },
            {
              name: "maxAudioMB",
              type: "number",
              defaultValue: 25,
              admin: { description: "Max upload size for a voice clip." },
            },
          ],
        },
        {
          label: "Activity",
          description:
            "How the paywall is doing over the last 30 days, to tune the " +
            "settings above.",
          fields: [
            {
              name: "paywallActivity",
              type: "ui",
              admin: {
                components: {
                  Field: modAdminComponent("chat", "PaywallActivity"),
                },
              },
            },
          ],
        },
      ],
    },
  ],
});

export interface ChannelPrompt {
  label?: string | null;
  channels?: string[] | null;
  prompt: string;
}

export interface ChatModelSetting {
  model: string;
  name: string;
  description?: string | null;
}

export interface KnowledgeSource {
  collection: string;
  label?: string | null;
  urlPattern?: string | null;
}

export type MeteredPeriod = "day" | "week" | "month" | "year" | "lifetime";

export interface PaywallSettings {
  hardEnabled: boolean;
  hardRequires: "premium" | "members";
  softEnabled: boolean;
  gatedAnswer: "summary" | "title";
  meteredEnabled: boolean;
  meteredLimit: number;
  meteredPeriod: MeteredPeriod;
  blockedMessage: string;
  ctaLabel: string;
  ctaUrl: string;
}

export interface ChatSettings extends Record<string, unknown> {
  maxHistoryMessages: number;
  models?: ChatModelSetting[] | null;
  defaultModel?: string | null;
  knowledgeEnabled: boolean;
  knowledgeSources?: KnowledgeSource[] | null;
  knowledgeMaxPassages: number;
  knowledgeMinSimilarity: number;
  paywall: PaywallSettings;
  disallowPromptTraining: boolean;
  zeroDataRetention: boolean;
  universalPrompt: string;
  channelPrompts?: ChannelPrompt[] | null;
  skillsFeatureEnabled: boolean;
  keywordThreshold: number;
  useLlmFallback: boolean;
  llmFallbackModel: string;
  stickinessTurns: number;
  transcriptionEnabled: boolean;
  transcriptionModel: string;
  maxAudioMB: number;
}
