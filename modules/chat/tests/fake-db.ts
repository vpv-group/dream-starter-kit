/**
 * A small in-memory stand-in for the service-role Supabase client: just the
 * query-builder calls the channel code uses (insert/upsert/update/select/
 * delete with eq/is/gt/lt filters, order, limit, single/maybeSingle, rpc).
 * `mod_chat_claim_outbound` counts like the SQL function: one slot per call
 * while the (sender, day) row is under the limit.
 */
type Row = Record<string, unknown>;
type Filter = (r: Row) => boolean;

let seq = 0;

export function fakeDb() {
  const tables: Record<string, Row[]> = {};
  const rows = (t: string) => (tables[t] ??= []);

  function query(table: string) {
    let op: "select" | "insert" | "upsert" | "update" | "delete" = "select";
    let payload: Row | Row[] | null = null;
    let conflict: string[] = [];
    const filters: Filter[] = [];
    let limit = Infinity;
    let order: { col: string; asc: boolean } | null = null;
    let returning = false;
    let single: "single" | "maybe" | null = null;

    const run = (): { data: unknown; error: unknown } => {
      const all = rows(table);
      if (op === "insert" || op === "upsert") {
        const list: Row[] = Array.isArray(payload)
          ? payload
          : payload
            ? [payload]
            : [];
        const out: Row[] = [];
        for (const p of list) {
          const existing =
            op === "upsert"
              ? all.find((r) => conflict.every((c) => r[c] === p[c]))
              : undefined;
          if (existing) {
            Object.assign(existing, p);
            out.push(existing);
          } else {
            if (
              table === "mod_chat_processed_inbound" &&
              all.some((r) => r.message_handle === p.message_handle)
            ) {
              return { data: null, error: { message: "duplicate" } };
            }
            const row: Row = {
              id: `id-${++seq}`,
              created_at: new Date().toISOString(),
              used_at: null,
              user_id: null,
              opted_out: false,
              verified_at: null,
              ...p,
            };
            all.push(row);
            out.push(row);
          }
        }
        return finish(out);
      }
      let hit = all.filter((r) => filters.every((f) => f(r)));
      if (op === "update") {
        for (const r of hit) Object.assign(r, payload);
        return finish(hit);
      }
      if (op === "delete") {
        tables[table] = all.filter((r) => !hit.includes(r));
        return { data: null, error: null };
      }
      if (order) {
        const { col, asc } = order;
        hit = [...hit].sort((a, b) =>
          String(a[col]) < String(b[col]) === asc ? -1 : 1,
        );
      }
      return finish(hit.slice(0, limit));
    };

    const finish = (out: Row[]) => {
      if (op !== "select" && !returning) return { data: null, error: null };
      if (single === "single") {
        return out.length === 1
          ? { data: { ...out[0] }, error: null }
          : { data: null, error: { message: "not single" } };
      }
      if (single === "maybe")
        return { data: out[0] ? { ...out[0] } : null, error: null };
      return { data: out.map((r) => ({ ...r })), error: null };
    };

    const q = {
      select: () => {
        if (op !== "select") returning = true;
        return q;
      },
      insert: (p: Row | Row[]) => ((op = "insert"), (payload = p), q),
      upsert: (p: Row, o?: { onConflict?: string }) => (
        (op = "upsert"),
        (payload = p),
        (conflict = (o?.onConflict ?? "id").split(",")),
        q
      ),
      update: (p: Row) => ((op = "update"), (payload = p), q),
      delete: () => ((op = "delete"), q),
      eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), q),
      is: (c: string, v: unknown) => (
        filters.push((r) => (r[c] ?? null) === v),
        q
      ),
      gt: (c: string, v: string) => (filters.push((r) => String(r[c]) > v), q),
      gte: (c: string, v: string) => (
        filters.push((r) => String(r[c]) >= v),
        q
      ),
      lt: (c: string, v: string) => (filters.push((r) => String(r[c]) < v), q),
      order: (col: string, o?: { ascending?: boolean }) => (
        (order = { col, asc: o?.ascending !== false }),
        q
      ),
      limit: (n: number) => ((limit = n), q),
      single: () => ((single = "single"), q),
      maybeSingle: () => ((single = "maybe"), q),
      then: (
        resolve: (v: { data: unknown; error: unknown }) => unknown,
        reject?: (e: unknown) => unknown,
      ) => Promise.resolve().then(run).then(resolve, reject),
    };
    return q;
  }

  return {
    tables,
    rows,
    reset: () => {
      for (const k of Object.keys(tables)) delete tables[k];
    },
    client: {
      from: (t: string) => query(t),
      rpc: (name?: string, args?: Row) => {
        if (name !== "mod_chat_claim_outbound" || !args) {
          return Promise.resolve({ data: true, error: null });
        }
        const all = rows("mod_chat_outbound_counters");
        const row = all.find(
          (r) => r.sender === args._sender && r.day === args._day,
        );
        if (!row) {
          all.push({ sender: args._sender, day: args._day, count: 1 });
          return Promise.resolve({ data: true, error: null });
        }
        const fits = Number(row.count) < Number(args._limit);
        if (fits) row.count = Number(row.count) + 1;
        return Promise.resolve({ data: fits, error: null });
      },
    },
  };
}
