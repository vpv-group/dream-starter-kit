/**
 * The document the assistant is writing right now, built from the stream's
 * data parts. Pure, so it is unit-tested.
 */
import type { DocumentKind } from "./parts";

export interface LiveDocument {
  /** Set for a new document; a rewrite's stream doesn't name its document. */
  id: string | null;
  kind: DocumentKind | null;
  title: string;
  content: string;
  writing: boolean;
}

const EMPTY: LiveDocument = {
  id: null,
  kind: null,
  title: "",
  content: "",
  writing: true,
};

export function readDocumentPart(
  current: LiveDocument | null,
  part: { type: string; data?: unknown },
): LiveDocument | null {
  // A part after the last document finished belongs to the next one.
  const doc = current?.writing ? current : EMPTY;
  const text = typeof part.data === "string" ? part.data : "";
  switch (part.type) {
    case "data-kind":
      return { ...EMPTY, kind: text as DocumentKind };
    case "data-id":
      return { ...doc, id: text };
    case "data-title":
      return { ...doc, title: text };
    case "data-clear":
      return { ...doc, content: "" };
    case "data-textDelta":
      return { ...doc, kind: "text", content: doc.content + text };
    // Code and sheets arrive whole each time.
    case "data-codeDelta":
      return { ...doc, kind: "code", content: text };
    case "data-sheetDelta":
      return { ...doc, kind: "sheet", content: text };
    case "data-finish":
      return current && { ...current, writing: false };
    default:
      return current;
  }
}
