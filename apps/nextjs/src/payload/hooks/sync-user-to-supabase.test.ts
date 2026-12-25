import type { CollectionBeforeChangeHook } from "payload";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { syncUserToSupabase } from "./sync-user-to-supabase";

// Fake service-role client: records auth.admin.updateUserById + the profiles
// update so each test can assert exactly what was written to Supabase.
const updateUserById =
  vi.fn<
    (
      id: string,
      attrs: Record<string, unknown>,
    ) => Promise<{ error: { code?: string; message: string } | null }>
  >();
const profileUpdate = vi.fn<(values: Record<string, unknown>) => void>();
const profileEq = vi.fn<
  (
    col: string,
    id: string,
  ) => Promise<{
    data?: { display_name: string } | null;
    error: { message: string } | null;
  }>
>();
const rpc =
  vi.fn<
    (
      fn: string,
      args: Record<string, unknown>,
    ) => Promise<{ error: { code?: string; message: string } | null }>
  >();

vi.mock("../../lib/supabase/admin", () => ({
  createAdminClient: () => ({
    auth: {
      admin: {
        updateUserById: (id: string, attrs: Record<string, unknown>) =>
          updateUserById(id, attrs),
      },
    },
    rpc: (fn: string, args: Record<string, unknown>) => rpc(fn, args),
    from: (table: string) => {
      if (table === "kit_roles") {
        return {
          select: () =>
            Promise.resolve({
              data: [
                { key: "owner", kind: "staff", based_on: null },
                { key: "admin", kind: "staff", based_on: null },
                { key: "editor", kind: "staff", based_on: null },
                { key: "author", kind: "staff", based_on: null },
                { key: "member", kind: "member", based_on: null },
                { key: "reviewer", kind: "staff", based_on: "editor" },
              ],
              error: null,
            }),
        };
      }
      if (table !== "profiles") throw new Error(`unexpected table ${table}`);
      return {
        update: (values: Record<string, unknown>) => {
          profileUpdate(values);
          return {
            eq: (col: string, id: string) => ({
              select: () => ({ maybeSingle: () => profileEq(col, id) }),
            }),
          };
        },
      };
    },
  }),
}));

const ORIGINAL = {
  id: 1,
  supabaseUserId: "auth-123",
  email: "old@example.com",
  displayName: "Old Name",
  phone: "+1 555 0100",
  jobTitle: "Engineer",
  role: "member",
};

// ORIGINAL without `role`: an edit that doesn't touch the role.
const { role: _role, ...FIELDS } = ORIGINAL;

// A people manager (Admin's defaults) and an owner.
const ADMIN = { id: 9, role: "admin", roles: ["admin"] };
const OWNER = { id: 9, role: "owner", roles: ["admin"] };

function run(
  data: Record<string, unknown>,
  opts: {
    operation?: "create" | "update";
    user?: unknown;
    context?: Record<string, unknown>;
    originalDoc?: Record<string, unknown>;
  } = {},
) {
  const hook = syncUserToSupabase as unknown as CollectionBeforeChangeHook;
  return Promise.resolve(
    hook({
      data,
      originalDoc: opts.originalDoc ?? ORIGINAL,
      operation: opts.operation ?? "update",
      req: {
        user: "user" in opts ? opts.user : ADMIN,
        context: opts.context ?? {},
        payload: { logger: { info: vi.fn() } },
      },
    } as unknown as Parameters<CollectionBeforeChangeHook>[0]),
  ) as Promise<unknown>;
}

