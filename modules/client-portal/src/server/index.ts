import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { BasePayload } from "payload";

import type { ModPublicRouteTable, ModRouteTable } from "@acme/mod-kit/server";
import { notify } from "@acme/mod-notifications/server";

import type { Database } from "../db/database.types";
import type { PayloadFormDoc, RouteRow } from "./forms";
import { INBOUND_PARSERS } from "../email/inbound";
import { CATEGORIES } from "../notifications/categories";
import { PORTAL_PATHS } from "../paths";
import { PREVIEW_READ_ONLY } from "../preview";
import { attachmentProblem } from "../validators/portal";
import { CLIENT_VIEW_HEADER, withClientView } from "../view";
import { toPortalForm, validateSubmission } from "./forms";
import {
  BUCKET,
  ensureBucket,
  json,
  safeEqual,
  serviceClient,
} from "./service";

/** Hub services and the contract for sync adapters (docs/SYNC.md). */
export {
  activeConnections,
  applyExternalChanges,
  connectionSecret,
  pullChanges,
  pushPending,
  saveConnectionSecret,
} from "./sync";
export type * from "../sync/types";
export {
  DEFAULT_REVERSE_STATUS,
  DEFAULT_STATUS_MAP,
  inScope,
  localStatus,
  statusCategory,
  toLocalPatch,
  toWorkItem,
} from "../sync/engine";

const asString = (v: unknown): string => (typeof v === "string" ? v : "");

/**
 * The caller's RLS client, typed with the portal's own generated types
 * (the host's types may not include the module's tables in a fresh clone).
 */
function portalDb(client: unknown, req?: Request): SupabaseClient<Database> {
  const db = client as SupabaseClient<Database>;
  // The client pages' view (view.ts): the database honours it for staff only.
  const view = req?.headers.get(CLIENT_VIEW_HEADER);
  return view ? withClientView(db, view) : db;
}

const OWNER_TYPES = [
  "case",
  "case_comment",
  "thread",
  "message",
  "quote",
] as const;
type OwnerType = (typeof OWNER_TYPES)[number];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function errorMessage(e: unknown): string {
  if (e && typeof e === "object" && "message" in e) return String(e.message);
  return "Something went wrong";
}

// ---------------------------------------------------------------------------
// Forms: Payload form-builder forms the portal shows (form_routes decides)
// ---------------------------------------------------------------------------

async function loadForms(
  payload: BasePayload,
  ids: string[],
): Promise<PayloadFormDoc[]> {
  // A route can name a form id this database can't hold (numeric ids by
  // default); skip it instead of failing the whole list.
  const numeric = payload.db.defaultIDType === "number";
  const valid = numeric ? ids.filter((id) => /^\d+$/.test(id)) : ids;
  if (!valid.length) return [];
  const res = await payload.find({
    collection: "forms",
    where: { id: { in: valid } },
    depth: 0,
    limit: 100,
    overrideAccess: true,
  });
  return res.docs as unknown as PayloadFormDoc[];
}

// ---------------------------------------------------------------------------
// Authed routes (/api/mod/client-portal/*)
// ---------------------------------------------------------------------------

