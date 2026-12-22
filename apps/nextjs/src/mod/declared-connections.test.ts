import { describe, expect, it, vi } from "vitest";

import { declaredDefs } from "~/lib/admin/connections/catalog";
import {
  modConnectionChecks,
  modDeclaredConnections,
} from "./registry.admin-server.generated";

// Module server code imports the Payload config; only the registry's
// entries are read here, so it is never used.
vi.mock("@payload-config", () => ({ default: {} }));

/**
 * The module side of /admin/connections, through the generated registry:
 * AI Chat's voice input connection (docs/CONNECTIONS.md → Module
 * connections) reaches the page as `chat:transcription` with its check.
 */
describe("connections modules declare", () => {
  it("brings AI Chat's voice input card, with its check", async () => {
    const decl = modDeclaredConnections.find(
      (d) => d.module === "chat" && d.id === "transcription",
    );
    expect(decl).toMatchObject({ category: "ai", check: true });
    expect(typeof modConnectionChecks.chat?.transcription).toBe("function");

    const ran: string[] = [];
    const [def] = declaredDefs(
      decl ? [decl] : [],
      { chat: { transcription: () => Promise.reject(new Error("unused")) } },
      () => true,
      () => {
        ran.push("chat:transcription");
        return Promise.resolve({ status: "connected", detail: "ok" });
      },
    );
    expect(def?.id).toBe("chat:transcription");
    expect(def?.action).toEqual({
      type: "env",
      vars: ["OPENAI_API_KEY"],
      where: "vercel",
    });
    expect(await def?.status({ env: () => undefined } as never)).toEqual({
      status: "connected",
      detail: "ok",
    });
    expect(ran).toEqual(["chat:transcription"]);
  });
});
