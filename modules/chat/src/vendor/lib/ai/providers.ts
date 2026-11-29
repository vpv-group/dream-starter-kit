// KIT ADAPTATION (see VENDOR.md): model ids are Vercel AI Gateway slugs from
// the @acme/config catalog (golden rule #5); unknown ids fall back to the
// default. Under Playwright (isTestEnvironment) upstream's mock models answer
// instead, so the chat runs end to end without an AI Gateway key.

import type { LanguageModel } from "ai";
import { customProvider, gateway } from "ai";

import { ROUTING_AI_MODEL } from "@acme/config";

import type * as MockModelsModule from "./models.mock";
import { isTestEnvironment } from "../constants";
import { allowedModelIds, DEFAULT_CHAT_MODEL } from "./models";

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

/** Gateway slug for a requested model id (falls back to the default). */
export function resolveModelId(modelId: string): string {
  return allowedModelIds.has(modelId) ? modelId : DEFAULT_CHAT_MODEL;
}

export function getLanguageModel(modelId: string): LanguageModel {
  if (testProvider) {
    return testProvider.languageModel("chat-model");
  }
  return gateway.languageModel(resolveModelId(modelId));
}

export function getTitleModel(): LanguageModel {
  if (testProvider) {
    return testProvider.languageModel("title-model");
  }
  return gateway.languageModel(ROUTING_AI_MODEL);
}
