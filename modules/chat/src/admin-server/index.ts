import "server-only";

import type {
  AttentionProvider,
  HomeCardProvider,
  HomeStat,
  HomeStatsProvider,
  SetupStepProvider,
} from "@acme/mod-kit/admin";
import { isAiGatewayConfigured } from "@acme/config";

import { getServiceClient } from "../server/channel";

/**
 * AI Chat's server-only additions to the /admin (manifest `admin.*`): an
 * alert and a setup step while no AI Gateway key is set, and the week's
 * conversation count for its tile and card on Home.
 *
 * Conversations live in Supabase under RLS (each member reads their own), so
 * the count across everyone uses the service-role client, server-only
 * (golden rule #2), and returns a number, never a row.
 */
const SETTINGS_PATH = "/module-settings/chat";
const AI_SETTINGS_PATH = "/globals/image-generation-settings";

/** Conversations with a message in the last 7 days. Null when it can't be read. */
async function conversationsThisWeek(): Promise<number | null> {
  const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const { count, error } = await getServiceClient()
    .from("mod_chat_threads")
    .select("id", { count: "exact", head: true })
    .gte("updated_at", weekAgo);
  return error ? null : (count ?? 0);
}

export const attention: AttentionProvider = () =>
  Promise.resolve(
    isAiGatewayConfigured()
      ? []
      : [
          {
            id: "gateway-missing",
            severity: "warning" as const,
            title: "AI Chat has no AI Gateway key",
            description:
              "Members who open Chat get an error until AI_GATEWAY_API_KEY is set for this site.",
            href: SETTINGS_PATH,
            actionLabel: "Review",
          },
        ],
  );

export const setupSteps: SetupStepProvider = () =>
  Promise.resolve([
    {
      id: "gateway-key",
      title: "Add an AI Gateway key",
      done: isAiGatewayConfigured(),
      href: AI_SETTINGS_PATH,
      actionLabel: "Add",
      order: 70,
    },
  ]);

export const homeStats: HomeStatsProvider = async () => {
  const conversations = await conversationsThisWeek();
  const stats: Record<string, HomeStat> = {};
  if (conversations !== null) {
    stats.conversations = {
      value: conversations.toLocaleString("en-US"),
      note: "This week",
    };
  }
  return stats;
};

export const homeCard: HomeCardProvider = async () => {
  const conversations = await conversationsThisWeek();
  return {
    lines: [
      ...(conversations === null
        ? []
        : [
            {
              text: `${conversations.toLocaleString("en-US")} ${conversations === 1 ? "conversation" : "conversations"} this week`,
            },
          ]),
      isAiGatewayConfigured()
        ? { text: "AI Gateway key set", tone: "success" as const }
        : { text: "No AI Gateway key", tone: "warning" as const },
    ],
    href: SETTINGS_PATH,
    actionLabel: "AI Chat Settings",
  };
};
