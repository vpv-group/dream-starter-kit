import { defineModuleSettings } from "@acme/mod-kit/payload";

export const settings = defineModuleSettings({
  slug: "notes",
  name: "Notes",
  fields: [
    {
      name: "defaultEditorStyle",
      type: "select",
      defaultValue: "playground",
      options: [
        { label: "Playground (Notion-like)", value: "playground" },
        { label: "Editor AI", value: "editor-ai" },
        { label: "Basic", value: "basic" },
      ],
      admin: {
        description:
          "Default Plate editor kit for new sessions. People can still switch per note.",
      },
    },
    {
      name: "allowPublicShareLinks",
      type: "checkbox",
      defaultValue: true,
      label: "Allow public share links",
      admin: {
        description:
          "When on, authors can create a view-only link so anyone with the URL can read a note. Turn off to disable public links site-wide.",
      },
    },
  ],
});

export type NotesEditorStyle = "playground" | "editor-ai" | "basic";

export interface NotesSettings extends Record<string, unknown> {
  defaultEditorStyle: NotesEditorStyle;
  allowPublicShareLinks: boolean;
}
