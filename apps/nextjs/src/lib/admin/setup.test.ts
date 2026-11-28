import { describe, expect, it } from "vitest";

import {
  setupProgress,
  sortSteps,
  tagSteps,
  wasEditedAfterCreation,
} from "./setup";

const step = (id: string, done: boolean, order?: number) => ({
  id,
  title: id,
  done,
  href: "/",
  actionLabel: "Open",
  order,
});

describe("setup steps", () => {
  it("orders steps across the kit and modules, keeping ties in arrival order", () => {
    const steps = sortSteps([
      ...tagSteps("billing", [step("connect-payments", false, 50)]),
      ...tagSteps("core", [
        step("account", true, 10),
        step("brand", false, 30),
      ]),
      ...tagSteps("crm", [step("import", false), step("invite", false)]),
    ]);
    expect(steps.map((s) => s.key)).toEqual([
      "core:account",
      "core:brand",
      "billing:connect-payments",
      "crm:import",
      "crm:invite",
    ]);
  });

  it("reports progress and completion", () => {
    const steps = tagSteps("core", [step("a", true), step("b", false)]);
    expect(setupProgress(steps)).toEqual({
      done: 1,
      total: 2,
      complete: false,
    });
    expect(setupProgress(tagSteps("core", [step("a", true)])).complete).toBe(
      true,
    );
  });

  it("counts a settings page as reviewed only after a later save", () => {
    const createdAt = "2026-11-28T10:00:00.000Z";
    expect(wasEditedAfterCreation({})).toBe(false);
    // The seed writes it once: created and updated together.
    expect(
      wasEditedAfterCreation({
        createdAt,
        updatedAt: "2026-11-28T10:00:01.000Z",
      }),
    ).toBe(false);
    expect(
      wasEditedAfterCreation({
        createdAt,
        updatedAt: "2026-11-28T10:05:00.000Z",
      }),
    ).toBe(true);
  });
});
