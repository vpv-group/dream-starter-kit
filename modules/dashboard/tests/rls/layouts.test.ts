/**
 * Dashboard layouts (001_layouts.sql), run by the kit's `pnpm test:rls`:
 * each person reads and writes only their own layout rows, anonymous users
 * save nothing, everyone signed in reads the site default and only staff
 * change it.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { Database } from "@acme/api/types";
import {
  admin,
  anonClient,
  anonymousUser,
  createUser,
  signIn,
  testEmail,
} from "@acme/rls-tests/helpers";

type Client = SupabaseClient<Database>;

const emails = {
  alice: testEmail("dash-alice"),
  bob: testEmail("dash-bob"),
  staff: testEmail("dash-staff"),
};
const ids = { alice: "", bob: "", staff: "" };
const clients = {} as Record<keyof typeof emails, Client>;
let aliceOrg = "";
let previousDefault:
  Database["public"]["Tables"]["mod_dashboard_defaults"]["Row"] | null = null;

const layout = (w: string, size = "1x1") => ({ v: 1, items: [{ w, size }] });

beforeAll(async () => {
  ids.alice = await createUser(emails.alice);
  ids.bob = await createUser(emails.bob);
  ids.staff = await createUser(emails.staff);
  const promote = await admin
    .from("profiles")
    .update({ is_staff: true })
    .eq("id", ids.staff);
  if (promote.error) throw promote.error;
  for (const key of Object.keys(emails) as (keyof typeof emails)[]) {
    clients[key] = await signIn(emails[key]);
  }
  const created = await clients.alice.rpc("create_workspace", {
    _name: `Dash Co ${Date.now()}`,
    _slug: `dash-co-${Date.now()}`,
  });
  if (created.error) throw created.error;
  aliceOrg = created.data.id;

  // The site default is a singleton; keep whatever was there.
  const existing = await admin
    .from("mod_dashboard_defaults")
    .select("*")
    .is("org_id", null)
    .maybeSingle();
  previousDefault = existing.data;
  await admin.from("mod_dashboard_defaults").delete().is("org_id", null);
});

afterAll(async () => {
  await admin.from("mod_dashboard_defaults").delete().is("org_id", null);
  if (previousDefault) {
    await admin.from("mod_dashboard_defaults").insert(previousDefault);
  }
  if (aliceOrg) await admin.from("organizations").delete().eq("id", aliceOrg);
  for (const id of Object.values(ids)) {
    if (id) await admin.auth.admin.deleteUser(id);
  }
});

describe("mod_dashboard_layouts", () => {
  it("lets a person save one Personal and one per-workspace layout", async () => {
    const personal = await clients.alice
      .from("mod_dashboard_layouts")
      .insert({ org_id: null, layout: layout("reminders:main") })
      .select("user_id")
      .single();
    expect(personal.error).toBeNull();
    expect(personal.data?.user_id).toBe(ids.alice);

    const workspace = await clients.alice
      .from("mod_dashboard_layouts")
      .insert({ org_id: aliceOrg, layout: layout("chat:main", "2x1") });
    expect(workspace.error).toBeNull();

    // A second Personal row is refused (nulls not distinct); upsert updates.
    const dup = await clients.alice
      .from("mod_dashboard_layouts")
      .insert({ org_id: null, layout: layout("chat:main") });
    expect(dup.error).not.toBeNull();

    const upsert = await clients.alice
      .from("mod_dashboard_layouts")
      .upsert(
        { user_id: ids.alice, org_id: null, layout: layout("chat:main") },
        { onConflict: "user_id,org_id" },
      );
    expect(upsert.error).toBeNull();

    const mine = await clients.alice.from("mod_dashboard_layouts").select("*");
    expect(mine.data).toHaveLength(2);
  });

  it("hides and protects other people's layouts", async () => {
    const seen = await clients.bob
      .from("mod_dashboard_layouts")
      .select("id")
      .eq("user_id", ids.alice);
    expect(seen.data).toEqual([]);

    const forged = await clients.bob
      .from("mod_dashboard_layouts")
      .insert({ user_id: ids.alice, org_id: aliceOrg, layout: layout("x:y") });
    expect(forged.error).not.toBeNull();

    const changed = await clients.bob
      .from("mod_dashboard_layouts")
      .update({ layout: layout("x:y") })
      .eq("user_id", ids.alice)
      .select("id");
    expect(changed.data).toEqual([]);

    const deleted = await clients.bob
      .from("mod_dashboard_layouts")
      .delete()
      .eq("user_id", ids.alice)
      .select("id");
    expect(deleted.data).toEqual([]);

    const still = await admin
      .from("mod_dashboard_layouts")
      .select("layout")
      .eq("user_id", ids.alice);
    expect(still.data).toHaveLength(2);
  });

  it("doesn't let staff read members' layouts either", async () => {
    const seen = await clients.staff
      .from("mod_dashboard_layouts")
      .select("id")
      .eq("user_id", ids.alice);
    expect(seen.data).toEqual([]);
  });

  it("refuses a layout without an items array", async () => {
    const bad = await clients.bob
      .from("mod_dashboard_layouts")
      .insert({ org_id: null, layout: { v: 1 } });
    expect(bad.error).not.toBeNull();
  });

  it("refuses anonymous visitors and anonymous users", async () => {
    const anon = await anonClient()
      .from("mod_dashboard_layouts")
      .insert({ org_id: null, layout: layout("chat:main") });
    expect(anon.error).not.toBeNull();

    const guest = await anonymousUser();
    const saved = await guest
      .from("mod_dashboard_layouts")
      .insert({ org_id: null, layout: layout("chat:main") });
    expect(saved.error).not.toBeNull();
    const { data: session } = await guest.auth.getUser();
    if (session.user) await admin.auth.admin.deleteUser(session.user.id);
  });
});

describe("mod_dashboard_defaults", () => {
  it("lets staff set the site default and everyone signed in read it", async () => {
    const saved = await clients.staff.from("mod_dashboard_defaults").upsert(
      {
        org_id: null,
        layout: layout("billing:main", "2x1"),
        updated_by: ids.staff,
      },
      { onConflict: "org_id" },
    );
    expect(saved.error).toBeNull();

    const read = await clients.bob
      .from("mod_dashboard_defaults")
      .select("layout")
      .is("org_id", null)
      .single();
    expect(read.error).toBeNull();
    expect(read.data?.layout).toEqual(layout("billing:main", "2x1"));
  });

  it("refuses members writing defaults", async () => {
    const insert = await clients.alice
      .from("mod_dashboard_defaults")
      .insert({ org_id: aliceOrg, layout: layout("x:y") });
    expect(insert.error).not.toBeNull();

    const update = await clients.alice
      .from("mod_dashboard_defaults")
      .update({ layout: layout("x:y") })
      .is("org_id", null)
      .select("id");
    expect(update.data).toEqual([]);

    const del = await clients.alice
      .from("mod_dashboard_defaults")
      .delete()
      .is("org_id", null)
      .select("id");
    expect(del.data).toEqual([]);
  });

  it("shows a workspace default only to that workspace's members", async () => {
    const row = await admin
      .from("mod_dashboard_defaults")
      .insert({ org_id: aliceOrg, layout: layout("chat:main") });
    expect(row.error).toBeNull();

    const member = await clients.alice
      .from("mod_dashboard_defaults")
      .select("id")
      .eq("org_id", aliceOrg);
    expect(member.data).toHaveLength(1);

    const outsider = await clients.bob
      .from("mod_dashboard_defaults")
      .select("id")
      .eq("org_id", aliceOrg);
    expect(outsider.data).toEqual([]);
  });

  it("refuses anonymous visitors", async () => {
    const read = await anonClient().from("mod_dashboard_defaults").select("id");
    expect(read.data ?? []).toEqual([]);
  });
});

describe("cascades", () => {
  it("removes a person's layouts with their account", async () => {
    const saved = await clients.bob
      .from("mod_dashboard_layouts")
      .insert({ org_id: null, layout: layout("chat:main") });
    expect(saved.error).toBeNull();
    const bobId = ids.bob;
    await admin.auth.admin.deleteUser(bobId);
    ids.bob = "";
    const left = await admin
      .from("mod_dashboard_layouts")
      .select("id")
      .eq("user_id", bobId);
    expect(left.data).toEqual([]);
  });

  it("removes a workspace's layouts with the workspace", async () => {
    await admin.from("organizations").delete().eq("id", aliceOrg);
    const left = await admin
      .from("mod_dashboard_layouts")
      .select("id")
      .eq("org_id", aliceOrg);
    expect(left.data).toEqual([]);
    const defaults = await admin
      .from("mod_dashboard_defaults")
      .select("id")
      .eq("org_id", aliceOrg);
    expect(defaults.data).toEqual([]);
    aliceOrg = "";
  });
});
