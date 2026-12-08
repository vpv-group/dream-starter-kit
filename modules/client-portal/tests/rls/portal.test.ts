/**
 * Client portal — database + RLS suite. Runs with the kit's `pnpm test:rls`
 * (needs a local Supabase with the CRM and portal migrations applied).
 *
 * Builds a company CRM (staff), two client companies (A with two people, B),
 * and checks who sees what through the portal's functions and tables, the
 * notifications the portal emits, reply by email, messages, quotes and forms.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  anonClient,
  createUser,
  signIn,
  admin as typedAdmin,
} from "@acme/rls-tests/helpers";

import { withClientView } from "../../src/view";

// The kit's generated types may not include module tables; use untyped clients.
const untyped = (c: unknown) => c as SupabaseClient;
const admin = untyped(typedAdmin);

const run = `${Date.now()}${Math.round(Math.random() * 1e4)}`;
const STAFF_DOMAIN = `staff${run}.test`;
const email = (tag: string, domain: string) => `${tag}-${run}@${domain}`;
const createdUserIds: string[] = [];

async function user(tag: string, domain: string) {
  const addr = email(tag, domain);
  const id = await createUser(addr);
  createdUserIds.push(id);
  return { id, email: addr, db: untyped(await signIn(addr)) };
}
type User = Awaited<ReturnType<typeof user>>;

async function single<T = Record<string, unknown>>(
  q: PromiseLike<{ data: unknown; error: unknown }>,
): Promise<T> {
  const { data, error } = await q;
  if (error) throw error as Error;
  return data as T;
}

async function workspace(owner: User, name: string): Promise<string> {
  const slug = `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${run}`.slice(
    0,
    40,
  );
  const ws = await single<{ id: string }>(
    owner.db.rpc("create_workspace", { _name: name, _slug: slug }),
  );
  return ws.id;
}

let scope: string;
let staff: User;
let a1: User; // client company A
let a2: User; // a colleague at A
let b1: User; // client company B (not enabled)
let accountA: string;
let contactA1: string;
let caseId: string;
let originalSite: Record<string, unknown>;

beforeAll(async () => {
  originalSite = await single(
    admin.from("mod_client_portal_site").select("*").eq("id", true).single(),
  );
  staff = await user("staff", STAFF_DOMAIN);
  await admin.from("profiles").update({ is_staff: true }).eq("id", staff.id);
  // Staff open (or create) the company CRM; sign-ups flow into it.
  const st = await single<{ scope_id: string }>(
    staff.db.rpc("mod_crm_ensure_scope", {}),
  );
  scope = st.scope_id;
  // Portal defaults for this suite.
  await single(
    admin.rpc("mod_client_portal_save_settings", {
      _patch: {
        access: "invited",
        default_visibility: "account",
        reply_by_email: false,
        messaging_enabled: true,
        forms_enabled: true,
        quotes_enabled: true,
      },
    }),
  );

  a1 = await user("ada", `a${run}.test`);
  const orgA = await workspace(a1, `Acme ${run}`);
  a2 = await user("alan", `a${run}.test`);
  await admin
    .from("memberships")
    .insert({ org_id: orgA, user_id: a2.id, role: "member" });
  b1 = await user("bea", `b${run}.test`);
  await workspace(b1, `Beta ${run}`);

  const account = await single<{ id: string }>(
    admin
      .from("mod_crm_accounts")
      .select("id")
      .eq("scope_id", scope)
      .eq("linked_org_id", orgA)
      .single(),
  );
  accountA = account.id;
  const contact = await single<{ id: string }>(
    admin
      .from("mod_crm_contacts")
      .select("id")
      .eq("scope_id", scope)
      .eq("linked_user_id", a1.id)
      .single(),
  );
  contactA1 = contact.id;
  await single(
    staff.db.rpc("mod_client_portal_set_account", {
      _account: accountA,
      _enabled: true,
    }),
  );
});

afterAll(async () => {
  const { id: _id, updated_at: _u, updated_by: _b, ...restore } = originalSite;
  await admin.rpc("mod_client_portal_save_settings", { _patch: restore });
  const { data: owned } = await admin
    .from("memberships")
    .select("org_id")
    .in("user_id", createdUserIds)
    .eq("role", "owner");
  const orgIds = [
    ...new Set(((owned ?? []) as { org_id: string }[]).map((r) => r.org_id)),
  ];
  if (orgIds.length)
    await admin.from("organizations").delete().in("id", orgIds);
  for (const id of createdUserIds) await admin.auth.admin.deleteUser(id);
});

describe("who may use the portal", () => {
  it("enabled accounts' people, and staff; not other companies or anon", async () => {
    expect(
      await single<boolean>(a1.db.rpc("mod_client_portal_access_ok", {})),
    ).toBe(true);
    expect(
      await single<boolean>(a2.db.rpc("mod_client_portal_access_ok", {})),
    ).toBe(true);
    expect(
      await single<boolean>(b1.db.rpc("mod_client_portal_access_ok", {})),
    ).toBe(false);
    expect(
      await single<boolean>(staff.db.rpc("mod_client_portal_access_ok", {})),
    ).toBe(true);
    const anon = await untyped(anonClient()).rpc(
      "mod_client_portal_access_ok",
      {},
    );
    expect(anon.data ?? false).toBe(false);
  });

  it("me(): a client's contact and accounts; staff are flagged, not clients", async () => {
    const me = await single<{
      is_staff: boolean;
      client: {
        contact_id: string;
        accounts: { id: string }[];
        visibility: string;
      };
    }>(a1.db.rpc("mod_client_portal_me", {}));
    expect(me.is_staff).toBe(false);
    expect(me.client.contact_id).toBe(contactA1);
    expect(me.client.accounts.map((a) => a.id)).toContain(accountA);
    expect(me.client.visibility).toBe("account");
    const s = await single<{ is_staff: boolean; client: unknown }>(
      staff.db.rpc("mod_client_portal_me", {}),
    );
    expect(s).toMatchObject({ is_staff: true, client: null });
  });

  it("a client who becomes staff stops being a client (009)", async () => {
    await admin.from("profiles").update({ is_staff: true }).eq("id", a1.id);
    try {
      const me = await single<{ is_staff: boolean; client: unknown }>(
        a1.db.rpc("mod_client_portal_me", {}),
      );
      expect(me).toMatchObject({ is_staff: true, client: null });
    } finally {
      await admin.from("profiles").update({ is_staff: false }).eq("id", a1.id);
    }
  });

  it("only staff change settings or access; secrets are unreadable", async () => {
    const bad = await a1.db.rpc("mod_client_portal_save_settings", {
      _patch: { access: "everyone" },
    });
    expect(bad.error?.code).toBe("42501");
    const unknown = await staff.db.rpc("mod_client_portal_save_settings", {
      _patch: { nope: 1 },
    });
    expect(unknown.error).not.toBeNull();
    const acc = await a1.db.rpc("mod_client_portal_set_account", {
      _account: accountA,
      _enabled: true,
    });
    expect(acc.error?.code).toBe("42501");
    for (const db of [a1.db, staff.db]) {
      const secrets = await db
        .from("mod_client_portal_site_secrets")
        .select("*");
      expect(secrets.data ?? []).toEqual([]);
    }
  });
});

describe("tickets (CRM cases)", () => {
  it("a client opens a ticket: a Portal case owned by staff, never by the client", async () => {
    const res = await single<{ id: string; case_number: string }>(
      a1.db.rpc("mod_client_portal_create_case", {
        _subject: `Printer offline ${run}`,
        _description: "It blinks orange.",
        _type: "Problem",
        _priority: "High",
      }),
    );
    caseId = res.id;
    expect(res.case_number).toMatch(/^\d{8}$/);
    const c = await single<{
      origin: string;
      owner_id: string;
      contact_id: string;
      account_id: string;
    }>(
      staff.db
        .from("mod_crm_cases")
        .select("origin, owner_id, contact_id, account_id")
        .eq("id", caseId)
        .single(),
    );
    expect(c.origin).toBe("Portal");
    expect(c.contact_id).toBe(contactA1);
    expect(c.account_id).toBe(accountA);
    expect(c.owner_id).not.toBe(a1.id);
    const badType = await a1.db.rpc("mod_client_portal_create_case", {
      _subject: "Hello",
      _type: "Nope",
    });
    expect(badType.error).not.toBeNull();
  });

  it("colleagues see company tickets (account visibility); other companies don't", async () => {
    const list = await single<{
      total: number;
      rows: { id: string; mine: boolean }[];
    }>(a2.db.rpc("mod_client_portal_cases", { _filter: "open" }));
    expect(list.rows.find((r) => r.id === caseId)?.mine).toBe(false);
    const other = await b1.db.rpc("mod_client_portal_case", { _id: caseId });
    expect(other.error).not.toBeNull();
    const create = await b1.db.rpc("mod_client_portal_create_case", {
      _subject: "Let me in",
    });
    expect(create.error?.code).toBe("42501");
    // Narrow A to own-tickets visibility: Alan no longer sees Ada's.
    await single(
      staff.db.rpc("mod_client_portal_set_account", {
        _account: accountA,
        _enabled: true,
        _visibility: "own",
      }),
    );
    const own = await a2.db.rpc("mod_client_portal_case", { _id: caseId });
    expect(own.error).not.toBeNull();
    await single(
      staff.db.rpc("mod_client_portal_set_account", {
        _account: accountA,
        _enabled: true,
      }),
    );
  });

  it("published staff replies reach the client (with a notification); internal notes don't", async () => {
    await single(
      staff.db.from("mod_crm_case_comments").insert({
        scope_id: scope,
        case_id: caseId,
        comment_body: "Try turning it off and on.",
        is_published: true,
      }),
    );
    await single(
      staff.db.from("mod_crm_case_comments").insert({
        scope_id: scope,
        case_id: caseId,
        comment_body: "Internal: probably the fuser.",
      }),
    );
    const detail = await single<{
      timeline: { body: string; author_kind: string }[];
    }>(a1.db.rpc("mod_client_portal_case", { _id: caseId }));
    const bodies = detail.timeline.map((t) => t.body);
    expect(bodies).toContain("Try turning it off and on.");
    expect(bodies.join(" ")).not.toContain("fuser");
    expect(
      detail.timeline.find((t) => t.body.startsWith("Try"))?.author_kind,
    ).toBe("staff");

    const notes = await single<
      {
        category: string;
        url: string;
        payload: { email?: { subject: string } };
      }[]
    >(
      a1.db
        .from("mod_notifications")
        .select("category, url, payload")
        .eq("entity_id", caseId),
    );
    expect(
      notes.filter((n) => n.category === "client-portal.case.reply"),
    ).toHaveLength(1);
    expect(notes[0]?.url).toBe(`/a/tickets/${caseId}`);
    expect(notes[0]?.payload.email?.subject).toMatch(/^\[#\d{8}\]/);
  });

  it("a client reply notifies the owner and moves a waiting case back to work", async () => {
    await single(
      staff.db
        .from("mod_crm_cases")
        .update({ status: "Waiting on Customer" })
        .eq("id", caseId),
    );
    const statusNote = await single<{ category: string }[]>(
      a1.db
        .from("mod_notifications")
        .select("category")
        .eq("entity_id", caseId)
        .eq("category", "client-portal.case.status"),
    );
    expect(statusNote).toHaveLength(1);
    await single(
      a1.db.rpc("mod_client_portal_add_case_comment", {
        _case: caseId,
        _body: "Still blinking.",
      }),
    );
    const c = await single<{ status: string; owner_id: string }>(
      staff.db
        .from("mod_crm_cases")
        .select("status, owner_id")
        .eq("id", caseId)
        .single(),
    );
    expect(c.status).toBe("Working");
    const { data: ownerNotes } = await admin
      .from("mod_notifications")
      .select("user_id, category")
      .eq("entity_id", caseId)
      .eq("category", "client-portal.case.client_comment");
    expect(ownerNotes?.[0]).toMatchObject({ user_id: c.owner_id });
  });

  it("clients close and reopen their tickets", async () => {
    const closed = await single<{ closed: boolean }>(
      a1.db.rpc("mod_client_portal_set_case_open", {
        _case: caseId,
        _open: false,
      }),
    );
    expect(closed.closed).toBe(true);
    const open = await single<{ closed: boolean }>(
      a1.db.rpc("mod_client_portal_set_case_open", {
        _case: caseId,
        _open: true,
      }),
    );
    expect(open.closed).toBe(false);
  });
});

describe("reply by email", () => {
  beforeAll(async () => {
    await single(
      staff.db.rpc("mod_client_portal_save_settings", {
        _patch: { reply_by_email: true, inbound_domain: `reply${run}.test` },
      }),
    );
  });
  afterAll(async () => {
    await single(
      staff.db.rpc("mod_client_portal_save_settings", {
        _patch: { reply_by_email: false },
      }),
    );
  });

  it("signs reply addresses and rejects tampered ones", async () => {
    const addr = await single<string>(
      a1.db.rpc("mod_client_portal_reply_address", { _kind: "c", _id: caseId }),
    );
    expect(addr).toMatch(
      new RegExp(`^support\\+c\\.${caseId}\\.[0-9a-f]{16}@reply${run}\\.test$`),
    );
    // Parsing is inbound email's job (service role); clients can't call it.
    const ok = await single<{ kind: string; id: string }[]>(
      admin.rpc("mod_client_portal_parse_reply_address", { _address: addr }),
    );
    expect(ok).toEqual([{ kind: "c", id: caseId }]);
    const tampered = addr.replace(
      /\.([0-9a-f])([0-9a-f]{15})@/,
      (_m, a: string, rest: string) => `.${a === "0" ? "1" : "0"}${rest}@`,
    );
    const bad = await single<unknown[]>(
      admin.rpc("mod_client_portal_parse_reply_address", {
        _address: tampered,
      }),
    );
    expect(bad).toEqual([]);
    const fromClient = await a1.db.rpc(
      "mod_client_portal_parse_reply_address",
      {
        _address: addr,
      },
    );
    expect(fromClient.error?.code).toBe("42501");
    // A client can't mint an address for a ticket it can't see.
    const other = await single<string | null>(
      b1.db.rpc("mod_client_portal_reply_address", { _kind: "c", _id: caseId }),
    );
    expect(other).toBeNull();
  });

  it("a reply from the contact becomes a comment; duplicates and strangers are refused", async () => {
    const to = await single<string>(
      a1.db.rpc("mod_client_portal_reply_address", { _kind: "c", _id: caseId }),
    );
    const args = {
      _provider: "test",
      _message_id: `<m-${run}@mail.test>`,
      _from: a1.email,
      _from_name: "Ada",
      _to: [to],
      _subject: "Re: Printer offline",
      _text: "It works now, thanks!",
    };
    const fromClient = await a1.db.rpc(
      "mod_client_portal_apply_inbound_email",
      args,
    );
    expect(fromClient.error?.code).toBe("42501");
    const res = await single<{ status: string; kind: string }>(
      admin.rpc("mod_client_portal_apply_inbound_email", args),
    );
    expect(res).toMatchObject({ status: "applied", kind: "case" });
    const dup = await single<{ status: string }>(
      admin.rpc("mod_client_portal_apply_inbound_email", args),
    );
    expect(dup.status).toBe("duplicate");
    const stranger = await single<{ status: string }>(
      admin.rpc("mod_client_portal_apply_inbound_email", {
        ...args,
        _message_id: `<s-${run}@x.test>`,
        _from: "eve@evil.test",
      }),
    );
    expect(stranger.status).toBe("rejected");
    const detail = await single<{ timeline: { body: string; via: string }[] }>(
      a1.db.rpc("mod_client_portal_case", { _id: caseId }),
    );
    expect(
      detail.timeline.some(
        (t) => t.body === "It works now, thanks!" && t.via === "email",
      ),
    ).toBe(true);
  });
});

describe("messages", () => {
  let threadId: string;

  it("clients start conversations; colleagues see them, other companies don't", async () => {
    const t = await single<{ id: string; account_id: string }>(
      a1.db
        .from("mod_client_portal_threads")
        .insert({
          scope_id: scope,
          contact_id: contactA1,
          subject: "Invoice question",
        })
        .select("id, account_id")
        .single(),
    );
    threadId = t.id;
    expect(t.account_id).toBe(accountA);
    const m = await single<{ author_kind: string; is_internal: boolean }>(
      a1.db
        .from("mod_client_portal_messages")
        .insert({
          thread_id: threadId,
          body: "Can I pay by card?",
          author_kind: "staff",
          is_internal: true,
        })
        .select("author_kind, is_internal")
        .single(),
    );
    expect(m).toEqual({ author_kind: "client", is_internal: false });
    const colleague = await a2.db
      .from("mod_client_portal_threads")
      .select("id")
      .eq("id", threadId);
    expect(colleague.data).toHaveLength(1);
    const stranger = await b1.db
      .from("mod_client_portal_threads")
      .select("id")
      .eq("id", threadId);
    expect(stranger.data ?? []).toEqual([]);
    const forged = await b1.db
      .from("mod_client_portal_threads")
      .insert({ scope_id: scope, contact_id: contactA1, subject: "Spoof" });
    expect(forged.error).not.toBeNull();
  });

  it("staff replies reach the client; internal notes stay with staff", async () => {
    await single(
      staff.db
        .from("mod_client_portal_messages")
        .insert({ thread_id: threadId, body: "Yes, by card." }),
    );
    await single(
      staff.db.from("mod_client_portal_messages").insert({
        thread_id: threadId,
        body: "VIP customer",
        is_internal: true,
      }),
    );
    const seen = await single<{ body: string; author_kind: string }[]>(
      a1.db
        .from("mod_client_portal_messages")
        .select("body, author_kind")
        .eq("thread_id", threadId)
        .order("created_at"),
    );
    expect(seen.map((m) => m.body)).toEqual([
      "Can I pay by card?",
      "Yes, by card.",
    ]);
    const notes = await single<{ category: string }[]>(
      a1.db
        .from("mod_notifications")
        .select("category")
        .eq("entity_id", threadId),
    );
    expect(notes.map((n) => n.category)).toEqual([
      "client-portal.message.reply",
    ]);
    const unread = await single<{ id: string; unread: number }[]>(
      a1.db.rpc("mod_client_portal_threads_with_unread", {}),
    );
    expect(unread.find((t) => t.id === threadId)?.unread).toBe(1);
  });

  it("staff turn a conversation into a case", async () => {
    const res = await single<{ id: string }>(
      staff.db.rpc("mod_client_portal_thread_to_case", { _thread: threadId }),
    );
    const c = await single<{ contact_id: string; description: string }>(
      staff.db
        .from("mod_crm_cases")
        .select("contact_id, description")
        .eq("id", res.id)
        .single(),
    );
    expect(c.contact_id).toBe(contactA1);
    expect(c.description).toContain("Can I pay by card?");
    expect(c.description).not.toContain("VIP");
    const bad = await a1.db.rpc("mod_client_portal_thread_to_case", {
      _thread: threadId,
    });
    expect(bad.error?.code).toBe("42501");
  });
});

describe("quotes", () => {
  let quoteId: string;
  let oppId: string;

  it("drafts are staff-only; sent quotes reach the client", async () => {
    const opp = await single<{ id: string }>(
      staff.db
        .from("mod_crm_opportunities")
        .insert({
          scope_id: scope,
          name: `Renewal ${run}`,
          account_id: accountA,
          close_date: "2030-01-01",
          stage_name: "Qualify",
        })
        .select("id")
        .single(),
    );
    oppId = opp.id;
    const q = await single<{ id: string; number: string; status: string }>(
      staff.db
        .from("mod_client_portal_quotes")
        .insert({
          contact_id: contactA1,
          opportunity_id: oppId,
          title: "Annual plan",
          status: "accepted",
        })
        .select("id, number, status")
        .single(),
    );
    quoteId = q.id;
    expect(q.status).toBe("draft");
    expect(q.number).toMatch(/^Q-\d{5}$/);
    await single(
      staff.db.from("mod_client_portal_quote_lines").insert([
        {
          quote_id: quoteId,
          description: "Seats",
          quantity: 10,
          unit_price: 12,
        },
        {
          quote_id: quoteId,
          description: "Onboarding",
          quantity: 1,
          unit_price: 500,
        },
      ]),
    );
    const hidden = await a1.db
      .from("mod_client_portal_quotes")
      .select("id")
      .eq("id", quoteId);
    expect(hidden.data ?? []).toEqual([]);
    const sent = await single<{ status: string; total: number }>(
      staff.db.rpc("mod_client_portal_send_quote", { _quote: quoteId }),
    );
    expect(sent.status).toBe("sent");
    expect(Number(sent.total)).toBe(620);
    const visible = await single<{ id: string }[]>(
      a1.db.from("mod_client_portal_quotes").select("id").eq("id", quoteId),
    );
    expect(visible).toHaveLength(1);
    const lines = await single<unknown[]>(
      a1.db
        .from("mod_client_portal_quote_lines")
        .select("id")
        .eq("quote_id", quoteId),
    );
    expect(lines).toHaveLength(2);
    const edit = await staff.db
      .from("mod_client_portal_quotes")
      .update({ title: "Changed" })
      .eq("id", quoteId);
    expect(edit.error).not.toBeNull();
    const noteRows = await single<unknown[]>(
      a1.db
        .from("mod_notifications")
        .select("id")
        .eq("category", "client-portal.quote.sent")
        .eq("entity_id", quoteId),
    );
    expect(noteRows).toHaveLength(1);
  });

  it("the client accepts with their name; the opportunity moves to the accept stage", async () => {
    const noName = await a1.db.rpc("mod_client_portal_respond_quote", {
      _quote: quoteId,
      _accept: true,
    });
    expect(noName.error).not.toBeNull();
    const stranger = await b1.db.rpc("mod_client_portal_respond_quote", {
      _quote: quoteId,
      _accept: true,
      _name: "Bea",
    });
    expect(stranger.error).not.toBeNull();
    const res = await single<{ status: string; accepted_by_name: string }>(
      a1.db.rpc("mod_client_portal_respond_quote", {
        _quote: quoteId,
        _accept: true,
        _name: "Ada Lovelace",
      }),
    );
    expect(res).toMatchObject({
      status: "accepted",
      accepted_by_name: "Ada Lovelace",
    });
    const opp = await single<{ stage_name: string }>(
      staff.db
        .from("mod_crm_opportunities")
        .select("stage_name")
        .eq("id", oppId)
        .single(),
    );
    expect(opp.stage_name).toBe("Closed Won");
    const again = await a1.db.rpc("mod_client_portal_respond_quote", {
      _quote: quoteId,
      _accept: false,
    });
    expect(again.error).not.toBeNull();
  });
});

describe("forms", () => {
  it("a routed form submission creates a case for the client", async () => {
    const formId = `form-${run}`;
    await single(
      staff.db.from("mod_client_portal_form_routes").insert({
        form_id: formId,
        action: "case",
        case_type: "Question",
        case_priority: "Medium",
        title: "Access request",
      }),
    );
    try {
      const res = await single<{ kind: string; id: string }>(
        a1.db.rpc("mod_client_portal_submit_form", {
          _form_id: formId,
          _form_title: "Request access",
          _answers: [
            { label: "System", value: "Billing" },
            { label: "Why", value: "Month end" },
          ],
          _submission_id: `sub-${run}`,
        }),
      );
      expect(res.kind).toBe("case");
      const c = await single<{
        subject: string;
        type: string;
        description: string;
        contact_id: string;
      }>(
        staff.db
          .from("mod_crm_cases")
          .select("subject, type, description, contact_id")
          .eq("id", res.id)
          .single(),
      );
      expect(c).toMatchObject({
        subject: "Access request",
        type: "Question",
        contact_id: contactA1,
      });
      expect(c.description).toContain("System: Billing");
      const denied = await b1.db.rpc("mod_client_portal_submit_form", {
        _form_id: formId,
        _form_title: "x",
        _answers: [],
      });
      expect(denied.error).not.toBeNull();
    } finally {
      await admin
        .from("mod_client_portal_form_routes")
        .delete()
        .eq("form_id", formId);
    }
  });
});

describe("quote requests (015)", () => {
  it("a client's request opens an opportunity for their company", async () => {
    const res = await single<{ kind: string; id: string }>(
      a1.db.rpc("mod_client_portal_request_quote", {
        _summary: `Website ${run}`,
        _details: "Five pages and a blog",
        _budget: "$10k",
        _timeline: "March",
      }),
    );
    expect(res.kind).toBe("opportunity");
    const opp = await single<{
      name: string;
      account_id: string;
      contact_id: string;
      description: string;
      is_closed: boolean;
    }>(
      staff.db
        .from("mod_crm_opportunities")
        .select("name, account_id, contact_id, description, is_closed")
        .eq("id", res.id)
        .single(),
    );
    expect(opp).toMatchObject({
      account_id: accountA,
      contact_id: contactA1,
      is_closed: false,
    });
    expect(opp.name).toContain(`Quote request: Website ${run}`);
    expect(opp.description).toContain("Budget: $10k");
    // Clients can't read the CRM row itself.
    const { data: seen } = await a1.db
      .from("mod_crm_opportunities")
      .select("id")
      .eq("id", res.id);
    expect(seen ?? []).toEqual([]);
  });

  it("needs a summary and details; staff and anonymous callers are refused", async () => {
    const empty = await a1.db.rpc("mod_client_portal_request_quote", {
      _summary: " ",
      _details: "x",
    });
    expect(empty.error?.code).toBe("23514");
    const asStaff = await staff.db.rpc("mod_client_portal_request_quote", {
      _summary: "x",
      _details: "x",
    });
    expect(asStaff.error).not.toBeNull();
    const asView = await withClientView(staff.db, "all").rpc(
      "mod_client_portal_request_quote",
      { _summary: "x", _details: "x" },
    );
    expect(asView.error?.code).toBe("42501");
  });
});

describe("staff client view (013)", () => {
  interface ViewMe {
    is_staff: boolean;
    preview: boolean;
    staff_view: string | null;
    client: { contact_id: string | null; accounts: { id: string }[] } | null;
  }
  const ownedOrg = async (u: User) =>
    (
      await single<{ org_id: string }>(
        admin
          .from("memberships")
          .select("org_id")
          .eq("user_id", u.id)
          .eq("role", "owner")
          .single(),
      )
    ).org_id;

  it("staff see one workspace's client pages as its clients do, read-only", async () => {
    const orgA = await ownedOrg(a1);
    const view = withClientView(staff.db, orgA);
    const me = await single<ViewMe>(view.rpc("mod_client_portal_me"));
    expect(me).toMatchObject({
      is_staff: false,
      preview: true,
      staff_view: orgA,
    });
    expect(me.client?.contact_id).toBeNull();
    expect(me.client?.accounts.map((a) => a.id)).toEqual([accountA]);
    // The client's timeline: the published reply, never the internal note.
    const detail = await single<{ timeline: { body: string }[] }>(
      view.rpc("mod_client_portal_case", { _id: caseId }),
    );
    const bodies = detail.timeline.map((t) => t.body).join(" ");
    expect(bodies).toContain("Try turning it off and on.");
    expect(bodies).not.toContain("fuser");
    const create = await view.rpc("mod_client_portal_create_case", {
      _subject: "Written in a preview",
    });
    expect(create.error?.code).toBe("42501");
    // Without the header staff are staff again.
    expect(
      await single<ViewMe>(staff.db.rpc("mod_client_portal_me")),
    ).toMatchObject({ is_staff: true, preview: false, staff_view: null });
  });

  it("'all' covers every Account open to clients; a closed one shows nothing", async () => {
    const all = withClientView(staff.db, "all");
    const me = await single<ViewMe>(all.rpc("mod_client_portal_me"));
    expect(me.staff_view).toBe("all");
    expect(me.client?.accounts.map((a) => a.id)).toContain(accountA);
    const list = await single<{ rows: { id: string }[] }>(
      all.rpc("mod_client_portal_cases", { _filter: "all", _limit: 200 }),
    );
    expect(list.rows.map((r) => r.id)).toContain(caseId);
    // Beta isn't open to clients (access "invited", nobody invited).
    const beta = withClientView(staff.db, await ownedOrg(b1));
    const betaMe = await single<ViewMe>(beta.rpc("mod_client_portal_me"));
    expect(betaMe).toMatchObject({ preview: true, client: null });
    expect(
      (await beta.rpc("mod_client_portal_case", { _id: caseId })).error,
    ).not.toBeNull();
  });

  it("a client's header is ignored", async () => {
    const me = await single<ViewMe>(
      withClientView(b1.db, "all").rpc("mod_client_portal_me"),
    );
    expect(me).toMatchObject({
      preview: false,
      staff_view: null,
      client: null,
    });
    const a2Me = await single<ViewMe>(
      withClientView(a2.db, "all").rpc("mod_client_portal_me"),
    );
    expect(a2Me.client?.accounts.map((a) => a.id)).toEqual([accountA]);
  });
});

describe("staff tickets (014)", () => {
  it("staff list every portal client's tickets with the client's name", async () => {
    const list = await single<{
      rows: { id: string; account_name: string | null }[];
    }>(
      staff.db.rpc("mod_client_portal_cases", { _filter: "all", _limit: 100 }),
    );
    expect(list.rows.find((r) => r.id === caseId)?.account_name).toMatch(
      /^Acme/,
    );
  });

  it("staff see internal notes and add replies and notes; clients see only replies", async () => {
    const internal = await single<{ id: string }>(
      staff.db.rpc("mod_client_portal_staff_reply", {
        _case: caseId,
        _body: "Internal: check the logs",
        _internal: true,
      }),
    );
    await single(
      staff.db.rpc("mod_client_portal_staff_reply", {
        _case: caseId,
        _body: "We're on it.",
      }),
    );
    const mine = await single<{
      timeline: { id: string; body: string; internal: boolean }[];
    }>(staff.db.rpc("mod_client_portal_case", { _id: caseId }));
    expect(mine.timeline.find((t) => t.id === internal.id)?.internal).toBe(
      true,
    );
    expect(mine.timeline.map((t) => t.body).join(" ")).toContain("fuser");
    const theirs = await single<{ timeline: { body: string }[] }>(
      a1.db.rpc("mod_client_portal_case", { _id: caseId }),
    );
    const bodies = theirs.timeline.map((t) => t.body).join(" ");
    expect(bodies).toContain("We're on it.");
    expect(bodies).not.toContain("check the logs");
  });

  it("staff close and reopen; clients can't use the staff functions", async () => {
    const closed = await single<{ closed: boolean }>(
      staff.db.rpc("mod_client_portal_staff_set_case_open", {
        _case: caseId,
        _open: false,
      }),
    );
    expect(closed.closed).toBe(true);
    const open = await single<{ closed: boolean }>(
      staff.db.rpc("mod_client_portal_staff_set_case_open", {
        _case: caseId,
        _open: true,
      }),
    );
    expect(open.closed).toBe(false);
    const forged = await a1.db.rpc("mod_client_portal_staff_reply", {
      _case: caseId,
      _body: "I'm staff now",
      _internal: true,
    });
    expect(forged.error?.code).toBe("42501");
    const flip = await a1.db.rpc("mod_client_portal_staff_set_case_open", {
      _case: caseId,
      _open: false,
    });
    expect(flip.error?.code).toBe("42501");
  });

  it("a staff client view is read-only for the staff functions too", async () => {
    const all = withClientView(staff.db, "all");
    const res = await all.rpc("mod_client_portal_staff_reply", {
      _case: caseId,
      _body: "From a preview",
    });
    expect(res.error?.code).toBe("42501");
  });
});

describe("client tasks (016)", () => {
  interface TaskRow {
    id: string;
    is_closed: boolean;
    assigned_to_client: boolean;
    mine: boolean;
    can_complete: boolean;
    status_label: string;
    owner_name: string | null;
    account_name?: string | null;
  }
  interface Tasks {
    total: number;
    rows: TaskRow[];
  }
  const ids = (l: Tasks) => l.rows.map((r) => r.id);
  const list = (db: SupabaseClient, scope: "mine" | "all", filter = "all") =>
    single<Tasks>(
      db.rpc("mod_client_portal_tasks", {
        _scope: scope,
        _filter: filter,
        _limit: 200,
      }),
    );
  const contactOf = async (u: User) =>
    (
      await single<{ id: string }>(
        admin
          .from("mod_crm_contacts")
          .select("id")
          .eq("scope_id", scope)
          .eq("linked_user_id", u.id)
          .single(),
      )
    ).id;
  const task = async (subject: string, extra: Record<string, unknown>) =>
    (
      await single<{ id: string }>(
        admin
          .from("mod_crm_tasks")
          .insert({
            scope_id: scope,
            owner_id: staff.id,
            subject: `${subject} ${run}`,
            ...extra,
          })
          .select("id")
          .single(),
      )
    ).id;

  // Ada owes one task and can see another; one stays internal. Alan (Ada's
  // colleague) owes one; Bea's company isn't open to clients.
  let owed: string;
  let shared: string;
  let internal: string;
  let colleagues: string;
  let beas: string;

  beforeAll(async () => {
    const contactA2 = await contactOf(a2);
    const contactB1 = await contactOf(b1);
    owed = await task("Sign the SOW", {
      contact_id: contactA1,
      assigned_to_client: true,
    });
    shared = await task("We draft the plan", {
      contact_id: contactA1,
      visible_to_client: true,
    });
    internal = await task("Check Ada's credit", { contact_id: contactA1 });
    colleagues = await task("Send the logo", {
      contact_id: contactA2,
      assigned_to_client: true,
    });
    beas = await task("Bea's task", {
      contact_id: contactB1,
      assigned_to_client: true,
    });
  });

  it("My Tasks: only visible tasks assigned to the caller", async () => {
    const mine = ids(await list(a1.db, "mine"));
    expect(mine).toContain(owed);
    for (const id of [shared, internal, colleagues, beas])
      expect(mine).not.toContain(id);
    const alan = ids(await list(a2.db, "mine"));
    expect(alan).toContain(colleagues);
    expect(alan).not.toContain(owed);
  });

  it("All Tasks: every visible task of the company (account visibility), never internal ones or other companies'", async () => {
    const all = await list(a1.db, "all");
    expect(ids(all)).toEqual(
      expect.arrayContaining([owed, shared, colleagues]),
    );
    expect(ids(all)).not.toContain(internal);
    expect(ids(all)).not.toContain(beas);
    const row = all.rows.find((r) => r.id === owed);
    expect(row).toMatchObject({
      mine: true,
      assigned_to_client: true,
      can_complete: true,
      is_closed: false,
    });
    expect(row?.owner_name).toBeTruthy();
    expect(all.rows.find((r) => r.id === shared)?.can_complete).toBe(false);
    // Bea's company isn't open to clients.
    expect((await b1.db.rpc("mod_client_portal_tasks", {})).error?.code).toBe(
      "42501",
    );
  });

  it("a client completes and reopens a task they owe; the CRM closes it", async () => {
    const done = await single<{ is_closed: boolean; status: string }>(
      a1.db.rpc("mod_client_portal_complete_task", { _id: owed }),
    );
    expect(done.is_closed).toBe(true);
    const crm = await single<{ is_closed: boolean; status: string }>(
      admin
        .from("mod_crm_tasks")
        .select("is_closed, status")
        .eq("id", owed)
        .single(),
    );
    expect(crm.is_closed).toBe(true);
    expect(ids(await list(a1.db, "mine", "open"))).not.toContain(owed);
    expect(ids(await list(a1.db, "mine", "closed"))).toContain(owed);

    const reopened = await single<{ is_closed: boolean }>(
      a1.db.rpc("mod_client_portal_complete_task", {
        _id: owed,
        _done: false,
      }),
    );
    expect(reopened.is_closed).toBe(false);
    expect(ids(await list(a1.db, "mine", "open"))).toContain(owed);
  });

  it("clients can't complete tasks they don't owe, hidden ones or another company's", async () => {
    for (const id of [shared, internal])
      expect(
        (await a1.db.rpc("mod_client_portal_complete_task", { _id: id })).error
          ?.code,
      ).toBe("42501");
    expect(
      (await b1.db.rpc("mod_client_portal_complete_task", { _id: owed })).error
        ?.code,
    ).toBe("42501");
    expect(
      (await a1.db.rpc("mod_client_portal_complete_task", { _id: beas })).error
        ?.code,
    ).toBe("42501");
    const still = await single<{ is_closed: boolean }>(
      admin.from("mod_crm_tasks").select("is_closed").eq("id", shared).single(),
    );
    expect(still.is_closed).toBe(false);
  });

  it("a staff client view lists the workspace's tasks, read-only", async () => {
    const orgA = await single<{ org_id: string }>(
      admin
        .from("memberships")
        .select("org_id")
        .eq("user_id", a1.id)
        .eq("role", "owner")
        .single(),
    );
    const view = withClientView(staff.db, orgA.org_id);
    const mine = ids(await list(view, "mine"));
    expect(mine).toEqual(expect.arrayContaining([owed, colleagues]));
    expect(mine).not.toContain(shared);
    const res = await view.rpc("mod_client_portal_complete_task", {
      _id: owed,
    });
    expect(res.error?.code).toBe("42501");
  });

  it("staff list every portal client's tasks with the client's name", async () => {
    const all = await list(staff.db, "all");
    expect(all.rows.find((r) => r.id === owed)?.account_name).toMatch(/^Acme/);
    expect(ids(all)).not.toContain(internal);
    const mine = ids(await list(staff.db, "mine"));
    expect(mine).toContain(owed);
    expect(mine).not.toContain(shared);
  });
});

describe("disabling", () => {
  it("a disabled contact loses access even with an enabled account", async () => {
    await single(
      staff.db.rpc("mod_client_portal_set_contact", {
        _contact: contactA1,
        _status: "disabled",
      }),
    );
    expect(
      await single<boolean>(a1.db.rpc("mod_client_portal_access_ok", {})),
    ).toBe(false);
    const list = await a1.db.rpc("mod_client_portal_cases", {});
    expect(list.error?.code).toBe("42501");
    await single(
      staff.db.rpc("mod_client_portal_set_contact", {
        _contact: contactA1,
        _status: "active",
      }),
    );
    expect(
      await single<boolean>(a1.db.rpc("mod_client_portal_access_ok", {})),
    ).toBe(true);
  });

  it("access off locks every client out", async () => {
    await single(
      staff.db.rpc("mod_client_portal_save_settings", {
        _patch: { access: "off" },
      }),
    );
    expect(
      await single<boolean>(a1.db.rpc("mod_client_portal_access_ok", {})),
    ).toBe(false);
    expect(
      await single<boolean>(staff.db.rpc("mod_client_portal_access_ok", {})),
    ).toBe(true);
    await single(
      staff.db.rpc("mod_client_portal_save_settings", {
        _patch: { access: "invited" },
      }),
    );
  });
});

describe("workspace tenancy (0.3)", () => {
  let c1: User; // in two workspaces: Acme (A) and their own (C)
  let orgC: string;
  let accountC: string;
  let contactC1: string;
  let gamma: string; // an Account staff set up, no workspace yet
  let gammaOpp: string;

  beforeAll(async () => {
    await single(
      staff.db.rpc("mod_client_portal_save_settings", {
        _patch: { tenancy: "workspace" },
      }),
    );
    c1 = await user("cleo", `c${run}.test`);
    orgC = await workspace(c1, `Cyan ${run}`);
    const { data: orgA } = await admin
      .from("mod_crm_accounts")
      .select("linked_org_id")
      .eq("id", accountA)
      .single();
    await admin.from("memberships").insert({
      org_id: (orgA as { linked_org_id: string }).linked_org_id,
      user_id: c1.id,
      role: "member",
    });
    accountC = (
      await single<{ id: string }>(
        admin
          .from("mod_crm_accounts")
          .select("id")
          .eq("scope_id", scope)
          .eq("linked_org_id", orgC)
          .single(),
      )
    ).id;
    contactC1 = (
      await single<{ id: string }>(
        admin
          .from("mod_crm_contacts")
          .select("id")
          .eq("scope_id", scope)
          .eq("linked_user_id", c1.id)
          .single(),
      )
    ).id;
    gamma = (
      await single<{ id: string }>(
        staff.db
          .from("mod_crm_accounts")
          .insert({ scope_id: scope, name: `Gamma ${run}` })
          .select("id")
          .single(),
      )
    ).id;
    gammaOpp = (
      await single<{ id: string }>(
        staff.db
          .from("mod_crm_opportunities")
          .insert({
            scope_id: scope,
            name: `Gamma rebuild ${run}`,
            account_id: gamma,
            close_date: "2030-01-01",
            stage_name: "Propose",
          })
          .select("id")
          .single(),
      )
    ).id;
  });

  afterAll(async () => {
    await staff.db.rpc("mod_client_portal_save_settings", {
      _patch: { tenancy: "account" },
    });
  });

  it("every member of a workspace with an Account is its client", async () => {
    // Beta's account was never opened to the portal; its workspace counts.
    expect(
      await single<boolean>(b1.db.rpc("mod_client_portal_access_ok", {})),
    ).toBe(true);
  });

  it("someone in two workspaces sees the active one's company", async () => {
    await c1.db.from("profiles").update({ last_org_id: orgC }).eq("id", c1.id);
    const inC = await single<{ client: { accounts: { id: string }[] } }>(
      c1.db.rpc("mod_client_portal_me", {}),
    );
    expect(inC.client.accounts.map((a) => a.id)).toEqual([accountC]);
    const created = await single<{ id: string }>(
      c1.db.rpc("mod_client_portal_create_case", {
        _subject: "Filed under the active company",
      }),
    );
    const k = await single<{ account_id: string; contact_id: string }>(
      admin
        .from("mod_crm_cases")
        .select("account_id, contact_id")
        .eq("id", created.id)
        .single(),
    );
    expect(k).toEqual({ account_id: accountC, contact_id: contactC1 });

    const { data: orgA } = await admin
      .from("mod_crm_accounts")
      .select("linked_org_id")
      .eq("id", accountA)
      .single();
    await c1.db
      .from("profiles")
      .update({
        last_org_id: (orgA as { linked_org_id: string }).linked_org_id,
      })
      .eq("id", c1.id);
    const inA = await single<{ client: { accounts: { id: string }[] } }>(
      c1.db.rpc("mod_client_portal_me", {}),
    );
    expect(inA.client.accounts.map((a) => a.id)).toEqual([accountA]);
  });

  it("staff create a client's workspace from its Account; clients can't", async () => {
    const refused = await a1.db.rpc(
      "mod_client_portal_create_client_workspace",
      { _account: gamma },
    );
    expect(refused.error?.code).toBe("42501");
    const org = await single<string>(
      staff.db.rpc("mod_client_portal_create_client_workspace", {
        _account: gamma,
      }),
    );
    const linked = await single<{ linked_org_id: string }>(
      admin
        .from("mod_crm_accounts")
        .select("linked_org_id")
        .eq("id", gamma)
        .single(),
    );
    expect(linked.linked_org_id).toBe(org);
    const opened = await single<{ enabled: boolean }>(
      admin
        .from("mod_client_portal_accounts")
        .select("enabled")
        .eq("account_id", gamma)
        .single(),
    );
    expect(opened.enabled).toBe(true);
    // Idempotent: the same workspace again.
    const again = await single<string>(
      staff.db.rpc("mod_client_portal_create_client_workspace", {
        _account: gamma,
      }),
    );
    expect(again).toBe(org);
    await admin.from("organizations").delete().eq("id", org);
  });

  it("clients list their company's open deals; another company's is refused", async () => {
    const accOpp = await single<{ id: string }>(
      staff.db
        .from("mod_crm_opportunities")
        .insert({
          scope_id: scope,
          name: `Acme app ${run}`,
          account_id: accountA,
          close_date: "2030-01-01",
          stage_name: "Propose",
        })
        .select("id")
        .single(),
    );
    const mine = await single<{ id: string }[]>(
      a1.db.rpc("mod_client_portal_opportunities", {}),
    );
    expect(mine.map((o) => o.id)).toContain(accOpp.id);
    expect(mine.map((o) => o.id)).not.toContain(gammaOpp);

    const ok = await single<{ id: string }>(
      a1.db.rpc("mod_client_portal_create_case", {
        _subject: "About the app",
        _opportunity: accOpp.id,
      }),
    );
    const k = await single<{ opportunity_id: string; account_id: string }>(
      admin
        .from("mod_crm_cases")
        .select("opportunity_id, account_id")
        .eq("id", ok.id)
        .single(),
    );
    expect(k).toEqual({ opportunity_id: accOpp.id, account_id: accountA });

    const bad = await a1.db.rpc("mod_client_portal_create_case", {
      _subject: "Not my deal",
      _opportunity: gammaOpp,
    });
    expect(bad.error?.code).toBe("23514");

    const thread = await a1.db.from("mod_client_portal_threads").insert({
      scope_id: scope,
      contact_id: contactA1,
      account_id: accountA,
      opportunity_id: gammaOpp,
      subject: "Wrong deal",
    });
    expect(thread.error).not.toBeNull();
  });

  it("staff make a deal's project once (Projects ≥ 0.2), and Projects is locked to Companies", async (ctx) => {
    const lock = await admin
      .from("mod_projects_site")
      .select("mode, locked_by")
      .maybeSingle();
    if (lock.error) {
      ctx.skip(); // Projects isn't installed here
      return;
    }
    expect(lock.data).toEqual({
      mode: "companies",
      locked_by: "client-portal",
    });

    const project = await staff.db.rpc(
      "mod_client_portal_create_opportunity_project",
      { _opportunity: gammaOpp },
    );
    // Gamma's workspace was deleted above: create it again first.
    expect(project.error?.message).toMatch(/no workspace/i);
    await single(
      staff.db.rpc("mod_client_portal_create_client_workspace", {
        _account: gamma,
      }),
    );
    const first = await single<{ project_id: string; org_id: string }>(
      staff.db.rpc("mod_client_portal_create_opportunity_project", {
        _opportunity: gammaOpp,
      }),
    );
    const second = await single<{ project_id: string }>(
      staff.db.rpc("mod_client_portal_create_opportunity_project", {
        _opportunity: gammaOpp,
      }),
    );
    expect(second.project_id).toBe(first.project_id);
    await admin.from("organizations").delete().eq("id", first.org_id);
  });

  it("the consistency check is staff-only", async () => {
    const issues = await staff.db.rpc("mod_client_portal_consistency", {});
    expect(issues.error).toBeNull();
    expect(Array.isArray(issues.data)).toBe(true);
    const refused = await a1.db.rpc("mod_client_portal_consistency", {});
    expect(refused.error?.code).toBe("42501");
  });
});
