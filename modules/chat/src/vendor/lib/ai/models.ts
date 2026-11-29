// KIT ADAPTATION (see VENDOR.md): staff curate the model catalog on Modules →
// AI Chat → Models (served by GET /models); this bundled list from
// @acme/config (CHAT_MODELS / DEFAULT_AI_MODEL, golden rule #5) is its default
// and what the picker shows until the server's list loads. Upstream's
// per-model gatewayOrder/reasoningEffort are dropped.

import { CHAT_MODELS, DEFAULT_AI_MODEL } from "@acme/config";

export const DEFAULT_CHAT_MODEL: string = DEFAULT_AI_MODEL;

export type ModelCapabilities = {
  tools: boolean;
  vision: boolean;
  reasoning: boolean;
};

export type ChatModel = {
  id: string;
  name: string;
  provider: string;
  description: string;
};

export const chatModels: ChatModel[] = CHAT_MODELS.map((m) => ({ ...m }));

export const modelsByProvider = chatModels.reduce(
  (acc, model) => {
    (acc[model.provider] ??= []).push(model);
    return acc;
  },
  {} as Record<string, ChatModel[]>,
);

export type ModelAvailability = "healthy" | "impacted" | "unknown";

type GatewayEndpoint = {
  provider_name?: string;
  status?: number;
  uptime_last_15m?: number;
  uptime_last_1h?: number;
  latency_last_1h?: {
    p50?: number;
    p95?: number;
  };
};

const PROVIDER_IMPACTED_UPTIME_THRESHOLD = 99;
const PROVIDER_IMPACTED_P50_MS = 10_000;
const PROVIDER_IMPACTED_P95_MS = 30_000;

function isEndpointImpacted(endpoint: GatewayEndpoint) {
  return (
    (endpoint.status !== undefined && endpoint.status !== 0) ||
    (endpoint.uptime_last_15m !== undefined &&
      endpoint.uptime_last_15m < PROVIDER_IMPACTED_UPTIME_THRESHOLD) ||
    (endpoint.uptime_last_1h !== undefined &&
      endpoint.uptime_last_1h < PROVIDER_IMPACTED_UPTIME_THRESHOLD) ||
    (endpoint.latency_last_1h?.p50 !== undefined &&
      endpoint.latency_last_1h.p50 > PROVIDER_IMPACTED_P50_MS) ||
    (endpoint.latency_last_1h?.p95 !== undefined &&
      endpoint.latency_last_1h.p95 > PROVIDER_IMPACTED_P95_MS)
  );
}

export async function getModelAvailability(
  modelId: string,
): Promise<ModelAvailability> {
  try {
    const res = await fetch(
      `https://ai-gateway.vercel.sh/v1/models/${modelId}/endpoints`,
      { next: { revalidate: 60 } },
    );
    if (!res.ok) {
      return "unknown";
    }

    const json = await res.json();
    const endpoints = (json.data?.endpoints ?? []) as GatewayEndpoint[];

    if (endpoints.length === 0) {
      return "unknown";
    }

    return endpoints.some(isEndpointImpacted) ? "impacted" : "healthy";
  } catch {
    return "unknown";
  }
}
