/**
 * Import/export helpers for the Notes page menu. Thin wrappers around the
 * vendored Plate import/export toolbar logic so upstream sync can replace
 * those UI files without breaking kit chrome.
 */
import type { SlatePlugin, Value } from "platejs";
import { exportToDocx, importDocx } from "@platejs/docx-io";
import { MarkdownPlugin } from "@platejs/markdown";
import { createSlateEditor } from "platejs";
import { getEditorDOMFromHtmlString, serializeHtml } from "platejs/static";

import { BaseEditorKit } from "../components/editor/editor-base-kit";
import { DocxExportKit } from "../components/editor/plugins/docx-export-kit";
import { EditorStatic } from "../components/ui/editor-static";

function downloadDataUrl(url: string, filename: string) {
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
}

export function serializeNoteMarkdown(editor: {
  getApi: (plugin: typeof MarkdownPlugin) => {
    markdown: { serialize: () => string };
  };
}): string {
  return editor.getApi(MarkdownPlugin).markdown.serialize();
}

export async function exportNoteMarkdown(
  editor: Parameters<typeof serializeNoteMarkdown>[0],
  filename = "note.md",
) {
  const md = serializeNoteMarkdown(editor);
  downloadDataUrl(
    `data:text/markdown;charset=utf-8,${encodeURIComponent(md)}`,
    filename,
  );
}

export async function exportNoteHtml(value: Value, filename = "note.html") {
  const editorStatic = createSlateEditor({
    plugins: BaseEditorKit,
    value,
  });
  const editorHtml = await serializeHtml(editorStatic, {
    editorComponent: EditorStatic,
    props: { style: { padding: "0 calc(50% - 350px)", paddingBottom: "" } },
  });
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"/></head><body>${editorHtml}</body></html>`;
  downloadDataUrl(
    `data:text/html;charset=utf-8,${encodeURIComponent(html)}`,
    filename,
  );
}

export async function exportNoteDocx(value: Value, filename = "note.docx") {
  const blob = await exportToDocx(value, {
    editorPlugins: [...BaseEditorKit, ...DocxExportKit] as SlatePlugin[],
  });
  const url = URL.createObjectURL(blob);
  downloadDataUrl(url, filename);
  URL.revokeObjectURL(url);
}

export async function exportNoteCsv(value: Value, filename = "note.csv") {
  const lines: string[] = ['"text"'];
  const walk = (nodes: Value) => {
    for (const node of nodes) {
      const n = node as { text?: string; children?: Value };
      if (typeof n.text === "string" && n.text.trim()) {
        lines.push(`"${n.text.replaceAll('"', '""')}"`);
      }
      if (n.children) walk(n.children);
    }
  };
  walk(value);
  downloadDataUrl(
    `data:text/csv;charset=utf-8,${encodeURIComponent(lines.join("\n"))}`,
    filename,
  );
}

export async function exportNotePdf(
  editorDom: HTMLElement,
  filename = "note.pdf",
) {
  const { default: html2canvas } = await import("html2canvas-pro");
  const canvas = await html2canvas(editorDom);
  const PDFLib = await import("pdf-lib");
  const pdfDoc = await PDFLib.PDFDocument.create();
  const page = pdfDoc.addPage([canvas.width, canvas.height]);
  const imageEmbed = await pdfDoc.embedPng(canvas.toDataURL("PNG"));
  const { height, width } = imageEmbed.scale(1);
  page.drawImage(imageEmbed, { height, width, x: 0, y: 0 });
  const pdfBase64 = await pdfDoc.saveAsBase64({ dataUri: true });
  downloadDataUrl(pdfBase64, filename);
}

export async function importFileToNodes(
  editor: {
    api: { html: { deserialize: (args: { element: HTMLElement }) => Value } };
    getApi: (plugin: typeof MarkdownPlugin) => {
      markdown: { deserialize: (text: string) => Value };
    };
    children: Value;
  },
  file: File,
): Promise<Value> {
  const name = file.name.toLowerCase();
  if (name.endsWith(".md") || name.endsWith(".mdx") || name.endsWith(".txt")) {
    const text = await file.text();
    return editor.getApi(MarkdownPlugin).markdown.deserialize(text);
  }
  if (name.endsWith(".html") || name.endsWith(".htm")) {
    const text = await file.text();
    const el = getEditorDOMFromHtmlString(text);
    return editor.api.html.deserialize({ element: el });
  }
  if (name.endsWith(".docx")) {
    const buf = await file.arrayBuffer();
    const result = await importDocx(editor as never, buf);
    return result.nodes as Value;
  }
  if (name.endsWith(".csv")) {
    const text = await file.text();
    const rows = text
      .split(/\r?\n/)
      .map((l) => l.replace(/^"|"$/g, "").trim())
      .filter(Boolean)
      .slice(1);
    return rows.map((line) => ({
      type: "p",
      children: [{ text: line }],
    })) as Value;
  }
  // PDF / EPUB: best-effort as plain text extract if browser can read
  if (name.endsWith(".pdf") || name.endsWith(".epub")) {
    const text = await file.text();
    const cleaned = text
      .replace(/[^\x09\x0A\x0D\x20-\x7E]/g, " ")
      .slice(0, 20_000);
    return [
      {
        type: "p",
        children: [
          {
            text: cleaned.trim() || `Imported file: ${file.name}`,
          },
        ],
      },
    ] as Value;
  }
  throw new Error(`Unsupported import type: ${file.name}`);
}