/** Authed + rate-limited by the host dispatcher (golden rule #6). */
export const routes: ModRouteTable = {
  /** The forms shown in the portal (RLS on form_routes decides). */
  "GET /forms": async (req, ctx) => {
    const { data, error } = await portalDb(ctx.supabase, req)
      .from("mod_client_portal_form_routes")
      .select("form_id, action, title, description, sort_order")
      .order("sort_order");
    if (error) return json(403, { error: error.message });
    const list: RouteRow[] = data;
    const docs = await loadForms(
      await ctx.getPayload(),
      list.map((r) => r.form_id),
    );
    const byId = new Map(docs.map((d) => [String(d.id), d]));
    const forms = list.flatMap((r) => {
      const doc = byId.get(r.form_id);
      return doc ? [toPortalForm(doc, r)] : [];
    });
    return Response.json({ forms });
  },

  "GET /forms/one": async (req, ctx) => {
    const id = new URL(req.url).searchParams.get("id") ?? "";
    const { data } = await portalDb(ctx.supabase, req)
      .from("mod_client_portal_form_routes")
      .select("form_id, action, title, description")
      .eq("form_id", id)
      .maybeSingle();
    const route: RouteRow | null = data;
    if (!route) return json(404, { error: "Form not found" });
    const [doc] = await loadForms(await ctx.getPayload(), [id]);
    if (!doc) return json(404, { error: "Form not found" });
    return Response.json({ form: toPortalForm(doc, route) });
  },

  /** Store the Payload submission, then route it into the CRM. */
  "POST /forms/submit": async (req, ctx) => {
    const body = (await req.json().catch(() => null)) as {
      formId?: string;
      values?: Record<string, unknown>;
    } | null;
    const formId = body?.formId ?? "";
    // A preview is read-only: refuse before storing a Payload submission.
    const { data: previewing } = await portalDb(ctx.supabase, req).rpc(
      "mod_client_portal_previewing",
    );
    if (previewing) return json(403, { error: PREVIEW_READ_ONLY });
    const { data } = await portalDb(ctx.supabase, req)
      .from("mod_client_portal_form_routes")
      .select("form_id, action, title, description")
      .eq("form_id", formId)
      .maybeSingle();
    const route: RouteRow | null = data;
    if (!route) return json(404, { error: "Form not found" });
    const payload = await ctx.getPayload();
    const [doc] = await loadForms(payload, [formId]);
    if (!doc) return json(404, { error: "Form not found" });
    const form = toPortalForm(doc, route);
    const { answers, error } = validateSubmission(form, body?.values ?? {});
    if (error) return json(400, { error });
    const submission = (await payload.create({
      collection: "form-submissions",
      data: {
        form: Number(doc.id),
        submissionData: answers.map((a) => ({
          field: a.field,
          value: a.value,
        })),
      },
      overrideAccess: true,
    })) as { id: number | string };
    const { data: result, error: rpcError } = await portalDb(
      ctx.supabase,
      req,
    ).rpc("mod_client_portal_submit_form", {
      _form_id: formId,
      _form_title: doc.title,
      _answers: answers.map((a) => ({ label: a.label, value: a.value })),
      _submission_id: String(submission.id),
    });
    if (rpcError) return json(400, { error: rpcError.message });
    return Response.json(result);
  },

  /** Upload an attachment (authorized by the database, stored privately). */
  "POST /files/upload": async (req, ctx) => {
    // react-native's global FormData type lacks .get(); at runtime this is
    // the web FormData.
    const form = (await req.formData().catch(() => null)) as {
      get(name: string): unknown;
    } | null;
    const ownerType = asString(form?.get("ownerType")) as OwnerType;
    const ownerId = asString(form?.get("ownerId"));
    const file = form?.get("file");
    if (
      !OWNER_TYPES.includes(ownerType) ||
      !UUID.test(ownerId) ||
      !(file instanceof Blob)
    )
      return json(400, { error: "Missing file or owner" });
    const problem = attachmentProblem(file);
    if (problem) return json(400, { error: problem });
    const { data: auth, error } = await portalDb(ctx.supabase).rpc(
      "mod_client_portal_authorize_upload",
      { _owner_type: ownerType, _owner_id: ownerId },
    );
    const target = (
      auth as
        | {
            scope_id: string;
            contact_id: string | null;
            account_id: string | null;
            is_internal: boolean;
          }[]
        | null
    )?.[0];
    if (error || !target)
      return json(error?.code === "42501" ? 403 : 404, {
        error: error?.message ?? "Not found",
      });

    const service = serviceClient();
    await ensureBucket(service);
    const name = file instanceof File ? file.name : "upload";
    const safe = name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-120) || "file";
    const path = `${target.scope_id}/${ownerType}/${ownerId}/${crypto.randomUUID()}-${safe}`;
    const up = await service.storage
      .from(BUCKET)
      .upload(path, await file.arrayBuffer(), { contentType: file.type });
    if (up.error) return json(500, { error: "Upload failed" });
    const { data: id, error: insertError } = await service.rpc(
      "mod_client_portal_add_attachment",
      {
        _owner_type: ownerType,
        _owner_id: ownerId,
        _scope: target.scope_id,
        _contact: target.contact_id ?? undefined,
        _account: target.account_id ?? undefined,
        _path: path,
        _file_name: name.slice(0, 255),
        _mime_type: file.type,
        _size: file.size,
        _is_internal: target.is_internal,
        _uploaded_by: ctx.user.id,
      },
    );
    if (insertError) {
      await service.storage.from(BUCKET).remove([path]);
      return json(500, { error: "Upload failed" });
    }
    return Response.json({ id });
  },

  /** A 5-minute signed link, if RLS lets the caller see the attachment. */
  "GET /files/url": async (req, ctx) => {
    const id = new URL(req.url).searchParams.get("id") ?? "";
    if (!UUID.test(id)) return json(400, { error: "Bad id" });
    const { data } = await portalDb(ctx.supabase)
      .from("mod_client_portal_attachments")
      .select("path, file_name")
      .eq("id", id)
      .maybeSingle();
    const row = data;
    if (!row) return json(404, { error: "Not found" });
    const signed = await serviceClient()
      .storage.from(BUCKET)
      .createSignedUrl(row.path, 300, { download: row.file_name });
    if (signed.error) return json(500, { error: "Couldn't create a link" });
    return Response.json({ url: signed.data.signedUrl });
  },

  /**
   * Staff (the /admin settings): every Payload form, and whether the
   * server-side pieces of reply by email are configured.
   */
  "GET /staff/setup": async (_req, ctx) => {
    const { data: staff } = await portalDb(ctx.supabase).rpc(
      "mod_client_portal_is_staff",
    );
    if (staff !== true) return json(403, { error: "Staff only" });
    const payload = await ctx.getPayload();
    const res = await payload.find({
      collection: "forms",
      depth: 0,
      limit: 200,
      sort: "title",
      overrideAccess: true,
    });
    return Response.json({
      forms: (res.docs as { id: number | string; title: string }[]).map(
        (d) => ({ id: String(d.id), title: d.title }),
      ),
      inboundSecretSet: !!process.env.MOD_CLIENT_PORTAL_INBOUND_SECRET,
      cronSecretSet: !!process.env.CRON_SECRET,
    });
  },

  /**
   * Staff: invite, enable or disable a contact. The database checks staff;
   * contacts without a login get a Supabase invite, others a notification.
   */
  "POST /staff/access": async (req, ctx) => {
    const body = (await req.json().catch(() => null)) as {
      contactId?: string;
      status?: string;
    } | null;
    const contactId = body?.contactId ?? "";
    const status = body?.status ?? "";
    if (
      !UUID.test(contactId) ||
      !["invited", "active", "disabled"].includes(status)
    )
      return json(400, { error: "Bad request" });
    const { data, error } = await portalDb(ctx.supabase).rpc(
      "mod_client_portal_set_contact",
      { _contact: contactId, _status: status },
    );
    if (error)
      return json(error.code === "42501" ? 403 : 400, {
        error: error.message,
      });
    const c = (
      data as
        | {
            linked_user_id: string | null;
            email: string | null;
            name: string | null;
          }[]
        | null
    )?.[0];
    let invited = false;
    let notified = false;
    // Kit ≥ 2.11: when the contact's Account has a workspace, the invitation
    // is to that workspace — one email, and joining it opens the portal
    // (workspace tenancy) and their company's projects.
    const workspace =
      status !== "disabled" && c?.email
        ? await contactWorkspace(ctx.supabase, contactId)
        : null;
    if (workspace && c?.email && ctx.host.workspaces) {
      try {
        const [row] = await ctx.host.workspaces.invite({
          orgId: workspace.orgId,
          emails: [c.email],
          role: workspace.hasOwner ? "member" : "owner",
        });
        invited = row?.result === "sent" || row?.result === "existing_account";
      } catch (e) {
        return json(400, { error: errorMessage(e) });
      }
    }
    if (status !== "disabled" && c && !workspace) {
      if (!c.linked_user_id && c.email) {
        const origin = new URL(req.url).origin;
        const { error: inviteError } =
          await serviceClient().auth.admin.inviteUserByEmail(c.email, {
            redirectTo: `${origin}/accept-invite`,
            data: c.name ? { display_name: c.name } : undefined,
          });
        if (
          inviteError &&
          !/already been registered|already exists/i.test(inviteError.message)
        )
          return json(400, { error: inviteError.message });
        invited = !inviteError;
      } else if (c.linked_user_id) {
        await notify(serviceClient() as never, {
          userId: c.linked_user_id,
          category: CATEGORIES.accessEnabled.key,
          title: "You can now use the client portal",
          body: "Open tickets, message our team and review quotes.",
          url: PORTAL_PATHS.home,
          dedupeKey: `access:${contactId}:${new Date().toISOString().slice(0, 10)}`,
          sourceModule: "client-portal",
          payload: {
            email: {
              subject: "Your client portal is ready",
              text: "You now have access to our client portal: open tickets, message our team and review quotes.",
              action: { label: "Open the portal", url: PORTAL_PATHS.home },
            },
          },
        }).catch(() => null);
        notified = true;
      }
    }
    return Response.json({ invited, notified });
  },

  /**
   * Staff: create a client's workspace from its CRM Account (no owner yet;
   * it adopts the Account and opens the portal for it), then invite people.
   * body: { accountId, name?, invites?: { email, role }[] }
   */
  "POST /staff/client-workspace": async (req, ctx) => {
    const body = (await req.json().catch(() => null)) as {
      accountId?: string;
      name?: string;
      invites?: { email?: string; role?: string }[];
    } | null;
    const accountId = body?.accountId ?? "";
    if (!UUID.test(accountId)) return json(400, { error: "Bad request" });
    const { data: orgId, error } = await portalDb(ctx.supabase).rpc(
      "mod_client_portal_create_client_workspace",
      { _account: accountId, _name: asString(body?.name) || undefined },
    );
    if (error || !orgId)
      return json(error?.code === "42501" ? 403 : 400, {
        error: error?.message ?? "Couldn't create the workspace.",
      });
    const results: { email: string; role: string; result: string }[] = [];
    const invites = (body?.invites ?? []).slice(0, 50);
    if (invites.length > 0) {
      if (!ctx.host.workspaces)
        return json(400, { error: "Needs Dream kit 2.11 or later." });
      for (const role of ["owner", "admin", "member"] as const) {
        const emails = invites
          .filter((i) => (i.role ?? "member") === role)
          .map((i) => asString(i.email).trim())
          .filter(Boolean);
        if (emails.length === 0) continue;
        try {
          const rows = await ctx.host.workspaces.invite({
            orgId,
            emails,
            role,
          });
          for (const r of rows)
            results.push({ email: r.email, role, result: r.result });
        } catch (e) {
          for (const email of emails)
            results.push({ email, role, result: errorMessage(e) });
        }
      }
    }
    return Response.json({ orgId, results });
  },

  /** Staff: the project for a CRM Opportunity (Projects ≥ 0.2), made once. */
  "POST /staff/opportunity-project": async (req, ctx) => {
    const body = (await req.json().catch(() => null)) as {
      opportunityId?: string;
    } | null;
    const opportunityId = body?.opportunityId ?? "";
    if (!UUID.test(opportunityId)) return json(400, { error: "Bad request" });
    const { data, error } = await portalDb(ctx.supabase).rpc(
      "mod_client_portal_create_opportunity_project",
      { _opportunity: opportunityId },
    );
    if (error)
      return json(error.code === "42501" ? 403 : 400, {
        error: error.message,
      });
    const row = data as { project_id: string; org_id: string } | null;
    return Response.json({
      projectId: row?.project_id ?? null,
      orgId: row?.org_id ?? null,
    });
  },

  /** Staff: what drifted between workspaces, Accounts, threads and projects. */
  "GET /staff/consistency": async (_req, ctx) => {
    const { data, error } = await portalDb(ctx.supabase).rpc(
      "mod_client_portal_consistency",
    );
    if (error)
      return json(error.code === "42501" ? 403 : 400, {
        error: error.message,
      });
    return Response.json({ issues: data });
  },
};

