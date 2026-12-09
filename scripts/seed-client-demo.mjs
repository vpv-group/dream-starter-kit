#!/usr/bin/env node
// Local-only demo data for the agency setup: CRM + Client portal + Projects
// (+ Notes and Draw when installed). Creates a staff editor, a partner
// company with an owner and a manager, and five client companies, each with
// a client login, CRM records, tickets, a quote, a project with tasks, a
// note and a board. Records are written AS the dev admin through the same
// RPCs/RLS the UI uses; only users and memberships use the service role.
//
//   node scripts/seed-client-demo.mjs        (after pnpm dev:setup)
//
// Idempotent enough to re-run: it skips a client company that already exists.
// Never point this at production — it refuses any non-local Supabase URL.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import path from "node:path";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const require = createRequire(path.join(root, "packages/api/package.json"));
const { createClient } = require("@supabase/supabase-js");

const env = Object.fromEntries(
  readFileSync(path.join(root, ".env"), "utf8")
    .split("\n")
    .filter((l) => /^[A-Z0-9_]+=/.test(l))
    .map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, "")];
    }),
);
const URL_ = env.NEXT_PUBLIC_SUPABASE_URL;
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(URL_ ?? "")) {
  throw new Error(`refusing to seed a non-local Supabase (${URL_})`);
}
const ANON = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const SERVICE = env.SUPABASE_SERVICE_ROLE_KEY;
const admin = JSON.parse(readFileSync(path.join(root, ".dream/dev-admin.json"), "utf8"));
// One generated password for every demo login, kept beside the dev admin's
// (.dream/ is gitignored) so re-runs and sign-ins reuse it.
const demoFile = path.join(root, ".dream/demo-users.json");
const PASSWORD = existsSync(demoFile)
  ? JSON.parse(readFileSync(demoFile, "utf8")).password
  : `Demo-${randomBytes(9).toString("base64url")}`;
writeFileSync(demoFile, JSON.stringify({ password: PASSWORD }, null, 2) + "\n");

const svc = createClient(URL_, SERVICE, { auth: { persistSession: false } });

async function must(p, what) {
  const { data, error } = await p;
  if (error) throw new Error(`${what}: ${error.message}`);
  return data;
}

async function ensureUser(email, name) {
  const list = await must(svc.auth.admin.listUsers({ perPage: 1000 }), "listUsers");
  const found = list.users.find((u) => u.email === email);
  if (found) return found.id;
  const u = await must(
    svc.auth.admin.createUser({
      email,
      password: PASSWORD,
      email_confirm: true,
      user_metadata: { full_name: name, name },
    }),
    `createUser ${email}`,
  );
  return u.user.id;
}

async function signIn(email, password) {
  const c = createClient(URL_, ANON, { auth: { persistSession: false } });
  await must(c.auth.signInWithPassword({ email, password }), `sign in ${email}`);
  return c;
}

async function addMember(orgId, userId, role) {
  const { error } = await svc
    .from("memberships")
    .upsert({ org_id: orgId, user_id: userId, role }, { onConflict: "org_id,user_id" });
  if (error) throw new Error(`membership: ${error.message}`);
}

const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);

