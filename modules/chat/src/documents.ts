/**
 * Rules for reading and changing documents on a phone: a sheet's rows, what
 * changed between two versions, which version a restore keeps, and the
 * requests a document's menu sends. Pure, so they are unit-tested.
 */
import { diff_match_patch } from "diff-match-patch";
import { parse, unparse } from "papaparse";

import type { DocumentKind } from "./parts";

export interface DocumentVersion {
  id: string;
  createdAt: string;
  title: string;
  content: string | null;
  kind: DocumentKind;
}

export interface DocumentSuggestion {
  id: string;
  documentId: string;
  originalText: string;
  suggestedText: string;
  description: string | null;
  isResolved: boolean;
}

/** A sheet's rows, all the same width. */
export function sheetRows(content: string): string[][] {
  const rows = parse<string[]>(content, { skipEmptyLines: true }).data;
  const width = Math.max(0, ...rows.map((row) => row.length));
  return rows.map((row) =>
    Array.from({ length: width }, (_, i) => row[i] ?? ""),
  );
}

/** Rows to edit: the sheet with one empty row and column to grow into. */
export function editableRows(content: string): string[][] {
  const rows = sheetRows(content);
  const width = (rows[0]?.length ?? 0) + 1;
  return [...rows.map((row) => [...row, ""]), Array<string>(width).fill("")];
}

/** Rows back to CSV, without the empty rows and columns at the end. */
export function toCsv(rows: readonly (readonly string[])[]): string {
  const used = (row: readonly string[]) => row.some((cell) => cell.trim());
  let height = rows.length;
  while (height > 0 && !used(rows[height - 1] ?? [])) height--;
  const kept = rows.slice(0, height);
  const width = Math.max(
    0,
    ...kept.map((row) => {
      let end = row.length;
      while (end > 0 && !row[end - 1]?.trim()) end--;
      return end;
    }),
  );
  return unparse(
    kept.map((row) => row.slice(0, width)),
    { newline: "\n" },
  );
}

/** "A", "B" … "Z", "AA": the letters above a sheet's columns. */
export function columnName(index: number): string {
  let name = "";
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  }
  return name;
}

export interface Change {
  type: "same" | "added" | "removed";
  text: string;
}

/** What changed from one version to the next, in whole words. */
export function changesBetween(before: string, after: string): Change[] {
  // The engine compares characters, so each distinct word stands in as one.
  const words: string[] = [];
  const codes = new Map<string, string>();
  const encode = (text: string) =>
    (text.match(/[\p{L}\p{N}]+|[^\p{L}\p{N}]/gu) ?? [])
      .map((word) => {
        let code = codes.get(word);
        if (code === undefined) {
          // Past the surrogate range, which the engine treats as pairs.
          const n = words.push(word) - 1;
          code = String.fromCharCode(n < 0xd000 ? n + 1 : n + 0x1001);
          codes.set(word, code);
        }
        return code;
      })
      .join("");
  const decode = (text: string) =>
    Array.from(text, (code) => {
      const n = code.charCodeAt(0);
      return words[n < 0xe000 ? n - 1 : n - 0x1001] ?? "";
    }).join("");

  const engine = new diff_match_patch();
  const diffs = engine.diff_main(encode(before), encode(after), false);
  engine.diff_cleanupSemantic(diffs);
  return diffs.map(([op, text]) => ({
    type: op === 0 ? "same" : op > 0 ? "added" : "removed",
    text: decode(text),
  }));
}

/**
 * The time to send when restoring a version: everything after it goes. The
 * database keeps microseconds and the app gets milliseconds, so the time as
 * received would count the chosen version itself as later; one more
 * millisecond keeps it.
 */
export const restoreTime = (version: Pick<DocumentVersion, "createdAt">) =>
  new Date(Date.parse(version.createdAt) + 1).toISOString();

/** Put a suggestion into the text, or null when its sentence is gone. */
export function applySuggestion(
  content: string,
  suggestion: Pick<DocumentSuggestion, "originalText" | "suggestedText">,
): string | null {
  const at = suggestion.originalText
    ? content.indexOf(suggestion.originalText)
    : -1;
  if (at < 0) return null;
  return (
    content.slice(0, at) +
    suggestion.suggestedText +
    content.slice(at + suggestion.originalText.length)
  );
}

export interface DocumentRequest {
  label: string;
  prompt: string;
}

/** What the web's document toolbar asks for, per kind of document. */
export const DOCUMENT_REQUESTS: Record<DocumentKind, DocumentRequest[]> = {
  text: [
    {
      label: "Add final polish",
      prompt:
        "Please add final polish and check for grammar, add section titles for better structure, and ensure everything reads smoothly.",
    },
    {
      label: "Request suggestions",
      prompt: "Please add suggestions you have that could improve the writing.",
    },
  ],
  code: [
    {
      label: "Add comments",
      prompt: "Add comments to the code snippet for understanding",
    },
    {
      label: "Add logs",
      prompt: "Add logs to the code snippet for debugging",
    },
  ],
  sheet: [
    {
      label: "Format and clean data",
      prompt: "Can you please format and clean the data?",
    },
    {
      label: "Analyze and visualize data",
      prompt:
        "Can you please analyze and visualize the data by creating a new code artifact in python?",
    },
  ],
  image: [],
};

/** The web's reading levels, without "keep the current one". */
export const READING_LEVELS = [
  "Elementary",
  "Middle School",
  "High School",
  "College",
  "Graduate",
];

export const readingLevelPrompt = (level: string) =>
  `Please adjust the reading level to ${level} level.`;

export const fixErrorPrompt = (documentId: string, output: string) =>
  `Fix the error in the existing script (id: ${documentId}) using updateDocument. Do not create a new script. Console error:\n\n${output}`;
