/**
 * staff_member_previews — staff previewing a workspace as its members see it
 * (supabase/migrations/20261202180000_staff_member_preview.sql,
 * docs/WORKSPACES.md → Previewing a workspace).
 *
 * Only staff can start a preview; it belongs to the session that started it
 * (another sign-in of the same person sees none); the table itself is
 * unreadable. Same env as rls.test.ts (pnpm test:rls).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  admin,
  anonClient,
  anonymousUser,
  createUser,
  signIn,
  testEmail,
} from "./helpers";

const staffEmail = testEmail("smp-staff");
const memberEmail = testEmail("smp-member");
const users: string[] = [];
let orgId = "";
const stamp = Date.now();

beforeAll(async () => {
  const staffId = await createUser(staffEmail);
  const memberId = await createUser(memberEmail);
  users.push(staffId, memberId);
  const { error } = await admin
    .from("profiles")
    .update({ is_staff: true })
    .eq("id", staffId);
  if (error) throw error;

  const member = await signIn(memberEmail);
  const created = await member.rpc("create_workspace", {
    _name: `Preview Co ${stamp}`,
    _slug: `preview-co-${stamp}`,
  });
  if (created.error) throw created.error;
  orgId = created.data.id;
});

afterAll(async () => {
  if (orgId) await admin.from("organizations").delete().eq("id", orgId);
  for (const id of users) await admin.auth.admin.deleteUser(id);
});

describe("staff member preview", () => {
  it("staff start, read and end a preview in their own session only", async () => {
    const staff = await signIn(staffEmail);
    const otherSession = await signIn(staffEmail);

    const before = await staff.rpc("staff_member_preview_org");
    expect(before.error).toBeNull();
    expect(before.data).toBeNull();

    const set = await staff.rpc("set_staff_member_preview", { _org: orgId });
    expect(set.error).toBeNull();
    const during = await staff.rpc("staff_member_preview_org");
    expect(during.data).toBe(orgId);

    // A separate sign-in of the same person isn't previewing.
    const elsewhere = await otherSession.rpc("staff_member_preview_org");
    expect(elsewhere.data).toBeNull();

    // The table is never readable or writable through the API.
    const rows = await staff.from("staff_member_previews").select("*");
    expect(rows.data ?? []).toEqual([]);

    const end = await staff.rpc("set_staff_member_preview", {
      _org: null as unknown as string,
    });
    expect(end.error).toBeNull();
    const after = await staff.rpc("staff_member_preview_org");
    expect(after.data).toBeNull();
  });

  it("refuses an unknown workspace", async () => {
    const staff = await signIn(staffEmail);
    const res = await staff.rpc("set_staff_member_preview", {
      _org: "00000000-0000-0000-0000-000000000000",
    });
    expect(res.error?.code).toBe("P0002");
  });

  it("refuses members, anonymous users and the anon role", async () => {
    const member = await signIn(memberEmail);
    const asMember = await member.rpc("set_staff_member_preview", {
      _org: orgId,
    });
    expect(asMember.error?.code).toBe("42501");
    const readAsMember = await member.rpc("staff_member_preview_org");
    expect(readAsMember.data ?? null).toBeNull();

    // Apps that turn anonymous sign-ins off have no anonymous session to
    // probe with: the refusal itself is the protection. The full check still
    // runs where they are on.
    const anonymous = await anonymousUser().catch((e: unknown) => {
      expect((e as { code?: string }).code).toBe("anonymous_provider_disabled");
      return null;
    });
    if (anonymous) {
      const asAnonymous = await anonymous.rpc("set_staff_member_preview", {
        _org: orgId,
      });
      expect(asAnonymous.error?.code).toBe("42501");
    }

    const asAnon = await anonClient().rpc("set_staff_member_preview", {
      _org: orgId,
    });
    expect(asAnon.error).not.toBeNull();
  });
});
