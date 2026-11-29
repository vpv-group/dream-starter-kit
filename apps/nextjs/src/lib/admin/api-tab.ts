import type { CollectionConfig, GlobalConfig } from "payload";

/**
 * The document **API** tab (Payload's raw JSON view) for admins only (PLAN
 * §10.3): editors and authors work in the form. The data is still whatever
 * the person may read; this only keeps the tab out of their way. A
 * collection or global that sets `hideAPIURL` keeps it hidden for everyone.
 */
export function adminOnlyApiTab<T extends CollectionConfig | GlobalConfig>(
  config: T,
): T {
  if (config.admin?.hideAPIURL) return config;
  const views = config.admin?.components?.views;
  const edit = views?.edit;
  return {
    ...config,
    admin: {
      ...config.admin,
      components: {
        ...config.admin?.components,
        views: {
          ...views,
          edit: {
            ...edit,
            api: {
              ...edit?.api,
              tab: {
                ...edit?.api?.tab,
                href: "/api",
                label: "API",
                order: 400,
                condition: ({ req }) =>
                  Boolean(
                    (
                      req.user as { roles?: string[] | null } | null
                    )?.roles?.includes("admin"),
                  ),
              },
            },
          },
        },
      },
    },
  };
}
