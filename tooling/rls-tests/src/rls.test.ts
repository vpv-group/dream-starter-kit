/**
 * RLS isolation regression — the security gate for the whole kit.
 *
 * Proves that Row-Level Security stops user B from reading or writing user A's
 * rows. Runs against a LIVE local Supabase (`supabase start`) or CI service.
 *
 *   pnpm test:rls          # from repo root
 *
 * Requires env (loaded from .env): NEXT_PUBLIC_SUPABASE_URL (or SUPABASE_URL),
 * NEXT_PUBLIC_SUPABASE_ANON_KEY (or SUPABASE_ANON_KEY), SUPABASE_SERVICE_ROLE_KEY.
 *
 * NOTE: Payload CMS content lives in a separate `cms` Postgres schema, OUTSIDE
 * RLS by design (access is enforced by Payload, not Postgres). It is intentionally
 * not covered here — this gate protects the RLS-governed `public` (app) tables.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { Database } from "@acme/api/types";

import { installed } from "./installed";

const has = {
  chat: installed("chat"),
  reminders: installed("reminders"),
  billing: installed("billing"),
  stripe: installed("billing-adapter-stripe"),
  notifications: installed("notifications"),
};

const rawUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL;
const rawAnon =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.SUPABASE_ANON_KEY;
const rawService = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!rawUrl || !rawAnon || !rawService) {
  throw new Error(
    "test:rls requires NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, " +
      "and SUPABASE_SERVICE_ROLE_KEY. Run `supabase start` and copy the printed " +
      "keys into .env.",
  );
}
const SUPABASE_URL = rawUrl;
const ANON_KEY = rawAnon;
const SERVICE_KEY = rawService;

const noPersist = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient<Database>(SUPABASE_URL, SERVICE_KEY, noPersist);

const stamp = Date.now();
const userA = { email: `rls-a-${stamp}@test.local`, password: "password123!" };
const userB = { email: `rls-b-${stamp}@test.local`, password: "password123!" };

let aId = "";
let bId = "";
let clientA: SupabaseClient<Database>;
let clientB: SupabaseClient<Database>;
let threadAId = "";
let reminderAId = "";
let orgAId = "";
let msgAId = "";
let notifAId = "";
let tagId = "";
let favAId = "";

async function createUser(email: string, password: string): Promise<string> {
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (error) throw error;
  return data.user.id;
}

async function signIn(
  email: string,
  password: string,
): Promise<SupabaseClient<Database>> {
  const client = createClient<Database>(SUPABASE_URL, ANON_KEY, noPersist);
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return client;
}

beforeAll(async () => {
  aId = await createUser(userA.email, userA.password);
  bId = await createUser(userB.email, userB.password);
  clientA = await signIn(userA.email, userA.password);
  clientB = await signIn(userB.email, userB.password);

  // As A: create owner-scoped rows (exercises the INSERT WITH CHECK policies).
  if (has.chat) {
    const thread = await clientA
      .from("mod_chat_threads")
      .insert({ user_id: aId, title: "A private thread" })
      .select()
      .single();
    expect(thread.error).toBeNull();
    if (!thread.data) throw new Error("chat_threads insert returned no row");
    threadAId = thread.data.id;
  }

  if (has.reminders) {
    const reminder = await clientA
      .from("mod_reminders")
      .insert({
        user_id: aId,
        due_at: new Date(stamp + 86_400_000).toISOString(),
        channel: "push",
      })
      .select()
      .single();
    expect(reminder.error).toBeNull();
    if (!reminder.data) throw new Error("reminders insert returned no row");
    reminderAId = reminder.data.id;
  }

  // As service role: give A an active subscription (webhook-style write).
  if (has.billing) {
    await admin
      .from("mod_billing_products")
      .upsert({ id: "prod_rls", name: "RLS Test" });
    await admin.from("mod_billing_prices").upsert({
      id: "price_rls",
      product_id: "prod_rls",
      active: true,
      unit_amount: 100,
      currency: "usd",
      type: "recurring",
      interval: "month",
    });
    await admin.from("mod_billing_subscriptions").upsert({
      id: `sub_rls_${stamp}`,
      user_id: aId,
      price_id: "price_rls",
      status: "active",
    });
  }

  // As A: an organization. The on_organization_created trigger (SECURITY
  // DEFINER) auto-enrolls A as an 'owner' member — this is what makes the
  // relational org/membership/invitation policies (is_org_member/is_org_admin)
  // grant A access in the first place.
  const org = await clientA
    .from("organizations")
    .insert({ name: "A's org", owner_id: aId })
    .select()
    .single();
  expect(org.error).toBeNull();
  if (!org.data) throw new Error("organizations insert returned no row");
  orgAId = org.data.id;

  // As A: a message under A's own thread. chat_messages' policy is INDIRECT —
  // it authorizes via ownership of the parent chat_thread, not a user_id column.
  if (has.chat) {
    const msg = await clientA
      .from("mod_chat_messages")
      .insert({ thread_id: threadAId, role: "user", content: "hello" })
      .select()
      .single();
    expect(msg.error).toBeNull();
    if (!msg.data) throw new Error("chat_messages insert returned no row");
    msgAId = msg.data.id;
  }

  // As A: owner-scoped push token + file metadata rows.
  if (has.notifications) {
    await clientA
      .from("mod_notifications_push_tokens")
      .insert({ user_id: aId, token: `ExpoTok-${stamp}`, platform: "ios" });
  }
  await clientA.from("files").insert({
    user_id: aId,
    path: `${aId}/avatar.png`,
    mime_type: "image/png",
  });

  // As A: a content favorite (own-row RLS; the table anon users may also write).
  const fav = await clientA
    .from("content_favorites")
    .insert({ user_id: aId, collection: "posts", item_id: `rls-post-${stamp}` })
    .select()
    .single();
  expect(fav.error).toBeNull();
  if (!fav.data) throw new Error("content_favorites insert returned no row");
  favAId = fav.data.id;

  // As service role: a customer row and a notification for A (these are written
  // by the server/webhook, never by clients — RLS only grants read-own).
  if (has.billing) {
    await admin
      .from("mod_billing_customers")
      .insert({ user_id: aId, stripe_customer_id: `cus_rls_${stamp}` });
    await admin.from("mod_billing_customer_links").insert({
      user_id: aId,
      provider: "stripe",
      provider_customer_id: `cus_rls_${stamp}`,
    });
  }
  if (has.notifications) {
    const notif = await admin
      .from("mod_notifications")
      .insert({ user_id: aId, type: "reminder", title: "Hi" })
      .select()
      .single();
    if (!notif.data) throw new Error("notifications insert returned no row");
    notifAId = notif.data.id;
  }

  // A tag definition + a link assigning it to A (service-role written).
  const tag = await admin
    .from("tags")
    .insert({ name: `rls-tag-${stamp}`, is_system: false })
    .select()
    .single();
  if (!tag.data) throw new Error("tags insert returned no row");
  tagId = tag.data.id;
  await admin.from("user_tags").insert({ user_id: aId, tag_id: tagId });
});

afterAll(async () => {
  if (has.billing) {
    await admin.from("mod_billing_subscriptions").delete().eq("user_id", aId);
    await admin.from("mod_billing_subscriptions").delete().eq("user_id", bId);
    await admin.from("mod_billing_customers").delete().eq("user_id", aId);
    await admin.from("mod_billing_customer_links").delete().eq("user_id", aId);
  }
  if (orgAId) await admin.from("organizations").delete().eq("id", orgAId); // cascades memberships + invitations
  if (has.notifications) {
    await admin.from("mod_notifications").delete().eq("user_id", aId);
    await admin
      .from("mod_notifications_push_tokens")
      .delete()
      .eq("user_id", aId);
  }
  if (tagId) await admin.from("tags").delete().eq("id", tagId); // cascades user_tags
  await admin.from("files").delete().eq("user_id", aId);
  if (threadAId)
    await admin.from("mod_chat_threads").delete().eq("id", threadAId); // cascades chat_messages
  if (reminderAId)
    await admin.from("mod_reminders").delete().eq("id", reminderAId);
  if (aId) await admin.auth.admin.deleteUser(aId);
  if (bId) await admin.auth.admin.deleteUser(bId);
});

describe("RLS: a user only sees their own rows", () => {
  it.skipIf(!has.chat)("A can read A's own chat thread", async () => {
    const { data, error } = await clientA
      .from("mod_chat_threads")
      .select("*")
      .eq("id", threadAId);
    expect(error).toBeNull();
    expect(data).toHaveLength(1);
  });

  it.skipIf(!has.chat)("B cannot read A's chat thread", async () => {
    const { data, error } = await clientB
      .from("mod_chat_threads")
      .select("*")
      .eq("id", threadAId);
    expect(error).toBeNull(); // RLS filters silently — not an error, just no rows
    expect(data).toHaveLength(0);
  });

  it.skipIf(!has.reminders)("B cannot read A's reminder", async () => {
    const { data } = await clientB
      .from("mod_reminders")
      .select("*")
      .eq("id", reminderAId);
    expect(data).toHaveLength(0);
  });

  it.skipIf(!has.billing)("B cannot read A's subscription", async () => {
    const { data } = await clientB
      .from("mod_billing_subscriptions")
      .select("*")
      .eq("user_id", aId);
    expect(data).toHaveLength(0);
  });

  it.skipIf(!has.billing)("A can read A's own subscription", async () => {
    const { data } = await clientA
      .from("mod_billing_subscriptions")
      .select("*")
      .eq("user_id", aId);
    expect(data?.length ?? 0).toBeGreaterThanOrEqual(1);
  });
});

describe("RLS: a user cannot write into another user's rows", () => {
  it.skipIf(!has.chat)("B cannot insert a chat thread owned by A", async () => {
    const { error } = await clientB
      .from("mod_chat_threads")
      .insert({ user_id: aId, title: "intrusion" });
    expect(error).not.toBeNull(); // WITH CHECK (user_id = auth.uid()) rejects it
  });

  it.skipIf(!has.chat)(
    "B's UPDATE of A's chat thread does not change it",
    async () => {
      await clientB
        .from("mod_chat_threads")
        .update({ title: "hacked" })
        .eq("id", threadAId);
      const { data } = await admin
        .from("mod_chat_threads")
        .select("title")
        .eq("id", threadAId)
        .single();
      expect(data?.title).toBe("A private thread");
    },
  );

  it.skipIf(!has.chat)(
    "B's DELETE of A's chat thread affects zero rows",
    async () => {
      await clientB.from("mod_chat_threads").delete().eq("id", threadAId);
      const { count } = await admin
        .from("mod_chat_threads")
        .select("*", { count: "exact", head: true })
        .eq("id", threadAId);
      expect(count).toBe(1);
    },
  );
});

describe("RLS: public catalog is readable", () => {
  it.skipIf(!has.billing)("B can read the products catalog", async () => {
    const { data, error } = await clientB
      .from("mod_billing_products")
      .select("*");
    expect(error).toBeNull();
    expect(Array.isArray(data)).toBe(true);
  });
});

describe("RLS: profiles are private to their owner", () => {
  it("A can read A's own profile", async () => {
    const { data, error } = await clientA
      .from("profiles")
      .select("*")
      .eq("id", aId);
    expect(error).toBeNull();
    expect(data).toHaveLength(1);
  });

  it("B cannot read A's profile", async () => {
    const { data } = await clientB.from("profiles").select("*").eq("id", aId);
    expect(data).toHaveLength(0);
  });

  it("a user cannot escalate their own is_staff flag", async () => {
    // The UPDATE privilege is column-scoped to (display_name, avatar_url), so an
    // attempt to flip is_staff is rejected by Postgres and the value is unchanged.
    await clientB.from("profiles").update({ is_staff: true }).eq("id", bId);
    const { data } = await admin
      .from("profiles")
      .select("is_staff")
      .eq("id", bId)
      .single();
    expect(data?.is_staff).toBe(false);
  });

  it("a user can save their names but not mark their own sign-up complete", async () => {
    const saved = await clientB
      .from("profiles")
      .update({ first_name: " Bea ", last_name: "Tester" })
      .eq("id", bId)
      .select("first_name, last_name")
      .single();
    expect(saved.error).toBeNull();
    expect(saved.data).toEqual({ first_name: "Bea", last_name: "Tester" });

    const { error } = await clientB
      .from("profiles")
      .update({ signup_completed_at: new Date().toISOString() })
      .eq("id", bId);
    expect(error).not.toBeNull();
    const { data } = await admin
      .from("profiles")
      .select("signup_completed_at")
      .eq("id", bId)
      .single();
    expect(data?.signup_completed_at).toBeNull();
  });

  it("only a texted code verifies a phone, and changing it ends that log in", async () => {
    // A test number: supabase/config.toml → [auth.sms.test_otp].
    const phone = "+15555550105";
    const read = async () =>
      (
        await clientB
          .from("profiles")
          .select("phone, phone_verified_at")
          .eq("id", bId)
          .single()
      ).data;
    const logIn = () =>
      createClient<Database>(
        SUPABASE_URL,
        ANON_KEY,
        noPersist,
      ).auth.signInWithOtp({ phone, options: { shouldCreateUser: false } });

    // Typing the number proves nothing, and the date can't be claimed.
    await clientB.from("profiles").update({ phone }).eq("id", bId);
    expect(await read()).toEqual({ phone, phone_verified_at: null });
    const forged = await clientB
      .from("profiles")
      .update({ phone_verified_at: new Date().toISOString() })
      .eq("id", bId);
    expect(forged.error).not.toBeNull();
    expect((await logIn()).error).not.toBeNull();

    expect((await clientB.auth.updateUser({ phone })).error).toBeNull();
    const { error } = await clientB.auth.verifyOtp({
      phone,
      token: "123456",
      type: "phone_change",
    });
    expect(error).toBeNull();
    expect((await read())?.phone_verified_at).toBeTruthy();
    expect((await logIn()).error).toBeNull();

    // Spacing it differently keeps it; another number doesn't, for staff too.
    await clientB
      .from("profiles")
      .update({ phone: "+1 (555) 555-0105" })
      .eq("id", bId);
    expect((await read())?.phone_verified_at).toBeTruthy();
    await admin
      .from("profiles")
      .update({
        phone: "+1 555 555 0199",
        phone_verified_at: new Date().toISOString(),
      })
      .eq("id", bId);
    expect(await read()).toEqual({
      phone: "+1 555 555 0199",
      phone_verified_at: null,
    });
    expect((await logIn()).error).not.toBeNull();
    // The email log in is untouched.
    const { data } = await admin.auth.admin.getUserById(bId);
    expect(data.user?.email).toBeTruthy();
    expect(data.user?.phone).toBeFalsy();
  });

  it("the display name follows the names until the person picks their own", async () => {
    const update = async (patch: {
      first_name?: string;
      last_name?: string;
      display_name?: string;
    }) => {
      const { data } = await clientB
        .from("profiles")
        .update(patch)
        .eq("id", bId)
        .select("display_name")
        .single();
      return data?.display_name;
    };
    expect(await update({ display_name: "Bea Tester" })).toBe("Bea Tester");
    expect(await update({ last_name: "Changed" })).toBe("Bea Changed");
    expect(await update({ display_name: "Queen B" })).toBe("Queen B");
    expect(await update({ first_name: "Beatrice" })).toBe("Queen B");
  });
});

describe("RLS: organizations / memberships / invitations (relational)", () => {
  it("creating an org auto-enrolls the owner as an 'owner' member (trigger)", async () => {
    const { data, error } = await clientA
      .from("memberships")
      .select("role")
      .eq("org_id", orgAId)
      .eq("user_id", aId);
    expect(error).toBeNull();
    expect(data).toHaveLength(1);
    expect(data?.[0]?.role).toBe("owner");
  });

  it("A (a member) can read A's org", async () => {
    const { data } = await clientA
      .from("organizations")
      .select("*")
      .eq("id", orgAId);
    expect(data).toHaveLength(1);
  });

  it("B (a non-member) cannot read A's org", async () => {
    const { data } = await clientB
      .from("organizations")
      .select("*")
      .eq("id", orgAId);
    expect(data).toHaveLength(0);
  });

  it("B cannot read A's org memberships", async () => {
    const { data } = await clientB
      .from("memberships")
      .select("*")
      .eq("org_id", orgAId);
    expect(data).toHaveLength(0);
  });

  it("B (not an admin) cannot insert a membership into A's org", async () => {
    const { error } = await clientB
      .from("memberships")
      .insert({ org_id: orgAId, user_id: bId, role: "member" });
    expect(error).not.toBeNull(); // is_org_admin(org_id) is false for B
  });

  it("A (an admin) can create an invitation; B can neither read nor create one", async () => {
    const created = await clientA
      .from("invitations")
      .insert({ org_id: orgAId, email: "invitee@test.local", role: "member" })
      .select()
      .single();
    expect(created.error).toBeNull();
    expect(created.data).not.toBeNull();

    const readByB = await clientB
      .from("invitations")
      .select("*")
      .eq("org_id", orgAId);
    expect(readByB.data).toHaveLength(0);

    const writeByB = await clientB
      .from("invitations")
      .insert({ org_id: orgAId, email: "evil@test.local", role: "admin" });
    expect(writeByB.error).not.toBeNull();
  });
});

describe("profiles.email", () => {
  it("profiles.email mirrors the auth email and stays read-own", async () => {
    const own = await clientA
      .from("profiles")
      .select("email")
      .eq("id", aId)
      .single();
    expect(own.data?.email).toBe(userA.email);
    const other = await clientB.from("profiles").select("email").eq("id", aId);
    expect(other.data).toHaveLength(0);
  });
});

describe("auth_events: derived from the auth audit log, read-own", () => {
  it("records a sign-in for the user and never exposes it to others", async () => {
    // beforeAll signed both users in with a password → a 'login' audit entry each.
    const own = await clientA
      .from("auth_events")
      .select("action, category, email_kind")
      .eq("user_id", aId);
    expect(
      own.data?.some((e) => e.action === "login" && e.category === "session"),
    ).toBe(true);
    const others = await clientB
      .from("auth_events")
      .select("*")
      .eq("user_id", aId);
    expect(others.data).toHaveLength(0);
  });

  it("records auth emails without links or codes", async () => {
    await clientA.auth.resetPasswordForEmail(userA.email);
    const { data } = await admin
      .from("auth_events")
      .select("*")
      .eq("user_id", aId)
      .eq("category", "email");
    const evt = data?.find((e) => e.email_kind === "sign_in_or_recovery");
    expect(evt).toBeDefined();
    expect(evt?.email).toBe(userA.email);
    expect(JSON.stringify(evt)).not.toMatch(/token|code|http/i);
  });

  it("clients cannot write auth events", async () => {
    const { error } = await clientA.from("auth_events").insert({
      user_id: aId,
      action: "login",
      category: "session",
    });
    expect(error).not.toBeNull();
  });
});

describe("RLS: chat_messages inherit their thread's owner", () => {
  it.skipIf(!has.chat)("A can read A's own message", async () => {
    const { data, error } = await clientA
      .from("mod_chat_messages")
      .select("*")
      .eq("id", msgAId);
    expect(error).toBeNull();
    expect(data).toHaveLength(1);
  });

  it.skipIf(!has.chat)(
    "B cannot read a message inside A's thread",
    async () => {
      const { data } = await clientB
        .from("mod_chat_messages")
        .select("*")
        .eq("id", msgAId);
      expect(data).toHaveLength(0);
    },
  );

  it.skipIf(!has.chat)(
    "B cannot insert a message into A's thread",
    async () => {
      const { error } = await clientB
        .from("mod_chat_messages")
        .insert({ thread_id: threadAId, role: "user", content: "intrusion" });
      expect(error).not.toBeNull(); // the EXISTS-on-own-thread check fails for B
    },
  );
});

describe("RLS: notifications are private to their owner", () => {
  it.skipIf(!has.notifications)("A can read A's notification", async () => {
    const { data } = await clientA
      .from("mod_notifications")
      .select("*")
      .eq("id", notifAId);
    expect(data).toHaveLength(1);
  });

  it.skipIf(!has.notifications)(
    "A can mark A's own notification read",
    async () => {
      const { error } = await clientA
        .from("mod_notifications")
        .update({ read_at: new Date().toISOString() })
        .eq("id", notifAId);
      expect(error).toBeNull();
      const { data } = await admin
        .from("mod_notifications")
        .select("read_at")
        .eq("id", notifAId)
        .single();
      expect(data?.read_at).not.toBeNull();
    },
  );

  it.skipIf(!has.notifications)(
    "B cannot read or modify A's notification",
    async () => {
      const { data } = await clientB
        .from("mod_notifications")
        .select("*")
        .eq("id", notifAId);
      expect(data).toHaveLength(0);

      await clientB
        .from("mod_notifications")
        .update({ title: "hacked" })
        .eq("id", notifAId);
      const { data: after } = await admin
        .from("mod_notifications")
        .select("title")
        .eq("id", notifAId)
        .single();
      expect(after?.title).toBe("Hi");
    },
  );
});

describe("RLS: push_tokens and files are owner-scoped", () => {
  it.skipIf(!has.notifications)("B cannot read A's push token", async () => {
    const { data } = await clientB
      .from("mod_notifications_push_tokens")
      .select("*")
      .eq("user_id", aId);
    expect(data).toHaveLength(0);
  });

  it.skipIf(!has.notifications)(
    "B cannot register a push token owned by A",
    async () => {
      const { error } = await clientB
        .from("mod_notifications_push_tokens")
        .insert({ user_id: aId, token: `evil-${stamp}`, platform: "ios" });
      expect(error).not.toBeNull();
    },
  );

  it("B cannot read A's file metadata", async () => {
    const { data } = await clientB.from("files").select("*").eq("user_id", aId);
    expect(data).toHaveLength(0);
  });

  it("B cannot insert file metadata owned by A", async () => {
    const { error } = await clientB
      .from("files")
      .insert({ user_id: aId, path: `${aId}/evil.png` });
    expect(error).not.toBeNull();
  });
});

describe("RLS: customers are read-own (service-role written)", () => {
  it.skipIf(!has.billing)("A can read A's own customer row", async () => {
    const { data } = await clientA
      .from("mod_billing_customers")
      .select("*")
      .eq("user_id", aId);
    expect(data?.length ?? 0).toBeGreaterThanOrEqual(1);
  });

  it.skipIf(!has.billing)("B cannot read A's customer row", async () => {
    const { data } = await clientB
      .from("mod_billing_customers")
      .select("*")
      .eq("user_id", aId);
    expect(data).toHaveLength(0);
  });
});

describe("RLS: provider customer links are read-own", () => {
  it.skipIf(!has.billing)("A can read A's own link", async () => {
    const { data } = await clientA
      .from("mod_billing_customer_links")
      .select("*")
      .eq("user_id", aId);
    expect(data?.length ?? 0).toBeGreaterThanOrEqual(1);
  });

  it.skipIf(!has.billing)("B can't read A's link or write one", async () => {
    const { data } = await clientB
      .from("mod_billing_customer_links")
      .select("*")
      .eq("user_id", aId);
    expect(data).toHaveLength(0);
    const { error } = await clientB.from("mod_billing_customer_links").insert({
      user_id: bId,
      provider: "stripe",
      provider_customer_id: `cus_evil_${stamp}`,
    });
    expect(error).not.toBeNull();
  });
});

describe("RLS: billing-managed tags are server-only (deny-all)", () => {
  it.skipIf(!has.billing)(
    "clients read nothing and can't register a tag",
    async () => {
      const anon = createClient<Database>(SUPABASE_URL, ANON_KEY, noPersist);
      for (const client of [anon, clientA]) {
        const { data } = await client
          .from("mod_billing_managed_tags")
          .select("*");
        expect(data ?? []).toHaveLength(0);
      }
      const { error } = await clientA
        .from("mod_billing_managed_tags")
        .insert({ tag_id: tagId, tag_group: "status", value: "active" });
      expect(error).not.toBeNull();
    },
  );
});

describe("billing webhook functions refuse API callers", () => {
  // SECURITY DEFINER functions reachable over PostgREST: each checks its
  // caller (module SQL can't REVOKE EXECUTE).
  it.skipIf(!has.billing)(
    "anon and signed-in users can't purge the event ledger, claim events or apply purchases",
    async () => {
      const anon = createClient<Database>(SUPABASE_URL, ANON_KEY, noPersist);
      for (const client of [anon, clientA]) {
        const purge = await client.rpc("mod_billing_purge");
        expect(purge.error?.code).toBe("42501");
        const claim = await client.rpc("mod_billing_claim_webhook_event", {
          _id: `evt_rls_${stamp}`,
          _type: "product.updated",
        });
        expect(claim.error?.code).toBe("42501");
        const claim2 = await client.rpc("mod_billing_claim_event", {
          _provider: "stripe",
          _id: `evt_rls_${stamp}`,
          _type: "product.updated",
        });
        expect(claim2.error?.code).toBe("42501");
        const finish = await client.rpc("mod_billing_finish_event", {
          _provider: "stripe",
          _id: `evt_rls_${stamp}`,
          _ok: true,
        });
        expect(finish.error?.code).toBe("42501");
        // Granting yourself premium is the prize — it must be refused.
        const apply = await client.rpc("mod_billing_apply_subscription", {
          _row: {
            id: `sub_evil_${stamp}`,
            user_id: bId,
            status: "active",
          },
          _event_at: new Date().toISOString(),
        });
        expect(apply.error?.code).toBe("42501");
      }
    },
  );

  it.skipIf(!has.stripe)(
    "anon and signed-in users can't read or set the Stripe webhook secret",
    async () => {
      const anon = createClient<Database>(SUPABASE_URL, ANON_KEY, noPersist);
      for (const client of [anon, clientA]) {
        const read = await client.rpc(
          "mod_billing_adapter_stripe_webhook_secret",
        );
        expect(read.error?.code).toBe("42501");
        const write = await client.rpc(
          "mod_billing_adapter_stripe_set_webhook_secret",
          { _secret: "whsec_evil" },
        );
        expect(write.error?.code).toBe("42501");
      }
    },
  );
});

describe("RLS: user_tags are private to their owner", () => {
  it("A can read A's own tags", async () => {
    const { data, error } = await clientA
      .from("user_tags")
      .select("*")
      .eq("user_id", aId);
    expect(error).toBeNull();
    expect(data?.length ?? 0).toBeGreaterThanOrEqual(1);
  });

  it("B cannot read A's tags", async () => {
    const { data } = await clientB
      .from("user_tags")
      .select("*")
      .eq("user_id", aId);
    expect(data).toHaveLength(0);
  });

  it("B cannot assign a tag to A (no client write policy)", async () => {
    const { error } = await clientB
      .from("user_tags")
      .insert({ user_id: aId, tag_id: tagId });
    expect(error).not.toBeNull();
  });

  it("tag definitions are readable by any authenticated user", async () => {
    const { data, error } = await clientB
      .from("tags")
      .select("*")
      .eq("id", tagId);
    expect(error).toBeNull();
    expect(data).toHaveLength(1);
  });
});

describe("premium gating: only active/trialing subscriptions unlock premium", () => {
  // Mirrors billing's usePremium (modules/billing/src/hooks/use-premium.ts)
  // and its server getViewerEntitlement: the mod_billing_entitlements view
  // (security_invoker → RLS read-own on the ledger), premium entitlement,
  // newest expiry first. This pins the premium gate — RLS read-own AND the
  // view's status filter together — against B, who starts with nothing.
  const day = 86_400_000;

  async function premiumRow(client: SupabaseClient<Database>) {
    const { data, error } = await client
      .from("mod_billing_entitlements")
      .select("status, price_id, provider, store, expires_at")
      .eq("entitlement", "premium")
      .order("expires_at", { ascending: false, nullsFirst: true })
      .limit(1)
      .maybeSingle();
    expect(error).toBeNull();
    return data;
  }

  it.skipIf(!has.billing)(
    "returns nothing when the user has only canceled/past_due rows",
    async () => {
      await admin.from("mod_billing_subscriptions").insert([
        {
          id: `sub_b_canceled_${stamp}`,
          user_id: bId,
          price_id: "price_rls",
          status: "canceled",
          current_period_end: new Date(stamp - day).toISOString(),
        },
        {
          id: `sub_b_pastdue_${stamp}`,
          user_id: bId,
          price_id: "price_rls",
          status: "past_due",
          current_period_end: new Date(stamp - 2 * day).toISOString(),
        },
      ]);
      expect(await premiumRow(clientB)).toBeNull();
    },
  );

  it.skipIf(!has.billing)(
    "returns the newest active/trialing row once the user has one",
    async () => {
      await admin.from("mod_billing_subscriptions").insert([
        {
          id: `sub_b_active_${stamp}`,
          user_id: bId,
          price_id: "price_rls",
          status: "active",
          current_period_end: new Date(stamp + day).toISOString(),
        },
        {
          id: `sub_b_trialing_${stamp}`,
          user_id: bId,
          price_id: "price_rls",
          status: "trialing",
          current_period_end: new Date(stamp + 10 * day).toISOString(),
        },
      ]);
      const row = await premiumRow(clientB);
      // trialing has the latest current_period_end among active/trialing, so it
      // wins — and canceled/past_due are excluded by the status filter.
      expect(row?.status).toBe("trialing");
      // A sees none of B's entitlements through the view.
      const { data: leak } = await clientA
        .from("mod_billing_entitlements")
        .select("subscription_id")
        .eq("user_id", bId);
      expect(leak).toHaveLength(0);
    },
  );

  it.skipIf(!has.billing)(
    "a members-only entitlement doesn't unlock premium",
    async () => {
      await admin.from("mod_billing_subscriptions").delete().eq("user_id", aId);
      await admin.from("mod_billing_subscriptions").insert({
        id: `sub_a_members_${stamp}`,
        user_id: aId,
        price_id: "price_rls",
        status: "active",
        entitlement: "members",
        provider: "revenuecat",
        store: "app_store",
      });
      expect(await premiumRow(clientA)).toBeNull();
    },
  );
});

describe("RLS: MCP OAuth tables are server-only (deny-all)", () => {
  // The mcp_oauth_* tables (migration 20260614120000_mcp_oauth.sql) have RLS
  // enabled with NO policies, so anon/authenticated get nothing; only the
  // service-role key (BYPASSRLS) reaches them. They're not in the generated
  // Database type, so use untyped clients here.
  const MCP_TABLES = [
    "mcp_oauth_clients",
    "mcp_authorization_codes",
    "mcp_refresh_tokens",
  ];

  it("anonymous users read no rows", async () => {
    const anon = createClient(SUPABASE_URL, ANON_KEY, noPersist);
    for (const table of MCP_TABLES) {
      const { data } = await anon.from(table).select("*");
      expect(data ?? []).toHaveLength(0);
    }
  });

  it("an authenticated user cannot read or insert", async () => {
    const authed = clientA as unknown as SupabaseClient;
    for (const table of MCP_TABLES) {
      const { data } = await authed.from(table).select("*");
      expect(data ?? []).toHaveLength(0);
    }
    const { error } = await authed
      .from("mcp_oauth_clients")
      .insert({ id: `evil_${stamp}`, redirect_uris: ["https://evil.test/cb"] });
    expect(error).not.toBeNull();
  });

  it("the service role bypasses RLS (can read)", async () => {
    const svc = admin as unknown as SupabaseClient;
    const { error } = await svc.from("mcp_oauth_clients").select("*");
    expect(error).toBeNull();
  });
});

describe("RLS: site invitations are server-only (deny-all)", () => {
  // public.site_invitations (20261210000000_site_invitations.sql) holds the
  // hashed tokens of invites sent from /admin → Users. RLS on, no policies:
  // only the service role (lib/invites/site-invite.ts) reads or writes it.
  const TABLE = "site_invitations";

  it("anonymous and signed-in users read nothing and cannot insert", async () => {
    const anon = createClient(SUPABASE_URL, ANON_KEY, noPersist);
    const { data: anonRows } = await anon.from(TABLE).select("*");
    expect(anonRows ?? []).toHaveLength(0);

    const authed = clientA as unknown as SupabaseClient;
    const { data: rows } = await authed.from(TABLE).select("*");
    expect(rows ?? []).toHaveLength(0);
    const { error } = await authed.from(TABLE).insert({
      email: `evil_${stamp}@test.local`,
      token_hash: `evil_${stamp}`,
      expires_at: new Date(Date.now() + 86_400_000).toISOString(),
    });
    expect(error).not.toBeNull();
  });

  it("the service role bypasses RLS (can read)", async () => {
    const svc = admin as unknown as SupabaseClient;
    const { error } = await svc.from(TABLE).select("id").limit(1);
    expect(error).toBeNull();
  });
});

describe("RLS: push tickets are server-only (deny-all)", () => {
  // mod_notifications_push_tickets (notifications 007) has RLS enabled with
  // NO policies: only the service role (the dispatcher and the push-receipts
  // job) reads or writes it. Untyped clients: the table may predate the
  // regenerated Database type.
  const TABLE = "mod_notifications_push_tickets";

  it("anonymous and authenticated users read nothing and cannot insert", async () => {
    const anon = createClient(SUPABASE_URL, ANON_KEY, noPersist);
    const { data: anonRows } = await anon.from(TABLE).select("*");
    expect(anonRows ?? []).toHaveLength(0);

    const authed = clientA as unknown as SupabaseClient;
    const { data: rows } = await authed.from(TABLE).select("*");
    expect(rows ?? []).toHaveLength(0);
    const { error } = await authed
      .from(TABLE)
      .insert({ id: `evil_${stamp}`, token: "ExponentPushToken[evil]" });
    expect(error).not.toBeNull();
  });

  it("the service role reaches it", async () => {
    const svc = admin as unknown as SupabaseClient;
    const { error } = await svc.from(TABLE).select("id").limit(1);
    expect(error).toBeNull();
  });
});

describe("RLS: content_favorites are owner-scoped (across collections)", () => {
  it("A can read A's own favorite", async () => {
    const { data, error } = await clientA
      .from("content_favorites")
      .select("*")
      .eq("id", favAId);
    expect(error).toBeNull();
    expect(data).toHaveLength(1);
  });

  it("A can favorite items in different collections", async () => {
    const { error } = await clientA.from("content_favorites").insert({
      user_id: aId,
      collection: "videos",
      item_id: `rls-video-${stamp}`,
    });
    expect(error).toBeNull();
    const { data } = await clientA
      .from("content_favorites")
      .select("collection");
    const collections = new Set((data ?? []).map((r) => r.collection));
    expect(collections.has("posts")).toBe(true);
    expect(collections.has("videos")).toBe(true);
  });

  it("B cannot read A's favorite", async () => {
    const { data } = await clientB
      .from("content_favorites")
      .select("*")
      .eq("id", favAId);
    expect(data).toHaveLength(0);
  });

  it("B cannot write a favorite as A", async () => {
    const { error } = await clientB.from("content_favorites").insert({
      user_id: aId,
      collection: "posts",
      item_id: `evil-${stamp}`,
    });
    expect(error).not.toBeNull();
  });
});

describe("RLS: the chat knowledge index is server-only (deny-all)", () => {
  it.skipIf(!has.chat)(
    "clients read nothing, can't write, and the search returns nothing",
    async () => {
      const zero = JSON.stringify(new Array(1536).fill(0.01));
      const { error: seedError } = await admin
        .from("mod_chat_content_chunks")
        .insert({
          collection: "posts",
          doc_id: `rls-${stamp}`,
          chunk_index: 0,
          title: "Premium secret",
          access_level: "premium",
          content: "premium text",
          embedding: zero,
        });
      expect(seedError).toBeNull();

      const anon = createClient<Database>(SUPABASE_URL, ANON_KEY, noPersist);
      for (const client of [anon, clientA]) {
        const { data } = await client
          .from("mod_chat_content_chunks")
          .select("*");
        expect(data ?? []).toHaveLength(0);
        const { data: matches } = await client.rpc("mod_chat_match_content", {
          query_embedding: zero,
          match_count: 5,
          min_similarity: 0,
        });
        expect(matches ?? []).toHaveLength(0);
      }
      const { error } = await clientA.from("mod_chat_content_chunks").insert({
        collection: "posts",
        doc_id: "x",
        chunk_index: 0,
        content: "x",
        embedding: zero,
      });
      expect(error).not.toBeNull();

      // The server (service role) does find it.
      const { data: serverMatches } = await admin.rpc(
        "mod_chat_match_content",
        {
          query_embedding: zero,
          match_count: 5,
          min_similarity: 0,
        },
      );
      expect(
        (serverMatches ?? []).some((m) => m.doc_id === `rls-${stamp}`),
      ).toBe(true);

      await admin
        .from("mod_chat_content_chunks")
        .delete()
        .eq("doc_id", `rls-${stamp}`);
    },
  );
});

describe("RLS: chat channel codes and held tool calls are server-only (deny-all)", () => {
  it.skipIf(!has.chat)(
    "clients can't read, write or verify; the server can",
    async () => {
      const contactKey = `+1555${String(stamp).slice(-7)}`;
      const expires = new Date(Date.now() + 10 * 60 * 1000).toISOString();
      const { error: e1 } = await admin.from("mod_chat_channel_codes").insert({
        channel: "sms-sendblue",
        contact_key: contactKey,
        user_id: aId,
        code_salt: "s",
        code_hash: "h",
        expires_at: expires,
      });
      expect(e1).toBeNull();
      const { error: e2 } = await admin
        .from("mod_chat_pending_tool_calls")
        .insert({
          thread_id: threadAId,
          channel: "sms-sendblue",
          contact_key: contactKey,
          user_id: aId,
          provider: "x",
          tool_name: "x_write",
          code_salt: "s",
          code_hash: "h",
          expires_at: expires,
        });
      expect(e2).toBeNull();
      const { error: e3 } = await admin
        .from("mod_chat_channel_contacts")
        .insert({
          channel: "sms-sendblue",
          contact_key: contactKey,
          user_id: aId,
        });
      expect(e3).toBeNull();

      const anon = createClient<Database>(SUPABASE_URL, ANON_KEY, noPersist);
      for (const client of [anon, clientA, clientB]) {
        const codes = await client.from("mod_chat_channel_codes").select("*");
        expect(codes.data ?? []).toHaveLength(0);
        const held = await client
          .from("mod_chat_pending_tool_calls")
          .select("*");
        expect(held.data ?? []).toHaveLength(0);
        const contacts = await client
          .from("mod_chat_channel_contacts")
          .select("*")
          .eq("contact_key", contactKey);
        expect(contacts.data ?? []).toHaveLength(0);
      }

      // The owner can't mark a code used, insert one, or verify a contact.
      const ins = await clientA.from("mod_chat_channel_codes").insert({
        channel: "sms-sendblue",
        contact_key: contactKey,
        user_id: aId,
        code_salt: "s",
        code_hash: "h",
        expires_at: expires,
      });
      expect(ins.error).not.toBeNull();
      const heldIns = await clientA.from("mod_chat_pending_tool_calls").insert({
        channel: "sms-sendblue",
        contact_key: contactKey,
        user_id: aId,
        provider: "x",
        tool_name: "x_write",
        code_salt: "s",
        code_hash: "h",
        expires_at: expires,
      });
      expect(heldIns.error).not.toBeNull();
      await clientA
        .from("mod_chat_channel_contacts")
        .update({ verified_at: new Date().toISOString(), verified_by: "code" })
        .eq("contact_key", contactKey);
      await clientA
        .from("mod_chat_channel_codes")
        .update({ used_at: new Date().toISOString() })
        .eq("contact_key", contactKey);

      const { data: contact } = await admin
        .from("mod_chat_channel_contacts")
        .select("verified_at")
        .eq("channel", "sms-sendblue")
        .eq("contact_key", contactKey)
        .single();
      expect(contact?.verified_at).toBeNull();
      const { data: code } = await admin
        .from("mod_chat_channel_codes")
        .select("used_at")
        .eq("contact_key", contactKey)
        .single();
      expect(code?.used_at).toBeNull();

      await admin
        .from("mod_chat_pending_tool_calls")
        .delete()
        .eq("contact_key", contactKey);
      await admin
        .from("mod_chat_channel_codes")
        .delete()
        .eq("contact_key", contactKey);
      await admin
        .from("mod_chat_channel_contacts")
        .delete()
        .eq("contact_key", contactKey);
    },
  );
});

describe("RLS: chat paywall events are insert/read-own", () => {
  it.skipIf(!has.chat)(
    "a member records and reads only their own events",
    async () => {
      const { error } = await clientA
        .from("mod_chat_paywall_events")
        .insert({ user_id: aId, kind: "cta_click" });
      expect(error).toBeNull();

      // Not as someone else.
      const { error: forged } = await clientA
        .from("mod_chat_paywall_events")
        .insert({ user_id: bId, kind: "converted" });
      expect(forged).not.toBeNull();

      const { data: own } = await clientA
        .from("mod_chat_paywall_events")
        .select("user_id");
      expect((own ?? []).every((r) => r.user_id === aId)).toBe(true);
      const { data: others } = await clientB
        .from("mod_chat_paywall_events")
        .select("user_id")
        .eq("user_id", aId);
      expect(others ?? []).toHaveLength(0);

      // Members can't edit or delete the record.
      await clientA.from("mod_chat_paywall_events").delete().eq("user_id", aId);
      const { count } = await admin
        .from("mod_chat_paywall_events")
        .select("id", { count: "exact", head: true })
        .eq("user_id", aId);
      expect(count ?? 0).toBeGreaterThan(0);
    },
  );
});

describe("RLS: anonymous users — favorites yes, AI chat no", () => {
  let anon: SupabaseClient<Database>;
  let anonId = "";

  beforeAll(async () => {
    // Requires enable_anonymous_sign_ins = true (and CAPTCHA off locally).
    anon = createClient<Database>(SUPABASE_URL, ANON_KEY, noPersist);
    const { data, error } = await anon.auth.signInAnonymously();
    expect(error).toBeNull();
    anonId = data.user?.id ?? "";
    expect(anonId).not.toBe("");
  });

  afterAll(async () => {
    if (anonId) await admin.auth.admin.deleteUser(anonId);
  });

  it("an anonymous user is never staff", async () => {
    const { data } = await admin
      .from("profiles")
      .select("is_staff, is_anonymous")
      .eq("id", anonId)
      .single();
    expect(data?.is_anonymous).toBe(true);
    expect(data?.is_staff).toBe(false);
  });

  it("an anonymous user CAN save a favorite (its own)", async () => {
    const { error } = await anon.from("content_favorites").insert({
      user_id: anonId,
      collection: "posts",
      item_id: `anon-${stamp}`,
    });
    expect(error).toBeNull();
  });

  it.skipIf(!has.chat)(
    "an anonymous user CANNOT record chat paywall events",
    async () => {
      const { error } = await anon
        .from("mod_chat_paywall_events")
        .insert({ user_id: anonId, kind: "cta_click" });
      expect(error).not.toBeNull();
    },
  );

  it.skipIf(!has.chat)(
    "an anonymous user CANNOT create an AI chat thread (restrictive policy)",
    async () => {
      const { error } = await anon
        .from("mod_chat_threads")
        .insert({ user_id: anonId, title: "should be blocked" });
      expect(error).not.toBeNull();
    },
  );
});
