import type { Field } from "payload";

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

import { DEFAULT_WELCOME } from "../welcome";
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
  { label: "Rolling Hours", value: "rolling" },
];

/**
 * Runtime-tunable chat settings — edited by admins on Modules → AI Chat →
 * Settings, read by the server (stream route, channels, indexer) through
 * src/server/settings.ts, which fills defaults. Tabs: Models · System
 * Prompts · Skills · Knowledge · Paywall · Privacy · Transcription ·
 * Activity. Tabs, rows and collapsibles are presentational only: moving a
 * field between them changes no stored data.
 *
 * The default model catalog comes from @acme/config (golden rule #5) and
 * staff curate it here; secrets stay in the zod env schema (golden rule #3).
 * Links and live data use the module's admin components (src/admin), placed
 * with modAdminComponent; help text uses Payload's `Description` slot.
 */
const paywallSection = (label: string, fields: Field[]): Field => ({
  type: "collapsible",
  label,
  admin: { initCollapsed: false },
  fields,
});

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
          label: "Models",
          description:
            "The models members can pick in the chat, and how much of a " +
            "conversation they see.",
          fields: [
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
                components: {
                  RowLabel: ROW_LABEL_COMPONENT,
                  Description: modAdminComponent("chat", "ModelsDescription"),
                },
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
                  label: "Description",
                  admin: { placeholder: "Fast, capable default with tool use" },
                },
              ],
            },
            {
              type: "row",
              fields: [
                {
                  name: "defaultModel",
                  type: "text",
                  label: "Default Model",
                  defaultValue: DEFAULT_AI_MODEL,
                  validate: (
                    value: unknown,
                    { siblingData }: { siblingData: Record<string, unknown> },
                  ) => {
                    const rows = (siblingData.models ?? []) as {
                      model?: string;
                    }[];
                    if (typeof value !== "string" || value === "") {
                      return "Choose the default model's slug.";
                    }
                    return rows.some((r) => r.model === value)
                      ? true
                      : "The default model must be one of the models above.";
                  },
                  admin: {
                    width: "50%",
                    description:
                      "Slug of the model new chats start with (and the " +
                      "mobile app uses). One of the models above.",
                  },
                },
                {
                  name: "maxHistoryMessages",
                  type: "number",
                  label: "History Length",
                  min: 1,
                  max: 200,
                  defaultValue: 20,
                  admin: {
                    width: "50%",
                    description:
                      "Earlier messages of a conversation sent with each one.",
                  },
                },
              ],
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
              label: "Universal Prompt",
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
              label: "Channel Sub-Prompts",
              labels: {
                singular: "Channel Sub-Prompt",
                plural: "Channel Sub-Prompts",
              },
              admin: {
                components: { RowLabel: ROW_LABEL_COMPONENT },
                description:
                  "Appended to the universal prompt only on the selected " +
                  "channels. Leave channels empty to apply everywhere.",
              },
              fields: [
                { name: "label", type: "text", label: "Label" },
                {
                  name: "channels",
                  type: "select",
                  label: "Channels",
                  hasMany: true,
                  options: CHAT_CHANNELS.map((c) => ({ label: c, value: c })),
                },
                {
                  name: "prompt",
                  type: "textarea",
                  label: "Prompt",
                  required: true,
                },
              ],
            },
          ],
        },
        {
          label: "Welcome",
          description:
            "What a member sees on an empty chat at /a/chat, before their " +
            "first message.",
          fields: [
            {
              name: "welcomeTitle",
              type: "text",
              label: "Title",
              defaultValue: DEFAULT_WELCOME.title,
              maxLength: 80,
            },
            {
              name: "welcomeText",
              type: "text",
              label: "Text",
              defaultValue: DEFAULT_WELCOME.text,
              maxLength: 160,
            },
            {
              name: "welcomeSuggestions",
              type: "textarea",
              label: "Suggested Questions",
              admin: {
                description:
                  "One per line, up to 4. A member taps one to send it. " +
                  "Leave empty to show none.",
              },
            },
          ],
        },
        {
          label: "Skills",
          description:
            "Skills are personas the chat switches to when a message matches " +
            "them. Write them in the Skills tab at the top of this page.",
          fields: [
            {
              name: "skillsFeatureEnabled",
              type: "checkbox",
              defaultValue: false,
              label: "Enable Skill Routing",
              admin: {
                description:
                  "Route each message to the best-matching skill persona.",
              },
            },
            {
              type: "collapsible",
              label: "Routing",
              admin: { initCollapsed: false },
              fields: [
                {
                  type: "row",
                  fields: [
                    {
                      name: "keywordThreshold",
                      type: "number",
                      label: "Keyword Threshold",
                      defaultValue: 0.6,
                      admin: {
                        width: "50%",
                        step: 0.05,
                        description:
                          "Minimum keyword score to pick a skill before " +
                          "asking the routing model.",
                      },
                    },
                    {
                      name: "stickinessTurns",
                      type: "number",
                      label: "Stickiness",
                      defaultValue: 2,
                      admin: {
                        width: "50%",
                        description:
                          "Messages a skill stays selected before re-routing.",
                      },
                    },
                  ],
                },
                {
                  name: "useLlmFallback",
                  type: "checkbox",
                  label: "Ask a Model When Keywords Are Inconclusive",
                  defaultValue: true,
                  admin: {
                    description:
                      "A small model picks among the top candidates.",
                  },
                },
                {
                  name: "llmFallbackModel",
                  type: "select",
                  label: "Routing Model",
                  defaultValue: ROUTING_AI_MODEL,
                  options: [...AI_MODEL_SELECT_OPTIONS],
                  admin: {
                    condition: (_data, siblingData) =>
                      Boolean(siblingData.useLlmFallback),
                  },
                },
              ],
            },
          ],
        },
        {
          label: "Knowledge",
          description:
            "Let the chat answer from your CMS content. Published items are " +
            "indexed in the background and every answer respects each item's " +
            "Access Level.",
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
              label: "Answer From Site Content",
              admin: {
                description:
                  "Indexes the collections below every 5 minutes and adds " +
                  "the best-matching passages to each answer, with links. " +
                  "Embeddings go through the AI Gateway (a small cost per " +
                  "indexed passage and per message).",
              },
            },
            {
              name: "knowledgeSources",
              type: "array",
              label: "Collections",
              labels: { singular: "Collection", plural: "Collections" },
              defaultValue: DEFAULT_KNOWLEDGE_SOURCES,
              admin: {
                components: { RowLabel: ROW_LABEL_COMPONENT },
                description:
                  "Which collections the chat may answer from, and the page " +
                  "each item is read on ({slug} and {id} are filled in). Each " +
                  "item's Access Level (Public, Members, Premium) decides who " +
                  "gets a full answer; see the Paywall tab for everyone else.",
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
                      admin: { placeholder: "posts", width: "33%" },
                    },
                    {
                      name: "label",
                      type: "text",
                      label: "Label",
                      admin: { placeholder: "Posts", width: "33%" },
                    },
                    {
                      name: "urlPattern",
                      type: "text",
                      label: "Page URL",
                      admin: { placeholder: "/posts/{slug}", width: "34%" },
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
                  admin: {
                    width: "50%",
                    description: "How many matching passages the model gets.",
                  },
                },
                {
                  name: "knowledgeMinSimilarity",
                  type: "number",
                  label: "Minimum Match",
                  defaultValue: 0.3,
                  min: 0,
                  max: 1,
                  admin: {
                    width: "50%",
                    step: 0.05,
                    description:
                      "0 to 1. Raise it if answers cite loosely related content.",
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
              admin: { hideGutter: true },
              fields: [
                paywallSection("Hard Paywall", [
                  {
                    name: "hardEnabled",
                    type: "checkbox",
                    defaultValue: false,
                    label: "Enabled",
                    admin: {
                      description:
                        "The chat only works for people who meet the " +
                        "requirement. With the metered paywall on too, they " +
                        "get its free messages first.",
                    },
                  },
                  {
                    name: "hardRequires",
                    type: "select",
                    defaultValue: "premium",
                    label: "Requires",
                    options: [
                      { label: "A Paid Plan", value: "premium" },
                      { label: "A Registered Account", value: "members" },
                    ],
                    admin: {
                      condition: (_data, siblingData) =>
                        Boolean(siblingData.hardEnabled),
                      description:
                        "The chat is already for signed-in members only, so " +
                        "“A Registered Account” only matters once guests " +
                        "can chat.",
                    },
                  },
                ]),
                paywallSection("Soft Paywall", [
                  {
                    name: "softEnabled",
                    type: "checkbox",
                    defaultValue: true,
                    label: "Enabled",
                    admin: {
                      description:
                        "Free content is answered in full. Content above the " +
                        "member's access level is answered as set below, " +
                        "with a link to unlock it. Off: that content is never " +
                        "used.",
                    },
                  },
                  {
                    name: "gatedAnswer",
                    type: "select",
                    defaultValue: "summary",
                    label: "Locked Content Is Answered With",
                    options: [
                      {
                        label: "A Short Summary and the Unlock Link",
                        value: "summary",
                      },
                      {
                        label: "Its Title and the Unlock Link",
                        value: "title",
                      },
                    ],
                    admin: {
                      condition: (_data, siblingData) =>
                        Boolean(siblingData.softEnabled),
                    },
                  },
                ]),
                paywallSection("Metered Paywall", [
                  {
                    name: "meteredEnabled",
                    type: "checkbox",
                    defaultValue: false,
                    label: "Enabled",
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
                        admin: {
                          width: "50%",
                          description:
                            "Day to Year follow the calendar (UTC). Rolling " +
                            "Hours frees each message up a set number of " +
                            "hours after it was sent.",
                        },
                      },
                    ],
                  },
                  {
                    type: "row",
                    admin: {
                      condition: (_data, siblingData) =>
                        Boolean(siblingData.meteredEnabled) &&
                        siblingData.meteredPeriod === "rolling",
                    },
                    fields: [
                      {
                        name: "meteredWindowHours",
                        type: "number",
                        label: "Window (hours)",
                        defaultValue: 5,
                        min: 1,
                        max: 168,
                        admin: {
                          width: "50%",
                          description:
                            "Each message counts for this many hours.",
                        },
                      },
                      {
                        name: "meteredWeeklyLimit",
                        type: "number",
                        label: "Free Messages per 7 Days",
                        defaultValue: 0,
                        min: 0,
                        admin: {
                          width: "50%",
                          description:
                            "A second cap over any 7 days. 0 means no " +
                            "weekly cap.",
                        },
                      },
                    ],
                  },
                ]),
                paywallSection("When a Member Is Blocked", [
                  {
                    name: "blockedMessage",
                    type: "textarea",
                    label: "Message",
                    defaultValue:
                      "You've reached the free limit for the chat. Upgrade to keep chatting.",
                  },
                  {
                    type: "row",
                    fields: [
                      {
                        name: "ctaLabel",
                        type: "text",
                        label: "Button Label",
                        defaultValue: "Upgrade",
                        admin: { width: "50%" },
                      },
                      {
                        name: "ctaUrl",
                        type: "text",
                        label: "Button Link",
                        defaultValue: "/pricing",
                        admin: {
                          width: "50%",
                          description:
                            "Locked content links to its own page instead, " +
                            "which shows the paywall.",
                        },
                      },
                    ],
                  },
                ]),
              ],
            },
          ],
        },
        {
          label: "Privacy",
          description:
            "Which AI providers the AI Gateway may send chats to. The gateway " +
            "itself keeps no prompts or responses. Applies to every chat " +
            "message, title, document and the content index.",
          fields: [
            {
              name: "disallowPromptTraining",
              type: "checkbox",
              defaultValue: true,
              label: "Never Let Providers Train on Chats",
              admin: {
                components: {
                  Description: modAdminComponent(
                    "chat",
                    "NoTrainingDescription",
                  ),
                },
              },
            },
            {
              name: "zeroDataRetention",
              type: "checkbox",
              defaultValue: false,
              label: "Zero Data Retention",
              admin: {
                components: {
                  Description: modAdminComponent("chat", "ZdrDescription"),
                },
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
              label: "Enable Voice Input",
            },
            {
              type: "row",
              fields: [
                {
                  name: "transcriptionModel",
                  type: "text",
                  label: "Transcription Model",
                  defaultValue: DEFAULT_TRANSCRIPTION_MODEL,
                  admin: {
                    width: "50%",
                    description:
                      'A "provider/model" id. Only openai/* is wired up ' +
                      "(needs OPENAI_API_KEY).",
                  },
                },
                {
                  name: "maxAudioMB",
                  type: "number",
                  label: "Max Clip Size (MB)",
                  defaultValue: 25,
                  admin: { width: "50%" },
                },
              ],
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

export type MeteredPeriod =
  "day" | "week" | "month" | "year" | "lifetime" | "rolling";

export interface PaywallSettings {
  hardEnabled: boolean;
  hardRequires: "premium" | "members";
  softEnabled: boolean;
  gatedAnswer: "summary" | "title";
  meteredEnabled: boolean;
  meteredLimit: number;
  meteredPeriod: MeteredPeriod;
  /** Rolling Hours: how long each message counts. */
  meteredWindowHours: number;
  /** Rolling Hours: a second cap over any 7 days; 0 means none. */
  meteredWeeklyLimit: number;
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
  welcomeTitle?: string | null;
  welcomeText?: string | null;
  welcomeSuggestions?: string | null;
  transcriptionEnabled: boolean;
  transcriptionModel: string;
  maxAudioMB: number;
}
