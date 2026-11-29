// KIT ADAPTATION (see VENDOR.md): the title model comes from @acme/config
// (ROUTING_AI_MODEL via getTitleModel); upstream's gateway order is dropped.
import "server-only";

import type { UIMessage } from "ai";
import { generateText } from "ai";

import { getTextFromMessage } from "../utils";
import { titlePrompt } from "./prompts";
import { getTitleModel } from "./providers";

const MAX_TITLE_PROMPT_LENGTH = 2000;

export async function generateTitleFromUserMessage({
  message,
}: {
  message: UIMessage;
}) {
  const { text } = await generateText({
    instructions: titlePrompt,
    model: getTitleModel(),
    prompt: getTextFromMessage(message).slice(0, MAX_TITLE_PROMPT_LENGTH),
  });
  return text
    .replace(/^[#*"\s]+/, "")
    .replace(/["]+$/, "")
    .trim();
}
