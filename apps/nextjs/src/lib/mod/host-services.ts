import { registerHostServices } from "@acme/mod-kit/server";

/**
 * Core helpers module code may use (docs/MODULES.md → Host services): the
 * viewer's RLS session client, the auth settings, the branding and the
 * viewer's plan (billing's entitlement, without importing billing).
 * Registered on load — imported for its side effect by the frontend layout
 * and payload.config (like the connector broker). Lazy imports keep this
 * file free of load-order cycles with the Payload config. No "server-only"
 * import: payload.config loads it, and the Payload CLI runs outside Next.
 */
registerHostServices({
  getSessionClient: async () => {
    const { createClient } = await import("~/lib/supabase/server");
    return createClient();
  },
  getAuthSettings: async () => {
    const { getAuthSettings } = await import("~/lib/payload");
    return getAuthSettings();
  },
  getBranding: async () => {
    const { getBranding } = await import("~/lib/payload");
    return getBranding();
  },
  getViewerEntitlement: async (supabase) => {
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user || user.is_anonymous) {
        return { isPremium: false, isLoggedIn: false };
      }
      const { billingServices } = await import("~/lib/mod/billing");
      const billing = await billingServices();
      if (!billing) return { isPremium: false, isLoggedIn: true };
      const { isPremium, isLoggedIn } = await billing.getViewerEntitlement(
        supabase,
        user,
      );
      return { isPremium, isLoggedIn };
    } catch {
      return { isPremium: false, isLoggedIn: false };
    }
  },
  getViewer: async (supabase) => {
    const { getViewer } = await import("~/lib/roles/viewer");
    return getViewer(supabase);
  },
  getUserEntitlement: async (userId) => {
    try {
      const { billingServices } = await import("~/lib/mod/billing");
      const billing = await billingServices();
      if (!billing) return { isPremium: false, isLoggedIn: true };
      const { isPremium, isLoggedIn } = await billing.getUserEntitlement({
        userId,
      });
      return { isPremium, isLoggedIn };
    } catch {
      return { isPremium: false, isLoggedIn: true };
    }
  },
  isModuleEnabled: async (slug) => {
    const { isModuleEnabled } = await import("~/lib/mod/enabled");
    return isModuleEnabled(slug);
  },
});
