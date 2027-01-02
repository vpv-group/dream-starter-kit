/**
 * What a saved or streaming message is made of, as the native chat draws it.
 * The web chat reads the AI SDK's parts in its own components; this turns the
 * same parts into a short list of things to show. Pure, so it is unit-tested.
 */

export type DocumentKind = "text" | "code" | "sheet" | "image";

/** Where a change another module's tool asked for stands. */
export type ApprovalState = "ask" | "running" | "done" | "failed" | "declined";

export type MessageItem =
  | { type: "text"; key: string; text: string }
  | { type: "photo"; key: string; url: string; name: string }
  | { type: "weather"; key: string; weather: Weather }
  | {
      type: "document";
      key: string;
      action: "create" | "update" | "edit";
      /** Unknown until a new document's first version is saved. */
      id: string | null;
      title: string;
      kind: DocumentKind | null;
      working: boolean;
      error: string | null;
    }
  | {
      type: "suggestions";
      key: string;
      id: string | null;
      title: string;
      kind: DocumentKind | null;
      working: boolean;
      error: string | null;
    }
  | {
      type: "approval";
      key: string;
      approvalId: string;
      name: string;
      input: Record<string, unknown>;
      state: ApprovalState;
      error: string | null;
    };

/** The part of Open-Meteo's answer the weather card shows. */
export interface Weather {
  cityName?: string;
  current: { time: string; temperature_2m: number };
  current_units: { temperature_2m: string };
  hourly: { time: string[]; temperature_2m: number[] };
  daily: { sunrise: string[]; sunset: string[] };
}

type Loose = Record<string, unknown>;

const isObject = (value: unknown): value is Loose =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const str = (value: unknown): string =>
  typeof value === "string" ? value : "";

const KINDS = new Set(["text", "code", "sheet", "image"]);
const toKind = (value: unknown): DocumentKind | null =>
  KINDS.has(str(value)) ? (value as DocumentKind) : null;

function isWeather(value: unknown): value is Weather {
  return (
    isObject(value) &&
    isObject(value.current) &&
    typeof value.current.temperature_2m === "number" &&
    isObject(value.current_units) &&
    isObject(value.hourly) &&
    Array.isArray(value.hourly.time) &&
    Array.isArray(value.hourly.temperature_2m) &&
    isObject(value.daily)
  );
}

const DOCUMENT_TOOLS = {
  "tool-createDocument": "create",
  "tool-updateDocument": "update",
  "tool-editDocument": "edit",
} as const;

const isDocumentTool = (type: string): type is keyof typeof DOCUMENT_TOOLS =>
  type in DOCUMENT_TOOLS;

/**
 * The things to draw for one message. Tools that only read stay quiet, as on
 * the web; `live` is whether this message is still being written, because a
 * tool call that was cut off keeps its "running" state for good.
 */
export function messageItems(
  parts: readonly unknown[],
  live = false,
): MessageItem[] {
  const items: MessageItem[] = [];
  parts.forEach((raw, index) => {
    if (!isObject(raw)) return;
    const type = str(raw.type);
    const key = str(raw.toolCallId) || `${type}-${index}`;

    if (type === "text") {
      const text = str(raw.text).replace("<has_function_call>", "");
      if (text.trim()) items.push({ type: "text", key, text });
      return;
    }
    if (type === "file") {
      if (str(raw.mediaType).startsWith("image/") && str(raw.url)) {
        const name = str(raw.filename) || str(raw.name) || "Photo";
        items.push({ type: "photo", key, url: str(raw.url), name });
      }
      return;
    }
    if (!type.startsWith("tool-")) return;

    const state = str(raw.state);
    const input = isObject(raw.input) ? raw.input : {};
    const output = isObject(raw.output) ? raw.output : null;
    const failed = str(raw.errorText) || str(output?.error) || null;
    const finished =
      state === "output-available" ||
      state === "output-error" ||
      state === "output-denied";

    if (isDocumentTool(type) || type === "tool-requestSuggestions") {
      const error =
        failed ?? (!finished && !live ? "This was stopped early." : null);
      const shared = {
        key,
        id: str(output?.id) || str(input.id) || str(input.documentId) || null,
        title: str(output?.title) || str(input.title),
        kind: toKind(output?.kind) ?? toKind(input.kind),
        working: !finished && live,
        error,
      };
      items.push(
        isDocumentTool(type)
          ? { type: "document", action: DOCUMENT_TOOLS[type], ...shared }
          : { type: "suggestions", ...shared },
      );
      return;
    }

    const approval = isObject(raw.approval) ? raw.approval : null;
    if (type === "tool-getWeather" && isWeather(raw.output)) {
      items.push({ type: "weather", key, weather: raw.output });
      return;
    }
    if (!approval) return;
    const approvalState: ApprovalState =
      state === "output-denied" || approval.approved === false
        ? "declined"
        : state === "approval-requested"
          ? "ask"
          : failed
            ? "failed"
            : state === "output-available"
              ? "done"
              : live
                ? "running"
                : "failed";
    items.push({
      type: "approval",
      key,
      approvalId: str(approval.id),
      name: type.slice("tool-".length),
      input,
      state: approvalState,
      error:
        failed ??
        (approvalState === "failed" ? "This was stopped early." : null),
    });
  });
  return items;
}

/** A message's own words, for copying and editing. */
export function messageText(parts: readonly unknown[]): string {
  return messageItems(parts)
    .flatMap((item) => (item.type === "text" ? [item.text] : []))
    .join("\n")
    .trim();
}

/** "create_task" or "createTask" → "Create task". */
export function readableName(name: string): string {
  const words = name
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .trim()
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** A tool's input as label and value lines, for the approval card. */
export function inputLines(
  input: Record<string, unknown>,
): { label: string; value: string }[] {
  return Object.entries(input).flatMap(([name, value]) => {
    if (value === undefined || value === null || value === "") return [];
    return [
      {
        label: readableName(name),
        value: typeof value === "string" ? value : JSON.stringify(value),
      },
    ];
  });
}

/**
 * Whether the chat should carry on by itself: the person allowed or declined
 * a change, and nothing in the last message still waits for an answer. A
 * "no" goes to the server too, so it is saved and the assistant knows.
 */
export function approvalsAnswered(
  messages: readonly { parts: readonly unknown[] }[],
): boolean {
  const states = (messages[messages.length - 1]?.parts ?? []).flatMap((part) =>
    isObject(part) ? [part.state] : [],
  );
  return (
    states.includes("approval-responded") &&
    !states.includes("approval-requested")
  );
}
