import { describe, expect, it } from "vitest";

import {
  passwordResetByAdminEmail,
  passwordSetByAdminEmail,
} from "./security-notices";

describe("security notices", () => {
  it("links the reset page in the admin-sent reset email", () => {
    const link =
      "https://app.example.com/confirm-email?token_hash=abc&type=recovery&next=/reset-password";
    const email = passwordResetByAdminEmail({
      email: "lena@example.com",
      link,
    });
    expect(email.subject).toBe("Set a new password");
    expect(email.text).toContain(`Choose a new password: ${link}`);
    // The link is escaped for HTML, and nothing says the account is at risk.
    expect(email.html).toContain(
      '<a href="https://app.example.com/confirm-email?token_hash=abc&amp;type=recovery&amp;next=/reset-password">Choose a new password</a>',
    );
    expect(email.text).toContain("you can ignore this email");
    expect(email.text).not.toContain("someone may have access");
  });

  it("keeps the standard footer on the admin-set password notice", () => {
    const email = passwordSetByAdminEmail({ email: "lena@example.com" });
    expect(email.subject).toBe("Your password was changed");
    expect(email.text).toContain("someone may have access to it");
    expect(email.html).not.toContain("<a ");
  });
});
