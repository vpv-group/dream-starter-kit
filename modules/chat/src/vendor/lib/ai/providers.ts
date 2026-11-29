// KIT ADAPTATION (see VENDOR.md): model ids are Vercel AI Gateway slugs from
// the admin-curated catalog (Modules → AI Chat → Models, defaulting to
// @acme/config — golden rule #5); the stream route resolves the requested id
// against it with resolveModelId. Under Playwright (isTestEnvironment)
// upstream's mock models answer instead, so the chat runs end to end without
// an AI Gateway key.

import type { JSONObject } from "@ai-sdk/provider";
import type { LanguageModel } from "ai";
import {
  customProvider,
  defaultSettingsMiddleware,
  gateway,
  wrapLanguageModel,
} from "ai";

import { ROUTING_AI_MODEL } from "@acme/config";

import type * as MockModelsModule from "./models.mock";
import { isTestEnvironment } from "../constants";
import { DEFAULT_CHAT_MODEL } from "./models";

type MockModels = typeof MockModelsModule;

const testProvider = isTestEnvironment
  ? (() => {
      // Loaded lazily so the mocks never enter a non-test bundle path.
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const mocks = require("./models.mock") as MockModels;
      return customProvider({
        languageModels: {
          "chat-model": mocks.chatModel,
          "title-model": mocks.titleModel,
        },
      });
    })()
  : null;

/**
 * The model to use for a requested id: the id itself when it's in `allowed`
 * (the catalog), else `fallback` (the catalog's default).
 */
export function resolveModelId(
  modelId: string | null | undefined,
  allowed: readonly string[],
  fallback: string = DEFAULT_CHAT_MODEL,
): string {
  return modelId && allowed.includes(modelId) ? modelId : fallback;
}

/**
 * The AI Gateway privacy options from Modules → AI Chat → Privacy
 * (`disallowPromptTraining`, `zeroDataRetention`). They're site-wide, so the
 * server sets them whenever it loads the chat settings and every model made
 * here carries them — the chat, titles and the artifact tools alike.
 */
let gatewayPrivacy: JSONObject = {};

export function setGatewayPrivacy(options: JSONObject): void {
  gatewayPrivacy = options;
}

function withPrivacy(model: LanguageModel): LanguageModel {
  if (Object.keys(gatewayPrivacy).length === 0 || typeof model === "string") {
    return model;
  }
  return wrapLanguageModel({
    model,
    middleware: defaultSettingsMiddleware({
      settings: { providerOptions: { gateway: gatewayPrivacy } },
    }),
  });
}

/** A gateway model for an already-resolved slug (see resolveModelId). */
export function getLanguageModel(modelId: string): LanguageModel {
  if (testProvider) {
    return testProvider.languageModel("chat-model");
  }
  return withPrivacy(gateway.languageModel(modelId));
}

export function getTitleModel(): LanguageModel {
  if (testProvider) {
    return testProvider.languageModel("title-model");
  }
  return withPrivacy(gateway.languageModel(ROUTING_AI_MODEL));
}
