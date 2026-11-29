import type { Field } from "payload";
import { describe, expect, it } from "vitest";

import { formTabs } from "./form-tabs";

const f = (name: string): Field => ({ name, type: "text" });

describe("formTabs", () => {
  it("sorts the plugin's fields into Fields, Confirmation and Emails", () => {
    const [tabs] = formTabs([
      f("title"),
      f("fields"),
      f("submitButtonLabel"),
      f("confirmationType"),
      f("confirmationMessage"),
      f("redirect"),
      f("emails"),
      f("somethingNew"),
    ]);
    if (tabs?.type !== "tabs") throw new Error("expected tabs");
    const names = tabs.tabs.map((t) => [
      t.label,
      t.fields.map((x) => ("name" in x ? x.name : "")),
    ]);
    expect(names).toEqual([
      ["Fields", ["title", "fields", "submitButtonLabel", "somethingNew"]],
      ["Confirmation", ["confirmationType", "confirmationMessage", "redirect"]],
      ["Emails", ["emails"]],
      ["Submissions", ["submissions"]],
    ]);
    // Unnamed tabs: no column moves.
    expect(tabs.tabs.every((t) => !("name" in t))).toBe(true);
  });
});