const CLIENTS = [
  {
    name: "Acme Robotics", industry: "Manufacturing", partner: true,
    client: ["maria@acme-robotics.test", "Maria", "Lopez"],
    message: ["Wireframe feedback", "Love the dashboard layout. Can we move alerts to the top?"],
    deal: ["Warehouse automation dashboard", 48000, "Propose", 30],
    project: "Warehouse dashboard",
    tasks: [["Discovery workshop", "done"], ["Data model", "done"], ["Dashboard wireframes", "in_review"], ["Realtime telemetry feed", "in_progress"], ["Alerting rules", "ready"], ["UAT with ops team", "backlog"]],
    cases: [["Login loop on staging", "High", "Working"], ["Export CSV of robot uptime", "Medium", "New"]],
  },
  {
    name: "Bloom Health", industry: "Healthcare", partner: true,
    client: ["sam@bloomhealth.test", "Sam", "Okafor"],
    message: ["Launch date?", "Our board asks whether we can still launch before Jan 15."],
    deal: ["Patient intake app", 92000, "Negotiate", 14],
    project: "Patient intake app",
    tasks: [["HIPAA review", "done"], ["Intake form builder", "in_progress"], ["E-signature step", "in_progress"], ["Insurance card OCR", "ready"], ["Clinic admin roles", "backlog"], ["App Store submission", "backlog"]],
    cases: [["Form won't submit on iPad", "High", "Escalated"], ["Add Spanish copy", "Low", "Waiting on Customer"]],
  },
  {
    name: "Cedar & Pine Realty", industry: "Construction", partner: false,
    client: ["lee@cedarpine.test", "Lee", "Chen"],
    message: ["Thank you!", "The new site is live and our agents love it."],
    deal: ["Listings site redesign", 26000, "Closed Won", -20],
    project: "Listings site redesign",
    tasks: [["Brand refresh", "done"], ["Listing page template", "done"], ["Map search", "done"], ["MLS sync", "done"], ["Launch checklist", "in_review"]],
    cases: [["Broken image on listing #4471", "Medium", "Closed"]],
  },
  {
    name: "Driftwood Coffee", industry: "Retail", partner: false,
    client: ["ana@driftwood.test", "Ana", "Silva"],
    deal: ["Loyalty program", 15000, "Qualify", 60],
    project: "Loyalty program",
    tasks: [["Kickoff call", "done"], ["Points rules", "backlog"], ["POS integration spike", "backlog"]],
    cases: [],
  },
  {
    name: "Evergreen Logistics", industry: "Transportation", partner: true,
    client: ["omar@evergreen.test", "Omar", "Haddad"],
    message: ["GPS vendor pricing", "The vendor came back at $28/vehicle. Does that change the plan?"],
    deal: ["Fleet tracking portal", 64000, "Propose", 45],
    project: "Fleet tracking portal",
    tasks: [["Requirements", "done"], ["GPS vendor eval", "in_progress"], ["Driver app prototype", "ready"], ["Dispatcher map", "backlog"], ["Billing export", "backlog"]],
    // overdue task to make "at risk" visible
    overdue: true,
    cases: [["Driver can't reset password", "High", "New"], ["Weekly report is empty", "Medium", "Working"], ["Question about invoice", "Low", "Waiting on Customer"]],
  },
];

