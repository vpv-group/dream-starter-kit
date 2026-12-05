import { defineModuleSettings } from "@acme/mod-kit/payload";

export const settings = defineModuleSettings({
  slug: "notes",
  name: "Notes",
  fields: [
    {
      name: "greeting",
      type: "text",
      defaultValue: "Hello from Notes!",
      admin: { description: "Returned by GET /api/mod/notes/ping." },
    },
  ],
});

export interface NotesSettings extends Record<string, unknown> {
  greeting: string;
}
