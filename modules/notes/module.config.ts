import { defineModule } from "@acme/mod-kit";

export default defineModule({
  slug: "notes",
  name: "Notes",
  version: "1.0.0",
  kitCompat: ">=2.16.0 <3",
  description: "TODO: describe Notes.",
  nav: {
    web: [{ title: "Notes", href: "/a/notes", order: 100 }],
    native: [{ title: "Notes", href: "/a/notes", order: 100 }],
  },
  routes: {
    web: [{ path: "", component: "NotesPage" }],
    native: [{ path: "", component: "NotesScreen" }],
  },
  widgets: { web: "NotesWidget", native: "NotesWidget" },
  server: { routes: true },
  database: { tables: ["mod_notes_items"] },
  cms: { hasSettings: true },
  // Native packages: list expo-* packages in package.json "dependencies"
  // (`npx expo install <pkg>` versions). If the module needs permissions
  // or other native config, ship an app.plugin.js and set:
  // native: { plugin: true },
});
