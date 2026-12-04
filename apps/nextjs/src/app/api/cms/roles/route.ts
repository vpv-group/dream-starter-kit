import { NextResponse } from "next/server";
import { z } from "zod/v4";

import { createClient } from "~/lib/supabase/server";

/**
 * Roles & Permissions (docs/ROLES.md) for /admin → Settings → Roles &
 * Permissions and the Users → Role picker.
 *
 * Every call runs as the signed-in person (their own Supabase session), so
 * the database decides: reads are open to signed-in staff, and the write
 * RPCs (kit_save_role, kit_set_role_permissions, …) check roles.manage and
 * the owner-only rules themselves and audit each change.
 */
export const dynamic = "force-dynamic";

async function session() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: kind } = await supabase.rpc("caller_role_kind");
  if (kind !== "staff") return null;
  return { supabase, user };
}

export async function GET() {
  const s = await session();
  if (!s) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { supabase } = s;
  const [roles, permissions, levels, counts, me, myPerms] = await Promise.all([
    supabase
      .from("kit_roles")
      .select("key, label, description, kind, is_system, rank, based_on")
      .order("rank", { ascending: false }),
    supabase
      .from("kit_permissions")
      .select(
        "key, module, label, description, category, sort, levels, partner_ok",
      )
      .order("category")
      .order("sort"),
    supabase
      .from("kit_role_permissions")
      .select("role_key, permission_key, level, customized"),
    // Only people managers see everyone's rows (RLS); others get their own.
    supabase.from("kit_user_roles").select("role_key"),
    supabase.rpc("caller_role"),
    supabase.rpc("my_permissions"),
  ]);
  const error =
    roles.error ?? permissions.error ?? levels.error ?? myPerms.error;
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  const userCounts: Record<string, number> = {};
  for (const r of counts.data ?? []) {
    userCounts[r.role_key] = (userCounts[r.role_key] ?? 0) + 1;
  }
  const mine = Object.fromEntries(
    (myPerms.data ?? []).map((p) => [p.key, p.level]),
  );
  return NextResponse.json({
    roles: roles.data,
    permissions: permissions.data,
    levels: levels.data,
    userCounts,
    me: {
      role: me.data,
      canManageRoles: mine["roles.manage"] === "all",
      canManagePeople: mine["admin.people"] === "all",
    },
  });
}

const keySchema = z
  .string()
  .regex(
    /^[a-z][a-z0-9_-]{1,39}$/,
    "Use 2–40 lowercase letters, digits, - or _",
  );

const bodySchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("save"),
    key: keySchema,
    label: z.string().trim().min(1).max(60),
    description: z.string().trim().max(500).nullish(),
    kind: z.enum(["staff", "partner"]).optional(),
    basedOn: keySchema.optional(),
  }),
  z.object({ action: z.literal("delete"), key: keySchema }),
  z.object({
    action: z.literal("set-permissions"),
    key: keySchema,
    levels: z.record(z.string().min(1), z.enum(["none", "own", "all"])),
  }),
  z.object({ action: z.literal("reset"), key: keySchema }),
]);

export async function POST(request: Request) {
  const s = await session();
  if (!s) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid input" },
      { status: 400 },
    );
  }
  const body = parsed.data;
  const { supabase } = s;
  let result: { error: { message: string; code?: string } | null };
  switch (body.action) {
    case "save":
      result = await supabase.rpc("kit_save_role", {
        _key: body.key,
        _label: body.label,
        _description: body.description ?? undefined,
        _kind: body.kind,
        _based_on: body.basedOn,
      });
      break;
    case "delete":
      result = await supabase.rpc("kit_delete_role", { _key: body.key });
      break;
    case "set-permissions":
      result = await supabase.rpc("kit_set_role_permissions", {
        _role: body.key,
        _levels: body.levels,
      });
      break;
    case "reset":
      result = await supabase.rpc("kit_reset_role_permissions", {
        _role: body.key,
      });
      break;
  }
  if (result.error) {
    const status = result.error.code === "42501" ? 403 : 400;
    return NextResponse.json({ error: result.error.message }, { status });
  }
  return NextResponse.json({ ok: true });
}
