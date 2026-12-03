import { defineModule } from "@acme/mod-kit";

/**
 * Dashboard — the app's home surface on both platforms, claimed via mount
 * overrides (web "/a", native "index" — which marks it `system` in
 * kit-modules). On web it renders the WIDGET GRID every member can arrange:
 * each installed-and-enabled module's `dashboard.member` widgets, provided by
 * the host through @acme/mod-kit/react, at the sizes the widgets support
 * (1x1, 2x1, 2x2). Layouts are saved per person per workspace
 * (`mod_dashboard_layouts`); staff set the default on Modules → Dashboard
 * (`mod_dashboard_defaults`). Native Home shows the widgets at 1x1.
 */
export default defineModule({
  slug: "dashboard",
  name: "Dashboard",
  version: "1.1.0",
  kitCompat: ">=2.13.0 <3",
  description:
    "The home screen: a customizable grid of module widgets, per person and workspace.",
  nav: {
    web: [{ title: "Dashboard", href: "/a", icon: "IconDashboard", order: 10 }],
    // The native home screen (mount "index" is served at /home) — first tab
    // of the native tab bar by default.
    native: [{ title: "Home", href: "/home", icon: "IconHome", order: 0 }],
  },
  routes: {
    web: [{ path: "", component: "DashboardPage", mount: "/a" }],
    native: [{ path: "", component: "HomeScreen", mount: "index" }],
  },
  database: {
    tables: ["mod_dashboard_layouts", "mod_dashboard_defaults"],
  },
  dashboard: {
    member: [
      {
        id: "welcome",
        title: "Welcome",
        description: "A short welcome with a link to the public content.",
        web: "WelcomeWidget",
        sizes: ["1x1", "2x1"],
        defaultSize: "2x1",
        default: { order: 90 },
      },
    ],
  },
  admin: {
    settingsComponent: true,
  },
});
