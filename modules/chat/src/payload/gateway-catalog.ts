/**
 * Vercel AI Gateway's public model list (https://ai-gateway.vercel.sh/v1/models,
 * no key needed — docs: vercel.com/docs/ai-gateway/sdks-and-apis/rest-api).
 * Used to check the model slugs staff add on Modules → AI Chat → Models and to
 * label each model's capabilities in the chat's model picker.
 *
 * Cached in memory for an hour. Any failure (offline, gateway down) returns
 * null and callers accept the slug rather than block a save.
 */

export const GATEWAY_MODELS_URL = "https://ai-gateway.vercel.sh/v1/models";
/** Where staff browse model slugs. */
export const GATEWAY_CATALOG_PAGE = "https://vercel.com/ai-gateway/models";
/** How model slugs and providers work. */
export const GATEWAY_MODELS_DOCS =
  "https://vercel.com/docs/ai-gateway/models-and-providers";

export interface GatewayModelInfo {
  id: string;
  name: string;
  type: string;
  tags: string[];
}

const TTL_MS = 60 * 60 * 1000;
let cache: { at: number; models: Map<string, GatewayModelInfo> } | null = null;

export async function getGatewayCatalog(): Promise<Map<
  string,
  GatewayModelInfo
> | null> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.models;
  try {
    const res = await fetch(GATEWAY_MODELS_URL, {
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      data?: { id: string; name?: string; type?: string; tags?: string[] }[];
    };
    const models = new Map<string, GatewayModelInfo>();
    for (const m of json.data ?? []) {
      models.set(m.id, {
        id: m.id,
        name: m.name ?? m.id,
        type: m.type ?? "language",
        tags: m.tags ?? [],
      });
    }
    cache = { at: Date.now(), models };
    return models;
  } catch {
    return null;
  }
}

/** `provider/model`, lower-case, the gateway's slug shape. */
export const MODEL_SLUG_RE = /^[a-z0-9][a-z0-9-]*\/[a-z0-9][a-z0-9.\-_:]*$/;

/**
 * Payload `validate` for a chat model slug: the right shape, and (when the
 * catalog can be read) a language model the gateway serves.
 */
export async function validateChatModelSlug(
  value: unknown,
): Promise<true | string> {
  if (typeof value !== "string" || value.trim() === "") {
    return "Enter a model slug such as anthropic/claude-sonnet-5.5.";
  }
  if (!MODEL_SLUG_RE.test(value)) {
    return 'Use the AI Gateway slug format "provider/model", e.g. anthropic/claude-sonnet-5.5.';
  }
  const catalog = await getGatewayCatalog();
  if (!catalog) return true;
  const model = catalog.get(value);
  if (!model) {
    return `The AI Gateway doesn't serve "${value}". Copy a slug from ${GATEWAY_CATALOG_PAGE}.`;
  }
  if (model.type !== "language") {
    return `"${value}" is a ${model.type} model; the chat needs a language model.`;
  }
  return true;
}
