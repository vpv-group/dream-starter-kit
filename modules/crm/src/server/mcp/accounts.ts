/**
 * One call for "everything about this account" (mod_crm_account_overview).
 * Also the tool a future Partner would use for the accounts they're given,
 * so nothing here assumes the caller is staff.
 */
import { z } from "zod";

import { toolError } from "@acme/mod-kit/mcp";

import type { CrmObjectKey } from "../../registry";
import type { CrmCtx, Row } from "./shared";
import { domainOf } from "./records";
import {
  callerDb,
  crmTool,
  must,
  mustMaybe,
  refOf,
  scopeOf,
  shapeRecord,
} from "./shared";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Each row of a list as a result: id, object, title, url, then its fields. */
function linkAll(
  ctx: CrmCtx,
  object: CrmObjectKey,
  items: unknown,
): Record<string, unknown>[] {
  if (!Array.isArray(items)) return [];
  return (items as Row[]).map((r) => shapeRecord(ctx, object, r));
}

/** An account id from an id, a name or a website domain. */
async function resolveAccount(ctx: CrmCtx, ref: string): Promise<string> {
  const want = ref.trim();
  if (UUID.test(want)) return want;
  const hits = await must(
    ctx,
    callerDb(ctx).rpc("mod_crm_search", {
      _scope: scopeOf(ctx),
      _q: domainOf(want) ?? want,
      _limit: 10,
    }),
    "look up the account",
  );
  const accounts = hits.filter((h) => h.object === "account");
  if (accounts.length === 0)
    toolError(
      `No account matches "${want}".`,
      "Try part of the name, the website domain, or crm_search across all objects.",
    );
  const lower = want.toLowerCase();
  const exact = accounts.filter((a) => a.title.toLowerCase() === lower);
  const only =
    exact.length === 1
      ? exact[0]
      : accounts.length === 1
        ? accounts[0]
        : undefined;
  if (only) return only.id;
  return toolError(
    `More than one account matches "${want}".`,
    `Call again with one of these ids: ${accounts
      .map((a) => `${a.id} (${a.title}${a.subtitle ? ` · ${a.subtitle}` : ""})`)
      .join("; ")}.`,
  );
}

const getAccount = crmTool({
  name: "crm_get_account",
  title: "Everything about an account",
  description:
    "One account with what surrounds it: its fields, parent and child " +
    "accounts, contacts, open and recently closed opportunities with totals, " +
    "open cases, open tasks, the latest notes and activity, billing and " +
    "sign-up status, and links other modules add (e.g. portal access). " +
    "`account` is an id, a name or a website domain; when several accounts " +
    "match you get their ids to choose from. Amounts are in the CRM currency.",
  readOnly: true,
  idempotent: true,
  access: { object: "account", action: "read", account_scoped: true },
  inputSchema: {
    account: z
      .string()
      .min(2)
      .max(255)
      .describe("Account id, name or website domain."),
  },
  run: async (args, ctx) => {
    const id = await resolveAccount(ctx, args.account);
    if (ctx.grant.kind === "partner" && !ctx.grant.accountIds.includes(id))
      toolError("That account isn't one of yours.");
    const data = (await mustMaybe(
      ctx,
      callerDb(ctx).rpc("mod_crm_account_overview", { _account: id }),
      "read the account",
    )) as Record<string, unknown> | null;
    if (!data)
      toolError(
        `No account ${id} that you can see.`,
        "It may be in the Recycle Bin or private to its owner; find accounts with crm_search.",
      );
    const account = data.account as Row;
    const opportunities = (data.opportunities ?? {}) as Record<string, unknown>;
    const contacts = (data.contacts ?? {}) as Record<string, unknown>;
    const cases = (data.cases ?? {}) as Record<string, unknown>;
    const tasks = (data.tasks ?? {}) as Record<string, unknown>;
    const links = Array.isArray(data.links)
      ? (
          data.links as {
            module: string;
            label: string;
            href_template: string;
          }[]
        )
          .map((l) => {
            const href = l.href_template
              .replaceAll("{id}", encodeURIComponent(id))
              .replaceAll("{object}", "account");
            return /^\/[^/\\]/.test(href)
              ? {
                  module: l.module,
                  label: l.label,
                  url: `${ctx.origin.replace(/\/$/, "")}${href}`,
                }
              : null;
          })
          .filter(Boolean)
      : [];
    const parent = data.parent as Row | null;
    return {
      ...refOf(ctx, "account", account),
      account,
      parent: parent ? refOf(ctx, "account", parent) : null,
      children: linkAll(ctx, "account", data.children),
      contacts: {
        total: contacts.total ?? 0,
        items: linkAll(ctx, "contact", contacts.items),
      },
      opportunities: {
        totals: opportunities.totals ?? null,
        open: linkAll(ctx, "opportunity", opportunities.open),
        recent_closed: linkAll(ctx, "opportunity", opportunities.recent_closed),
      },
      cases: {
        open_total: cases.open_total ?? 0,
        open: linkAll(ctx, "case", cases.open),
      },
      tasks: {
        open_total: tasks.open_total ?? 0,
        open: linkAll(ctx, "task", tasks.open),
      },
      notes: linkAll(ctx, "note", data.notes),
      activity: data.activity ?? [],
      billing: data.billing ?? null,
      signup: data.signup ?? null,
      links,
    };
  },
});

export const accountTools = [getAccount];
