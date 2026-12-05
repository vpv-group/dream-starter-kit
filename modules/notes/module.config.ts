import { defineModule } from "@acme/mod-kit";

/**
 * Notes — personal and workspace documents with a Notion-like Plate editor.
 *
 * Sharing modes (staff, /admin → Modules → Notes): Individual, one shared
 * Workspace, or Companies (one notes workspace per kit organization). When
 * Client Portal uses workspace tenancy, Notes follows Projects' companies
 * lock and fills `client-portal.notes` / `overview-notes` slots.
 *
 * Notes default to workspace-shared in site/company workspaces (private in
 * personal). Authors can switch visibility or create a public view link
 * (staff can disable public links). Templates power the New ▾ picker.
 *
 * MCP (`notes_*`, partners: true) mirrors Notion's page/search/folder/share
 * tools for staff and partners.
 */
export default defineModule({
  slug: "notes",
  name: "Notes",
  version: "0.1.0-beta.1",
  kitCompat: ">=2.16.0 <3",
  requires: ["notifications"],
  description:
    "Notion-like notes with Plate editors, folders, templates, workspace sharing, public links, and MCP for staff and partners.",
  access: { check: "mod_notes_access_ok" },
  platforms: { web: true, native: true },
  slots: {
    web: {
      "client-portal.notes": "PortalNotes",
      "client-portal.overview-notes": "PortalNotesOverview",
    },
  },
  admin: { settingsComponent: true },
  nav: {
    web: [
      {
        title: "Notes",
        href: "/a/notes-menu",
        icon: "IconNotes",
        order: 40,
        children: [
          { title: "Create Note", href: "/a/notes/new", icon: "IconPlus" },
          {
            title: "View All Notes",
            href: "/a/notes",
            icon: "IconFiles",
          },
        ],
      },
    ],
    native: [
      {
        title: "Notes",
        href: "/a/notes",
        icon: "IconNotes",
        order: 40,
      },
    ],
  },
  routes: {
    web: [
      { path: "", component: "NotesLibraryPage" },
      { path: "new", component: "NoteCreatePage" },
      { path: "[id]", component: "NoteEditorPage" },
      { path: "templates/[id]", component: "TemplateEditorPage" },
      {
        path: "share/[token]",
        component: "NoteSharePage",
        area: "public",
        mount: "/notes",
      },
    ],
    native: [{ path: "", component: "NotesScreen" }],
  },
  widgets: { web: "NotesWidget", native: "NotesWidget" },
  server: { routes: true, publicRoutes: true, mcp: true },
  database: {
    tables: [
      "mod_notes_site",
      "mod_notes_workspaces",
      "mod_notes_folders",
      "mod_notes_items",
      "mod_notes_views",
      "mod_notes_share_links",
      "mod_notes_templates",
      "mod_notes_discussions",
      "mod_notes_comments",
      "mod_notes_grants",
      "mod_notes_note_reads",
      "mod_notes_versions",
      "mod_notes_activity",
    ],
    dml: ["mod_notifications", "mod_notifications_push_tokens"],
  },
  cms: { hasSettings: true, hasMigrations: true },
});
