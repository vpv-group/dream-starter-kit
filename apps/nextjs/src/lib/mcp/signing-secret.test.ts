import { describe, expect, it, vi } from "vitest";

import { createSigningSecretResolver } from "./signing-secret";

const quiet = { warn: vi.fn() };

describe("createSigningSecretResolver", () => {
  it("uses MCP_JWT_SECRET when it is set, without touching Vault", async () => {
    const loadProvisioned = vi.fn(() => Promise.resolve("from-vault"));
    const resolve = createSigningSecretResolver({
      envSecret: "from-env",
      loadProvisioned,
    });
    expect(await resolve()).toBe("from-env");
    expect(loadProvisioned).not.toHaveBeenCalled();
  });

  it("provisions from Vault when the env has none, once per instance", async () => {
    const loadProvisioned = vi.fn(() => Promise.resolve("from-vault"));
    const resolve = createSigningSecretResolver({ loadProvisioned });
    expect(await resolve()).toBe("from-vault");
    expect(await resolve()).toBe("from-vault");
    expect(loadProvisioned).toHaveBeenCalledTimes(1);
  });

  it("returns null and retries later when Vault fails", async () => {
    const loadProvisioned = vi
      .fn<() => Promise<string | null>>()
      .mockRejectedValueOnce(new Error("function does not exist"))
      .mockResolvedValueOnce("from-vault");
    const resolve = createSigningSecretResolver({ loadProvisioned }, quiet);
    expect(await resolve()).toBeNull();
    expect(quiet.warn).toHaveBeenCalled();
    expect(await resolve()).toBe("from-vault");
  });

  it("doesn't cache an empty secret", async () => {
    const loadProvisioned = vi
      .fn<() => Promise<string | null>>()
      .mockResolvedValueOnce("")
      .mockResolvedValueOnce("from-vault");
    const resolve = createSigningSecretResolver({ loadProvisioned });
    expect(await resolve()).toBeNull();
    expect(await resolve()).toBe("from-vault");
  });
});
