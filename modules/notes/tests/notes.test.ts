import { describe, expect, it } from "vitest";

import { mcp } from "../src/server/mcp";
import { createFolderInputSchema } from "../src/validators/folder";
import {
  createNoteInputSchema,
  textToPlateValue,
} from "../src/validators/note";
import { createShareLinkInputSchema } from "../src/validators/share";

const REQUIRED_TOOLS = [
  "notes_whoami",
  "notes_list_workspaces",
  "notes_list_folders",
  "notes_list",
  "notes_search",
  "notes_fetch",
  "notes_create",
  "notes_update",
  "notes_move",
  "notes_duplicate",
  "notes_delete",
  "notes_folder_create",
  "notes_folder_rename",
  "notes_folder_delete",
  "notes_share_create",
  "notes_share_list",
  "notes_share_revoke",
] as const;

describe("note validators", () => {
  it("turns markdown lines into Plate paragraphs", () => {
    expect(textToPlateValue("Hello\n\nWorld")).toEqual([
      { type: "p", children: [{ text: "Hello" }] },
      { type: "p", children: [{ text: "" }] },
      { type: "p", children: [{ text: "World" }] },
    ]);
  });

  it("accepts a note create payload", () => {
    const id = "11111111-1111-4111-8111-111111111111";
    const parsed = createNoteInputSchema.parse({
      workspaceId: id,
      title: "Standup",
      visibility: "private",
    });
    expect(parsed.title).toBe("Standup");
  });

  it("rejects an empty folder name", () => {
    expect(
      createFolderInputSchema.safeParse({
        workspaceId: "11111111-1111-4111-8111-111111111111",
        name: "   ",
      }).success,
    ).toBe(false);
  });

  it("requires an absolute origin for a share link", () => {
    const base = {
      noteId: "11111111-1111-4111-8111-111111111111",
      workspaceId: "22222222-2222-4222-8222-222222222222",
    };
    expect(
      createShareLinkInputSchema.safeParse({
        ...base,
        origin: "https://notes.example",
      }).success,
    ).toBe(true);
    expect(
      createShareLinkInputSchema.safeParse({ ...base, origin: "/notes" })
        .success,
    ).toBe(false);
  });
});

describe("notes MCP", () => {
  it("exposes the Notion-style tool list to partners, as the caller", () => {
    expect(mcp.partners).toBe(true);
    const tools = mcp.tools ?? [];
    const names = tools.map((tool) => tool.name);
    for (const name of REQUIRED_TOOLS) {
      expect(names).toContain(name);
    }
    for (const tool of tools) {
      expect(tool.asCaller).toBe(true);
    }
  });
});
