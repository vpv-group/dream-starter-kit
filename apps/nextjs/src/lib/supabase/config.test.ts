import { describe, expect, it, vi } from "vitest";

import { mailpitUrlFor } from "./config";

vi.mock("~/env", () => ({
  env: {},
  supabaseAnonKey: () => "anon",
  SUPABASE_ANON_KEY_PLACEHOLDER: "placeholder",
}));

describe("mailpitUrlFor", () => {
  it("falls back to the default port for a local stack", () => {
    expect(mailpitUrlFor("http://127.0.0.1:54321")).toBe(
      "http://127.0.0.1:54324",
    );
    expect(mailpitUrlFor("http://localhost:54321")).toBe(
      "http://localhost:54324",
    );
  });

  it("prefers the stack's own Mailpit URL when set", () => {
    expect(
      mailpitUrlFor("http://127.0.0.1:56421", "http://127.0.0.1:56424/"),
    ).toBe("http://127.0.0.1:56424");
  });

  it("is null for a hosted project, even with an override", () => {
    expect(mailpitUrlFor("https://abc.supabase.co")).toBeNull();
    expect(
      mailpitUrlFor("https://abc.supabase.co", "http://127.0.0.1:56424"),
    ).toBeNull();
  });

  it("is null for an unparseable Supabase URL", () => {
    expect(mailpitUrlFor("not a url")).toBeNull();
  });
});