describe("syncUserToSupabase", () => {
  beforeEach(() => {
    updateUserById.mockReset().mockResolvedValue({ error: null });
    profileUpdate.mockReset();
    profileEq.mockReset().mockResolvedValue({ error: null });
    rpc.mockReset().mockResolvedValue({ error: null });
  });

  it("writes an admin email change through to Supabase Auth, pre-confirmed", async () => {
    await run({ ...FIELDS, email: "new@example.com" });
    expect(updateUserById).toHaveBeenCalledWith("auth-123", {
      email: "new@example.com",
      email_confirm: true,
    });
    expect(profileUpdate).not.toHaveBeenCalled();
  });

  it("ignores a case-only email difference", async () => {
    await run({ ...FIELDS, email: "OLD@example.com" });
    expect(updateUserById).not.toHaveBeenCalled();
  });

  it("syncs display name, phone and job title to profiles + user_metadata", async () => {
    await run({
      ...FIELDS,
      displayName: "New Name",
      phone: "+44 7700 900123",
      jobTitle: "",
    });
    expect(updateUserById).toHaveBeenCalledWith("auth-123", {
      user_metadata: { display_name: "New Name", phone: "+44 7700 900123" },
    });
    expect(profileUpdate).toHaveBeenCalledWith({
      display_name: "New Name",
      phone: "+44 7700 900123",
      title: null,
    });
    expect(profileEq).toHaveBeenCalledWith("id", "auth-123");
  });

  it("saves first and last name, and takes the display name that followed", async () => {
    profileEq.mockResolvedValue({
      data: { display_name: "Ada Lovelace" },
      error: null,
    });
    const out = await run({ firstName: " Ada ", lastName: "Lovelace" });
    expect(profileUpdate).toHaveBeenCalledWith({
      first_name: "Ada",
      last_name: "Lovelace",
    });
    expect(out).toMatchObject({ displayName: "Ada Lovelace" });
    expect(updateUserById).toHaveBeenCalledWith("auth-123", {
      user_metadata: { display_name: "Ada Lovelace" },
    });
  });

  it("leaves a chosen display name alone when only the names change", async () => {
    profileEq.mockResolvedValue({
      data: { display_name: "Old Name" },
      error: null,
    });
    const out = await run({ firstName: "Ada" });
    expect(out).not.toHaveProperty("displayName");
    expect(updateUserById).not.toHaveBeenCalled();
  });

  it("only diffs keys present in a partial update", async () => {
    await run({ phone: "+1 555 0199" });
    expect(updateUserById).toHaveBeenCalledWith("auth-123", {
      user_metadata: { phone: "+1 555 0199" },
    });
    expect(profileUpdate).toHaveBeenCalledWith({ phone: "+1 555 0199" });
  });

  it("does nothing when no synced field changed", async () => {
    await run({ ...FIELDS, bio: "hello" });
    expect(updateUserById).not.toHaveBeenCalled();
    expect(profileUpdate).not.toHaveBeenCalled();
  });

  it.each([
    ["a create", { operation: "create" as const }],
    ["a server-side write (no req.user)", { user: undefined }],
    [
      "a write flagged skipSupabaseSync",
      { context: { skipSupabaseSync: true } },
    ],
    ["an unlinked row", { originalDoc: { ...ORIGINAL, supabaseUserId: null } }],
    [
      "a trashed row",
      { originalDoc: { ...ORIGINAL, deletedAt: "2026-01-01T00:00:00Z" } },
    ],
  ])("skips %s", async (_label, opts) => {
    await run({ ...ORIGINAL, email: "new@example.com" }, opts);
    expect(updateUserById).not.toHaveBeenCalled();
  });

  it("surfaces a taken email as a 409 and aborts the save", async () => {
    updateUserById.mockResolvedValue({
      error: { code: "email_exists", message: "exists" },
    });
    await expect(
      run({ ...ORIGINAL, email: "taken@example.com" }),
    ).rejects.toMatchObject({ status: 409 });
  });

  it("refuses to clear a linked user's email", async () => {
    await expect(run({ ...ORIGINAL, email: "" })).rejects.toMatchObject({
      status: 400,
    });
  });

  describe("the role (Roles & Permissions)", () => {
    it("sets a changed role through kit_set_user_role and derives roles[]", async () => {
      const data = (await run({ ...FIELDS, role: "editor" })) as {
        roles?: string[];
      };
      expect(rpc).toHaveBeenCalledWith("kit_set_user_role", {
        _user: "auth-123",
        _role: "editor",
      });
      expect(data.roles).toEqual(["editor"]);
      // is_staff follows the role in the database, not here.
      expect(profileUpdate).not.toHaveBeenCalled();
    });

    it("maps a custom role's legacy roles[] through its base", async () => {
      const data = (await run({ ...FIELDS, role: "reviewer" })) as {
        roles?: string[];
      };
      expect(data.roles).toEqual(["editor"]);
    });

    it("does nothing when the role didn't change", async () => {
      await run({ ...ORIGINAL });
      expect(rpc).not.toHaveBeenCalled();
    });

    it("maps a changed legacy roles[] (older API clients) to the role", async () => {
      const data = (await run(
        { ...FIELDS, roles: ["editor"] },
        { originalDoc: { ...ORIGINAL, roles: ["member"] } },
      )) as { roles?: string[] };
      expect(rpc).toHaveBeenCalledWith("kit_set_user_role", {
        _user: "auth-123",
        _role: "editor",
      });
      expect(data.roles).toEqual(["editor"]);
    });

    it("ignores roles[] re-sent unchanged by the /admin form", async () => {
      await run(
        { ...FIELDS, roles: ["member"] },
        { originalDoc: { ...ORIGINAL, roles: ["member"] } },
      );
      expect(rpc).not.toHaveBeenCalled();
    });

    it("refuses role changes from someone who can't manage people", async () => {
      await expect(
        run(
          { ...FIELDS, role: "author" },
          { user: { id: 9, role: "editor", roles: ["editor"] } },
        ),
      ).rejects.toMatchObject({ status: 403 });
      expect(rpc).not.toHaveBeenCalled();
    });

    it("only owners grant or remove Admin and Owner", async () => {
      await expect(run({ ...FIELDS, role: "admin" })).rejects.toMatchObject({
        status: 403,
      });
      await expect(
        run(
          { ...FIELDS, role: "editor" },
          { originalDoc: { ...ORIGINAL, role: "admin" } },
        ),
      ).rejects.toMatchObject({ status: 403 });
      await run({ ...FIELDS, role: "admin" }, { user: OWNER });
      expect(rpc).toHaveBeenCalledWith("kit_set_user_role", {
        _user: "auth-123",
        _role: "admin",
      });
    });

    it("refuses people changing their own role unless they're an owner", async () => {
      await expect(
        run(
          { ...FIELDS, role: "editor" },
          { originalDoc: { ...ORIGINAL, id: 9, role: "author" } },
        ),
      ).rejects.toMatchObject({ status: 403 });
    });

    it("surfaces the database's refusal (e.g. the last owner)", async () => {
      rpc.mockResolvedValue({
        error: {
          code: "P0001",
          message: "There must always be at least one owner.",
        },
      });
      await expect(
        run(
          { ...FIELDS, role: "admin" },
          { user: OWNER, originalDoc: { ...ORIGINAL, role: "owner" } },
        ),
      ).rejects.toMatchObject({ status: 400 });
    });
  });

  it("surfaces a profiles write failure", async () => {
    profileEq.mockResolvedValue({ error: { message: "nope" } });
    await expect(
      run({ ...ORIGINAL, phone: "+1 555 0123" }),
    ).rejects.toMatchObject({ status: 502 });
  });
});