async function main() {
  // People -------------------------------------------------------------------
  const staffId = await ensureUser("staff@dream.test", "Jordan Staff");
  const pOwnerId = await ensureUser("partner@dream.test", "Priya Partner");
  const pMgrId = await ensureUser("partner.manager@dream.test", "Theo Manager");

  const A = await signIn(admin.email, admin.password);
  await must(A.rpc("kit_set_user_role", { _user: staffId, _role: "editor" }), "staff role");

  // CRM: company scope + Partners on ------------------------------------------
  await must(A.rpc("mod_crm_ensure_scope", {}), "crm scope");
  await must(A.rpc("mod_crm_set_partners_enabled", { _on: true }), "partners on");
  // Portal: client companies are workspaces (locks Projects to Companies).
  await must(A.rpc("mod_client_portal_save_settings", { _patch: { tenancy: "workspace", access: "invited" } }), "portal settings");
  const scope = await must(A.rpc("mod_crm_company_scope"), "company scope");
  if (!scope) throw new Error("no company CRM scope");

  // Partner company -----------------------------------------------------------
  let { data: pAcct } = await A.from("mod_crm_accounts").select("id, linked_org_id").eq("name", "Northwind Studio").maybeSingle();
  if (!pAcct) {
    pAcct = await must(A.from("mod_crm_accounts").insert({ scope_id: scope, name: "Northwind Studio", type: "Channel Partner / Reseller", industry: "Consulting" }).select("id, linked_org_id").single(), "partner account");
  }
  const partnerOrg = await must(A.rpc("mod_crm_make_partner", { _account: pAcct.id }), "make partner");
  await addMember(partnerOrg, pOwnerId, "owner");
  await addMember(partnerOrg, pMgrId, "member");
  await must(A.rpc("kit_set_user_role", { _user: pOwnerId, _role: "partner" }), "partner role");
  await must(A.rpc("kit_set_user_role", { _user: pMgrId, _role: "partner" }), "partner role 2");

  // Clients -------------------------------------------------------------------
  for (const c of CLIENTS) {
    const { data: existing } = await A.from("mod_crm_accounts").select("id").eq("name", c.name).is("deleted_at", null).maybeSingle();
    if (existing) {
      console.log(`skip ${c.name} (exists)`);
      continue;
    }
    const slug = c.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    const ws = await must(A.rpc("staff_create_workspace", { _name: c.name, _slug: slug }), `workspace ${c.name}`);
    const orgId = ws.id ?? ws;
    // The CRM adopts the workspace as an Account (010_workspace_links); find it.
    let { data: acct } = await A.from("mod_crm_accounts").select("id").eq("linked_org_id", orgId).maybeSingle();
    if (!acct) {
      acct = await must(A.from("mod_crm_accounts").insert({ scope_id: scope, name: c.name, linked_org_id: orgId }).select("id").single(), "account");
    }
    await must(A.from("mod_crm_accounts").update({ industry: c.industry, type: "Customer - Direct", website: `https://${slug}.test` }).eq("id", acct.id), "account fields");

    const [email, first, last] = c.client;
    const clientId = await ensureUser(email, `${first} ${last}`);
    await addMember(orgId, clientId, "owner");
    // The CRM may have made a contact for the signup; link or create it.
    let { data: contact } = await A.from("mod_crm_contacts").select("id").eq("email", email).maybeSingle();
    if (!contact) {
      contact = await must(A.from("mod_crm_contacts").insert({ scope_id: scope, first_name: first, last_name: last, email, account_id: acct.id, title: "Head of Operations", linked_user_id: clientId }).select("id").single(), "contact");
    } else {
      await must(A.from("mod_crm_contacts").update({ account_id: acct.id, linked_user_id: clientId }).eq("id", contact.id), "contact link");
    }

    const [dealName, amount, stage, closeIn] = c.deal;
    const opp = await must(A.from("mod_crm_opportunities").insert({ scope_id: scope, name: dealName, account_id: acct.id, contact_id: contact.id, amount, stage_name: stage, close_date: day(closeIn) }).select("id").single(), "opportunity");

    for (const [subject, priority, status] of c.cases) {
      const cs = await must(A.from("mod_crm_cases").insert({ scope_id: scope, subject, priority, status, origin: "Web", account_id: acct.id, contact_id: contact.id, description: `${subject} — reported by ${first}.` }).select("id").single(), "case");
      await must(A.from("mod_crm_case_comments").insert({ scope_id: scope, case_id: cs.id, comment_body: "Thanks — we're looking into it.", is_published: true }), "case comment");
    }

    await must(A.from("mod_crm_tasks").insert([
      { scope_id: scope, subject: `Send ${first} the weekly update`, status: "Not Started", priority: "Normal", activity_date: day(c.overdue ? -3 : 2), account_id: acct.id, contact_id: contact.id, visible_to_client: true, assigned_to_client: false },
      { scope_id: scope, subject: "Approve wireframes", status: "Not Started", priority: "High", activity_date: day(c.overdue ? -5 : 5), account_id: acct.id, contact_id: contact.id, visible_to_client: true, assigned_to_client: true },
    ]), "crm tasks");

    // Portal: a quote (inserts are always drafts); open deals get it sent.
    const q = await must(A.from("mod_client_portal_quotes").insert({ scope_id: scope, opportunity_id: opp.id, account_id: acct.id, contact_id: contact.id, title: `${dealName} — phase 1`, valid_until: day(30) }).select("id").single(), "quote");
    await must(A.from("mod_client_portal_quote_lines").insert([
      { quote_id: q.id, position: 0, description: "Design & discovery", quantity: 1, unit_price: Math.round(amount * 0.25) },
      { quote_id: q.id, position: 1, description: "Build sprint (2 weeks)", quantity: 3, unit_price: Math.round(amount * 0.25) },
    ]), "quote lines");
    if (!/^Closed/.test(stage)) await must(A.rpc("mod_client_portal_send_quote", { _quote: q.id }), "send quote");

    // Projects: the client's company workspace, a project linked to the deal.
    const pws = await must(A.rpc("mod_projects_ensure_workspace", { _org: orgId }), "projects ws");
    const proj = await must(A.from("mod_projects_projects").insert({ workspace_id: pws.id, name: c.project, description_md: `Delivery for **${c.name}**.`, created_by: (await A.auth.getUser()).data.user.id }).select("id").single(), "project");
    await A.rpc("mod_projects_link_record", { _project: proj.id, _ref: { kind: "crm.opportunity", id: opp.id, label: dealName } });
    let i = 0;
    for (const [title, status] of c.tasks) {
      const closed = status === "done";
      await must(A.from("mod_projects_tasks").insert({
        workspace_id: pws.id, project_id: proj.id, title, status_key: status,
        state: closed ? "closed" : "open", state_reason: closed ? "completed" : null,
        priority_key: i === 0 ? "high" : null,
        target_date: day(c.overdue && !closed ? -2 - i : 7 + i * 5), position: i++,
      }), `task ${title}`);
    }

    // Notes + Draw, when installed.
    const nws = await A.rpc("mod_notes_ensure_workspace", { _org: orgId });
    if (!nws.error) {
      const { error } = await A.from("mod_notes_items").insert({ workspace_id: nws.data.id, created_by: (await A.auth.getUser()).data.user.id, title: `${c.name} — kickoff notes`, status: "in_progress" });
      if (error) console.warn(`note ${c.name}: ${error.message}`);
    }
    const dws = await A.rpc("mod_draw_ensure_workspace", { _org: orgId });
    if (!dws.error) {
      const { error } = await A.from("mod_draw_boards").insert({ workspace_id: dws.data.id, created_by: (await A.auth.getUser()).data.user.id, title: `${c.name} — user flow` });
      if (error) console.warn(`board ${c.name}: ${error.message}`);
    }

    if (c.partner) await must(A.rpc("mod_crm_assign_partner", { _partner_org: partnerOrg, _account: acct.id }), "assign partner");

    // The client writes to the team (as the client, through the portal's RLS).
    if (c.message) {
      const C = await signIn(email, PASSWORD);
      const [me] = await must(C.rpc("mod_client_portal_identity"), "client identity");
      if (!me?.contact_id) throw new Error(`${email} has no portal identity`);
      const t = await must(C.from("mod_client_portal_threads").insert({ scope_id: me.scope_id, contact_id: me.contact_id, account_id: me.account_ids?.[0] ?? null, subject: c.message[0] }).select("id").single(), "thread");
      await must(C.from("mod_client_portal_messages").insert({ thread_id: t.id, body: c.message[1] }), "message");
    }
    console.log(`seeded ${c.name}`);
  }

  console.log(`
Logins (password in .dream/demo-users.json unless noted):
  Owner/admin  ${admin.email} (password in .dream/dev-admin.json)
  Staff editor staff@dream.test
  Partner      partner@dream.test (owner of Northwind Studio)  partner.manager@dream.test
  Clients      ${CLIENTS.map((c) => c.client[0]).join("  ")}
Partner Northwind Studio is assigned: ${CLIENTS.filter((c) => c.partner).map((c) => c.name).join(", ")}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
