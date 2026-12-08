import { describe, expect, it } from "vitest";

import type { PortalForm } from "../src/types";
import { fileSize, formatMoney, shortCaseNumber, timeAgo } from "../src/format";
import { CATEGORIES } from "../src/notifications/categories";
import {
  lexicalText,
  toPortalForm,
  validateSubmission,
} from "../src/server/forms";
import {
  acceptQuoteSchema,
  attachmentProblem,
  newThreadSchema,
  newTicketSchema,
  quoteLineSchema,
  replySchema,
} from "../src/validators/portal";

describe("validators", () => {
  it("new tickets need a subject; description is optional", () => {
    expect(newTicketSchema.safeParse({ subject: "Hi" }).success).toBe(false);
    expect(
      newTicketSchema.safeParse({ subject: "Printer offline", description: "" })
        .success,
    ).toBe(true);
    expect(newTicketSchema.parse({ subject: "  Printer  " }).subject).toBe(
      "Printer",
    );
  });
  it("replies, messages and quote acceptance", () => {
    expect(replySchema.safeParse("   ").success).toBe(false);
    expect(replySchema.safeParse("x".repeat(4001)).success).toBe(false);
    expect(
      newThreadSchema.safeParse({ subject: "Q", body: "Hello" }).success,
    ).toBe(true);
    expect(acceptQuoteSchema.safeParse({ name: "A" }).success).toBe(false);
    expect(
      quoteLineSchema.parse({
        description: "Seats",
        quantity: "10",
        unit_price: "12",
      }),
    ).toEqual({ description: "Seats", quantity: 10, unit_price: 12 });
  });
  it("attachments: size and type", () => {
    expect(attachmentProblem({ size: 10, type: "application/pdf" })).toBeNull();
    expect(
      attachmentProblem({ size: 30 * 1024 * 1024, type: "application/pdf" }),
    ).toMatch(/25 MB/);
    expect(
      attachmentProblem({ size: 10, type: "application/x-msdownload" }),
    ).toMatch(/isn't supported/);
  });
});

describe("format", () => {
  it("formats case numbers, sizes, money and times", () => {
    expect(shortCaseNumber("00001042")).toBe("#1042");
    expect(fileSize(1536)).toBe("1.5 KB");
    expect(formatMoney(620, "USD")).toBe("$620.00");
    const now = new Date("2026-11-24T12:00:00Z");
    expect(timeAgo("2026-11-24T11:59:50Z", now)).toBe("just now");
    expect(timeAgo("2026-11-24T09:00:00Z", now)).toBe("3 hours ago");
  });
});

describe("notification categories", () => {
  it("are all portal keys", () => {
    for (const c of Object.values(CATEGORIES))
      expect(c.key).toMatch(/^client-portal\./);
  });
});

describe("form submissions", () => {
  const form: PortalForm = toPortalForm(
    {
      id: 7,
      title: "Access request",
      submitButtonLabel: "Send",
      confirmationMessage: {
        root: {
          children: [{ type: "paragraph", children: [{ text: "Thanks!" }] }],
        },
      },
      fields: [
        { blockType: "text", name: "system", label: "System", required: true },
        { blockType: "email", name: "manager", label: "Manager email" },
        {
          blockType: "select",
          name: "level",
          label: "Level",
          options: [{ label: "Read", value: "read" }],
        },
        {
          blockType: "checkbox",
          name: "agree",
          label: "I agree",
          required: true,
        },
        {
          blockType: "message",
          message: {
            root: {
              children: [
                { type: "paragraph", children: [{ text: "Be specific." }] },
              ],
            },
          },
        },
        { blockType: "payment", name: "x" },
      ],
    },
    { form_id: "7", action: "case", title: null, description: null },
  );

  it("maps Payload blocks the portal can render", () => {
    expect(form.fields.map((f) => f.blockType)).toEqual([
      "text",
      "email",
      "select",
      "checkbox",
      "message",
    ]);
    expect(form.confirmation).toBe("Thanks!");
    expect(form.fields[4]?.text).toBe("Be specific.");
    expect(lexicalText(null)).toBe("");
  });

  it("validates required, email, select and checkbox fields", () => {
    expect(validateSubmission(form, {}).error).toMatch(/System is required/);
    expect(
      validateSubmission(form, {
        system: "Billing",
        manager: "nope",
        agree: true,
      }).error,
    ).toMatch(/valid email/);
    expect(
      validateSubmission(form, {
        system: "Billing",
        level: "admin",
        agree: true,
      }).error,
    ).toMatch(/options/);
    expect(
      validateSubmission(form, { system: "Billing", agree: false }).error,
    ).toMatch(/I agree is required/);
    const ok = validateSubmission(form, {
      system: " Billing ",
      level: "read",
      agree: true,
    });
    expect(ok.error).toBeNull();
    expect(ok.answers).toEqual([
      { field: "system", label: "System", value: "Billing" },
      { field: "manager", label: "Manager email", value: "" },
      { field: "level", label: "Level", value: "read" },
      { field: "agree", label: "I agree", value: "Yes" },
    ]);
  });
});
