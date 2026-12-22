import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { checkOpenAiKey, transcriptionStatus } =
  await import("../src/admin-server/connections");

const KEY = "sk-test-secret-value";

function answer(status: number, body: unknown = {}) {
  return vi.fn((_url: string | URL | Request, _init?: RequestInit) =>
    Promise.resolve(Response.json(body, { status })),
  );
}

describe("the voice input connection", () => {
  it("asks OpenAI to list models with the key, and nothing else", async () => {
    const fetchImpl = answer(200, { data: [] });
    expect(await checkOpenAiKey(KEY, fetchImpl)).toBe("accepted");
    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    expect(url).toBe("https://api.openai.com/v1/models");
    expect(init?.method ?? "GET").toBe("GET");
    expect(new Headers(init?.headers).get("authorization")).toBe(
      `Bearer ${KEY}`,
    );
  });

  it("tells a wrong key from a restricted one, and throws on no answer", async () => {
    expect(
      await checkOpenAiKey(
        KEY,
        answer(401, { error: { code: "invalid_api_key" } }),
      ),
    ).toBe("rejected");
    expect(
      await checkOpenAiKey(KEY, answer(403, { error: { code: null } })),
    ).toBe("limited");
    await expect(checkOpenAiKey(KEY, answer(503))).rejects.toThrow("503");
  });

  it("reports the card's status without the key", async () => {
    const missing = await transcriptionStatus({
      key: undefined,
      voiceInputOn: true,
    });
    expect(missing).toEqual({
      status: "not-connected",
      detail: "Voice input is on, but OPENAI_API_KEY isn't set.",
    });

    const ok = await transcriptionStatus({
      key: KEY,
      voiceInputOn: false,
      fetchImpl: answer(200),
    });
    expect(ok).toEqual({
      status: "connected",
      detail: "OpenAI accepted the key. Voice input is off in AI Chat.",
    });

    const rejected = await transcriptionStatus({
      key: KEY,
      voiceInputOn: true,
      fetchImpl: answer(401, { error: { code: "invalid_api_key" } }),
    });
    expect(rejected).toEqual({
      status: "error",
      detail: "OpenAI rejected OPENAI_API_KEY.",
    });
    expect(JSON.stringify([missing, ok, rejected])).not.toContain(KEY);
  });

  it("is declared in the manifest with a check", async () => {
    const { default: manifest } = await import("../module.config");
    expect(manifest.admin.connections).toEqual([
      expect.objectContaining({
        id: "transcription",
        category: "ai",
        required: false,
        envVars: ["OPENAI_API_KEY"],
        check: true,
      }),
    ]);
  });
});
