/**
 * Reminders under RLS: a member schedules, reschedules and cancels their own
 * pending reminders, but can't touch delivery state (status, attempts,
 * claimed_at) or edit one the cron already handled. The service role (the
 * cron) is unrestricted.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { Database } from "@acme/api/types";

import { installed } from "./installed";

const hasReminders = installed("reminders");

const SUPABASE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL ?? "";
const ANON_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??
  process.env.SUPABASE_ANON_KEY ??
  "";
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";

type Client = SupabaseClient<Database>;
const noPersist = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient<Database>(SUPABASE_URL, SERVICE_KEY, noPersist);
const stamp = Date.now();
const password = "password123!";
const future = () => new Date(Date.now() + 86_400_000).toISOString();

let userId = "";
let client: Client;

async function schedule(): Promise<string> {
  const { data, error } = await client
    .from("mod_reminders")
    .insert({ user_id: userId, due_at: future(), channel: "push" })
    .select()
    .single();
  expect(error).toBeNull();
  if (!data) throw new Error("insert returned no row");
  return data.id;
}

beforeAll(async () => {
  if (!hasReminders) return;
  const email = `rem-${stamp}@acme.test`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (error) throw error;
  userId = data.user.id;
  client = createClient<Database>(SUPABASE_URL, ANON_KEY, noPersist);
  const signIn = await client.auth.signInWithPassword({ email, password });
  if (signIn.error) throw signIn.error;
});

afterAll(async () => {
  if (!hasReminders) return;
  await admin.from("mod_reminders").delete().eq("user_id", userId);
  await admin.auth.admin.deleteUser(userId);
});

describe.skipIf(!hasReminders)("reminders: member updates", () => {
  it("can reschedule a pending reminder and set its text", async () => {
    const id = await schedule();
    const { data, error } = await client
      .from("mod_reminders")
      .update({ due_at: future(), title: "Call Sam", body: "About the quote" })
      .eq("id", id)
      .select()
      .single();
    expect(error).toBeNull();
    expect(data?.title).toBe("Call Sam");
  });

  it("can cancel a pending reminder", async () => {
    const id = await schedule();
    const { data, error } = await client
      .from("mod_reminders")
      .update({ status: "canceled" })
      .eq("id", id)
      .select()
      .single();
    expect(error).toBeNull();
    expect(data?.status).toBe("canceled");
  });

  it("cannot set a status other than canceled", async () => {
    const id = await schedule();
    const { error } = await client
      .from("mod_reminders")
      .update({ status: "sent" })
      .eq("id", id);
    expect(error).not.toBeNull();
  });

  it("cannot touch attempts or claimed_at", async () => {
    const id = await schedule();
    const attempts = await client
      .from("mod_reminders")
      .update({ attempts: 3 })
      .eq("id", id);
    expect(attempts.error).not.toBeNull();
    const claimed = await client
      .from("mod_reminders")
      .update({ claimed_at: new Date().toISOString() })
      .eq("id", id);
    expect(claimed.error).not.toBeNull();
  });

  it("cannot insert a reminder that is already sent", async () => {
    const { error } = await client.from("mod_reminders").insert({
      user_id: userId,
      due_at: future(),
      channel: "push",
      status: "sent",
    });
    expect(error).not.toBeNull();
  });

  it("cannot edit a reminder the cron already handled", async () => {
    const id = await schedule();
    await admin.from("mod_reminders").update({ status: "sent" }).eq("id", id);
    const { data } = await client
      .from("mod_reminders")
      .update({ status: "pending", due_at: future() })
      .eq("id", id)
      .select();
    expect(data).toHaveLength(0);
    const row = await admin
      .from("mod_reminders")
      .select("status")
      .eq("id", id)
      .single();
    expect(row.data?.status).toBe("sent");
  });
});

describe.skipIf(!hasReminders)("reminders: claim", () => {
  it("marks a stale, out-of-attempts claim as failed", async () => {
    const { data } = await admin
      .from("mod_reminders")
      .insert({
        user_id: userId,
        due_at: new Date(Date.now() - 3_600_000).toISOString(),
        channel: "push",
        status: "processing",
        attempts: 5,
        claimed_at: new Date(Date.now() - 3_600_000).toISOString(),
      })
      .select()
      .single();
    if (!data) throw new Error("insert returned no row");
    const claim = await admin.rpc("mod_reminders_claim", { _limit: 100 });
    expect(claim.error).toBeNull();
    expect(claim.data?.some((r) => r.id === data.id)).toBe(false);
    const row = await admin
      .from("mod_reminders")
      .select("status")
      .eq("id", data.id)
      .single();
    expect(row.data?.status).toBe("failed");
  });
});
