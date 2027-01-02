import { describe, expect, it } from "vitest";

import {
  ChatRequestError,
  failureText,
  OFFLINE_MESSAGE,
  requestError,
} from "../src/chat-errors";
import { highlight } from "../src/highlight";

describe("requestError", () => {
  it("keeps the paywall with its own words", () => {
    const paywall = { blocked: false, message: "Out of messages." };
    const error = requestError(402, { code: "payment_required:chat", paywall });
    expect(error.message).toBe("Out of messages.");
    expect(error.paywall).toMatchObject({ blocked: true });
  });

  it("uses the server's message, in either of its shapes", () => {
    expect(requestError(400, { message: "Too long" }).message).toBe("Too long");
    expect(requestError(400, { error: "PNG only" }).message).toBe("PNG only");
    expect(requestError(429, null).message).toMatch(/Wait a minute/);
    expect(requestError(502, "<html>").paywall).toBeNull();
  });
});

it("replaces the network layer's words, not the server's", () => {
  expect(failureText(new ChatRequestError("Fetch a plan first"))).toBe(
    "Fetch a plan first",
  );
  expect(failureText(new TypeError("Network request failed"))).toBe(
    OFFLINE_MESSAGE,
  );
  expect(failureText(undefined)).toBe(OFFLINE_MESSAGE);
  expect(failureText(new Error("The model is busy."))).toBe(
    "The model is busy.",
  );
});

describe("highlight", () => {
  const kinds = (code: string, language?: string) =>
    highlight(code, language)
      .filter((t) => t.kind !== "plain")
      .map((t) => [t.kind, t.text]);

  it("never loses a character", () => {
    const code = 'def f(x):  # hi\n  return "a\\"b" + \'c\' * 1.5 // 2\n"open';
    const text = highlight(code, "python").map((t) => t.text);
    expect(text.join("")).toBe(code);
  });

  it("reads comments the way the language writes them", () => {
    expect(kinds("x = 7 // 2  # half", "python")).toEqual([
      ["number", "7"],
      ["number", "2"],
      ["comment", "# half"],
    ]);
    expect(kinds("const a = '#fff'; // white", "ts")).toEqual([
      ["keyword", "const"],
      ["string", "'#fff'"],
      ["comment", "// white"],
    ]);
  });

  it("stays fast on long unfinished strings", () => {
    const started = performance.now();
    highlight(`"${"\\".repeat(100_000)}`);
    highlight("'''" + "'a".repeat(50_000), "python");
    expect(performance.now() - started).toBeLessThan(1000);
  });
});
