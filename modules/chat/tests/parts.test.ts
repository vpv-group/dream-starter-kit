import { describe, expect, it } from "vitest";

import {
  approvalsAnswered,
  inputLines,
  messageItems,
  messageText,
  readableName,
} from "../src/parts";

const tool = (type: string, rest: Record<string, unknown>) => ({
  type: `tool-${type}`,
  toolCallId: "call",
  ...rest,
});

describe("messageItems", () => {
  it("shows words and photos, and nothing for empty text or steps", () => {
    expect(
      messageItems([
        {
          type: "file",
          mediaType: "image/png",
          name: "a.png",
          url: "https://x/a",
        },
        { type: "file", mediaType: "application/pdf", url: "https://x/b" },
        { type: "step-start" },
        { type: "text", text: "  " },
        { type: "text", text: "Hi" },
        null,
      ]),
    ).toEqual([
      { type: "photo", key: "file-0", url: "https://x/a", name: "a.png" },
      { type: "text", key: "text-4", text: "Hi" },
    ]);
  });

  it("follows a document from being written to saved", () => {
    const input = { title: "Plan", kind: "text" };
    const writing = tool("createDocument", { state: "input-available", input });
    expect(messageItems([writing], true)[0]).toMatchObject({
      type: "document",
      action: "create",
      id: null,
      title: "Plan",
      kind: "text",
      working: true,
      error: null,
    });
    const output = { id: "d1", title: "Plan", kind: "text", content: "…" };
    expect(
      messageItems([{ ...writing, state: "output-available", output }])[0],
    ).toMatchObject({ id: "d1", working: false, error: null });
  });

  it("knows which document a rewrite is for before it is done", () => {
    const part = tool("updateDocument", {
      state: "input-available",
      input: { id: "d1", description: "shorter" },
    });
    expect(messageItems([part], true)[0]).toMatchObject({
      action: "update",
      id: "d1",
      working: true,
    });
  });

  it("says when a tool failed, or was cut off for good", () => {
    const part = tool("editDocument", { input: { id: "d1" } });
    expect(
      messageItems([
        { ...part, state: "output-available", output: { error: "Gone" } },
      ])[0],
    ).toMatchObject({ error: "Gone", working: false });
    expect(
      messageItems([{ ...part, state: "input-available" }])[0],
    ).toMatchObject({ error: "This was stopped early.", working: false });
  });

  it("keeps tools that only read quiet, and asks before the others", () => {
    const part = tool("create_task", { input: { title: "Call" } });
    const approval = { id: "a1" };
    const state = (rest: Record<string, unknown>, live = false) => {
      const item = messageItems([{ ...part, ...rest }], live)[0];
      return item?.type === "approval" ? item.state : item;
    };
    expect(state({ state: "output-available", output: {} })).toBeUndefined();
    expect(state({ state: "approval-requested", approval })).toBe("ask");
    const yes = { ...approval, approved: true };
    expect(state({ state: "approval-responded", approval: yes }, true)).toBe(
      "running",
    );
    expect(
      state({ state: "output-available", approval: yes, output: {} }),
    ).toBe("done");
    expect(
      state({
        state: "output-available",
        approval: yes,
        output: { error: "No access" },
      }),
    ).toBe("failed");
    expect(
      state({
        state: "approval-responded",
        approval: { ...approval, approved: false },
      }),
    ).toBe("declined");
  });

  it("draws the weather only from a whole answer", () => {
    const weather = {
      current: { time: "2027-01-02T09:00", temperature_2m: 41 },
      current_units: { temperature_2m: "°F" },
      hourly: { time: ["2027-01-02T09:00"], temperature_2m: [41] },
      daily: { sunrise: ["2027-01-02T06:58"], sunset: ["2027-01-02T16:45"] },
    };
    const part = tool("getWeather", { state: "output-available" });
    expect(messageItems([{ ...part, output: weather }])[0]?.type).toBe(
      "weather",
    );
    expect(messageItems([{ ...part, output: { error: "?" } }])).toEqual([]);
  });
});

it("copies only the words of a message", () => {
  expect(
    messageText([
      { type: "text", text: "One" },
      tool("createDocument", { state: "output-available" }),
      { type: "text", text: "Two" },
    ]),
  ).toBe("One\nTwo");
});

it("turns tool names and inputs into readable lines", () => {
  expect(readableName("create_task")).toBe("Create task");
  expect(readableName("dueDate")).toBe("Due date");
  expect(
    inputLines({ title: "Call", tags: ["a"], note: "", due: null }),
  ).toEqual([
    { label: "Title", value: "Call" },
    { label: "Tags", value: '["a"]' },
  ]);
});

describe("approvalsAnswered", () => {
  const thread = (...states: string[]) => [
    { parts: states.map((state) => ({ state })) },
  ];
  it("goes on once every card in the last message has an answer", () => {
    expect(approvalsAnswered([])).toBe(false);
    expect(approvalsAnswered(thread("output-available"))).toBe(false);
    expect(
      approvalsAnswered(thread("approval-responded", "approval-requested")),
    ).toBe(false);
    expect(
      approvalsAnswered(thread("approval-responded", "output-available")),
    ).toBe(true);
    // Once the server has run it, the chat must not send it again.
    expect(approvalsAnswered(thread("output-denied"))).toBe(false);
  });
});
