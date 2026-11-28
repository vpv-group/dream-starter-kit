import "server-only";

import type { ConnectionProvider } from "@acme/mod-kit/admin";

import { adapter } from "../server/provider";

/**
 * Stripe's line on Settings › Connections (manifest `admin.connection`):
 * connected once the adapter is switched on and has working credentials,
 * its own keys or the Meet Dream connection (`isConfigured`, the same check
 * checkout uses).
 */
export const connection: ConnectionProvider = async () => {
  try {
    return (await adapter.isConfigured())
      ? { service: "Stripe", status: "connected" }
      : { service: "Stripe", status: "not-connected" };
  } catch {
    return {
      service: "Stripe",
      status: "error",
      detail: "Stripe's settings couldn't be read.",
    };
  }
};
