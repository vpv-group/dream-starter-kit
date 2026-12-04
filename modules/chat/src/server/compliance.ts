/**
 * STOP / HELP keywords are a carrier rule for text messaging (TCPA / CTIA),
 * not a chat convention: on Slack, Teams or Discord a person writing "stop" or
 * "cancel" is talking to the assistant, so only SMS channels (`sms-sendblue`,
 * `twilio-sms`, …) treat them as opt-out commands.
 */
export function isSmsChannel(channel: string): boolean {
  return channel.startsWith("sms-") || channel.endsWith("-sms");
}

const STOP_WORDS = new Set(["stop", "unsubscribe", "cancel", "end", "quit"]);
const HELP_WORDS = new Set(["help", "info"]);

export type ComplianceKeyword = "stop" | "help" | "start" | null;

/** The compliance command in a message, or null for an ordinary message. */
export function complianceKeyword(
  channel: string,
  text: string,
): ComplianceKeyword {
  if (!isSmsChannel(channel)) return null;
  const word = text.trim().toLowerCase();
  if (STOP_WORDS.has(word)) return "stop";
  if (HELP_WORDS.has(word)) return "help";
  if (word === "start") return "start";
  return null;
}
