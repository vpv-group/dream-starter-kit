import { NextResponse } from "next/server";

import { requireAdmin } from "~/lib/mod/admin-ops";
import { createAdminClient } from "~/lib/supabase/admin";
import { modInstalled } from "~/mod/registry.data.generated";

/**
 * Rows in each table a module owns (manifest `database.tables`), for the
 * Uninstall confirmation on its page (PLAN §11.18). Admins only; counts
 * only, never rows. A table that can't be counted reports `null`.
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const gate = await requireAdmin();
  if (!gate.ok) return gate.res;

  const slug = new URL(request.url).searchParams.get("slug") ?? "";
  const mod = modInstalled.find((m) => m.slug === slug);
  if (!mod) {
    return NextResponse.json({ error: "Unknown module." }, { status: 404 });
  }

  // Table names come from the generated registry, never from the request.
  // The typed client only knows today's tables, so this one call is untyped.
  const admin = createAdminClient() as unknown as {
    from: (table: string) => {
      select: (
        columns: string,
        opts: { count: "exact"; head: true },
      ) => PromiseLike<{ count: number | null; error: unknown }>;
    };
  };
  const tables = await Promise.all(
    (mod.tables ?? []).map(async (table) => {
      const { count, error } = await admin
        .from(table)
        .select("*", { count: "exact", head: true });
      return { table, rows: error ? null : (count ?? 0) };
    }),
  );
  return NextResponse.json({ slug, tables });
}
