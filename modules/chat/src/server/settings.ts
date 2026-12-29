import type { BasePayload } from "payload";

import { CHAT_MODELS, DEFAULT_AI_MODEL } from "@acme/config";
import { getModuleSettings } from "@acme/mod-kit/payload";

import type {
  ChatModelSetting,
  ChatSettings,
  KnowledgeSource,
  PaywallSettings,
} from "../payload/settings";
import { DEFAULT_KNOWLEDGE_SOURCES, settings } from "../payload/settings";
import { setGatewayPrivacy } from "../vendor/lib/ai/providers";

export const DEFAULT_PAYWALL: PaywallSettings = {
  hardEnabled: false,
  hardRequires: "premium",
  softEnabled: true,
  gatedAnswer: "summary",
  meteredEnabled: false,
  meteredLimit: 10,
  meteredPeriod: "month",
  meteredWindowHours: 5,
  meteredWeeklyLimit: 0,
  blockedMessage:
    "You've reached the free limit for the chat. Upgrade to keep chatting.",
  ctaLabel: "Upgrade",
  ctaUrl: "/pricing",
};

/** Settings with every new field filled in (see resolveChatSettings). */
export interface ResolvedChatSettings extends ChatSettings {
  models: ChatModelSetting[];
  defaultModel: string;
  knowledgeSources: KnowledgeSource[];
  paywall: PaywallSettings;
}

const isFilled = (v: unknown) => v !== null && v !== undefined && v !== "";

/**
 * Fill what `getModuleSettings` can't: defaults inside the `paywall` group,
 * and the model / knowledge lists on a site that saved this page before they
 * existed (Payload reads those as empty arrays). An empty model list falls
 * back to the @acme/config catalog; an empty source list to the defaults.
 */
export function resolveChatSettings(raw: ChatSettings): ResolvedChatSettings {
  const models = (raw.models ?? []).filter((m): m is ChatModelSetting =>
    Boolean(m.model && m.name),
  );
  const resolvedModels: ChatModelSetting[] =
    models.length > 0
      ? models
      : CHAT_MODELS.map((m) => ({
          model: m.id,
          name: m.name,
          description: m.description,
        }));
  const defaultModel =
    raw.defaultModel && resolvedModels.some((m) => m.model === raw.defaultModel)
      ? raw.defaultModel
      : (resolvedModels.find((m) => m.model === DEFAULT_AI_MODEL)?.model ??
        resolvedModels[0]?.model ??
        DEFAULT_AI_MODEL);

  const sources = (raw.knowledgeSources ?? []).filter(
    (s): s is KnowledgeSource => Boolean(s.collection),
  );

  const paywall = { ...DEFAULT_PAYWALL } as Record<string, unknown>;
  const saved = raw.paywall as Partial<PaywallSettings> | null | undefined;
  for (const [key, value] of Object.entries(saved ?? {})) {
    if (isFilled(value)) paywall[key] = value;
  }

  return {
    ...raw,
    models: resolvedModels,
    defaultModel,
    knowledgeSources: sources.length > 0 ? sources : DEFAULT_KNOWLEDGE_SOURCES,
    knowledgeEnabled: Boolean(raw.knowledgeEnabled),
    knowledgeMaxPassages: Number(raw.knowledgeMaxPassages) || 6,
    knowledgeMinSimilarity: Number.isFinite(Number(raw.knowledgeMinSimilarity))
      ? Number(raw.knowledgeMinSimilarity)
      : 0.3,
    paywall: paywall as unknown as PaywallSettings,
    disallowPromptTraining: raw.disallowPromptTraining !== false,
    zeroDataRetention: raw.zeroDataRetention === true,
  };
}

/**
 * The chat settings, resolved. Also applies the Privacy tab to every model
 * the providers module hands out from now on.
 */
export async function loadChatSettings(
  payload: BasePayload,
  opts: { req?: unknown } = {},
): Promise<ResolvedChatSettings> {
  const resolved = resolveChatSettings(
    await getModuleSettings<ChatSettings>(payload, settings, opts),
  );
  setGatewayPrivacy(gatewayPrivacyOptions(resolved).gateway);
  return resolved;
}

/** The AI Gateway privacy options for a request (Privacy tab). */
export function gatewayPrivacyOptions(s: ResolvedChatSettings): {
  gateway: { disallowPromptTraining?: true; zeroDataRetention?: true };
} {
  return {
    gateway: {
      ...(s.disallowPromptTraining ? { disallowPromptTraining: true } : {}),
      ...(s.zeroDataRetention ? { zeroDataRetention: true } : {}),
    },
  };
}