/**
 * The workspace of a contact's Account (staff read the CRM under its RLS),
 * and whether it has an owner yet. Null when the Account has none.
 */
async function contactWorkspace(
  supabase: unknown,
  contactId: string,
): Promise<{ orgId: string; hasOwner: boolean } | null> {
  const db = supabase as SupabaseClient;
  const { data: contact } = await db
    .from("mod_crm_contacts")
    .select("account_id")
    .eq("id", contactId)
    .maybeSingle<{ account_id: string | null }>();
  const accountId = contact?.account_id;
  if (!accountId) return null;
  const { data: account } = await db
    .from("mod_crm_accounts")
    .select("linked_org_id")
    .eq("id", accountId)
    .maybeSingle<{ linked_org_id: string | null }>();
  const orgId = account?.linked_org_id;
  if (!orgId) return null;
  const { data: members } = (await db.rpc("workspace_members", {
    _org: orgId,
  })) as { data: { role: string }[] | null };
  const hasOwner = (members ?? []).some((m) => m.role === "owner");
  return { orgId, hasOwner };
}

// ---------------------------------------------------------------------------
// Public routes — each authenticates itself
// ---------------------------------------------------------------------------

async function readBody(req: Request): Promise<Record<string, unknown> | null> {
  const type = req.headers.get("content-type") ?? "";
  if (type.includes("application/json"))
    return (await req.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
  if (type.includes("form")) {
    const form = (await req.formData().catch(() => null)) as {
      forEach(cb: (value: unknown, key: string) => void): void;
    } | null;
    if (!form) return null;
    const out: Record<string, unknown> = {};
    form.forEach((v, k) => {
      if (typeof v === "string") out[k] = v;
    });
    return out;
  }
  return null;
}

/** The secret from `Authorization: Basic …` (password), Bearer, or a header. */
export function presentedSecret(req: Request): string {
  const auth = req.headers.get("authorization") ?? "";
  if (auth.startsWith("Basic ")) {
    try {
      const decoded = atob(auth.slice(6));
      return decoded.slice(decoded.indexOf(":") + 1);
    } catch {
      return "";
    }
  }
  if (auth.startsWith("Bearer ")) return auth.slice(7);
  return req.headers.get("x-client-portal-secret") ?? "";
}

export const publicRoutes: ModPublicRouteTable = {
  /**
   * Reply by email. Point the inbound provider at
   * /api/mod/client-portal/email/inbound?provider=postmark|sendgrid|mailgun|generic
   * with MOD_CLIENT_PORTAL_INBOUND_SECRET as the basic-auth password or a
   * Bearer token (docs/EMAIL.md).
   */
  "POST /email/inbound": async (req) => {
    const secret = process.env.MOD_CLIENT_PORTAL_INBOUND_SECRET ?? "";
    if (!secret) return json(503, { error: "Inbound email isn't configured" });
    if (!safeEqual(presentedSecret(req), secret))
      return json(401, { error: "Unauthorized" });
    const provider = new URL(req.url).searchParams.get("provider") ?? "generic";
    const parse = INBOUND_PARSERS[provider];
    if (!parse) return json(400, { error: `Unknown provider ${provider}` });
    const body = await readBody(req);
    const email = body ? parse(body) : null;
    if (!email) return json(400, { error: "Couldn't read the email" });
    try {
      const { data, error } = await serviceClient().rpc(
        "mod_client_portal_apply_inbound_email",
        {
          _provider: email.provider,
          _message_id: email.messageId,
          _from: email.from,
          _from_name: email.fromName ?? "",
          _to: email.to,
          _subject: email.subject,
          _text: email.text,
          _full_text: email.fullText,
        },
      );
      if (error) return json(500, { error: error.message });
      // 200 even when rejected: providers retry errors, and a rejected
      // email (wrong sender, bad token) won't succeed on retry.
      return Response.json(data);
    } catch (e) {
      return json(500, { error: errorMessage(e) });
    }
  },

  /** Daily housekeeping (expire quotes, prune logs). Bearer CRON_SECRET. */
  "POST /cron/housekeeping": async (req) => {
    const secret = process.env.CRON_SECRET ?? "";
    if (!secret || !safeEqual(presentedSecret(req), secret))
      return json(401, { error: "Unauthorized" });
    const { data, error } = await serviceClient().rpc(
      "mod_client_portal_housekeeping",
    );
    if (error) return json(500, { error: error.message });
    return Response.json(data);
  },
};
