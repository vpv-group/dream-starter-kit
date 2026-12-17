/**
 * Provided grants: a no-charge plan (provider "manual") that another party
 * provides, such as a partner app that includes this site's plan in its own.
 * Billing doesn't know who provides it: whoever writes the grant (staff, or
 * a module through `grantPlan()`) gives it a note that starts
 * `Provided by <name>: `, and billing reads the name back from the note. So
 * billing never imports the module that writes it.
 *
 * Pure and dependency-free: the /billing page (client) and the staff grants
 * list (server) both use it.
 */

/** The note prefix every provided grant starts with. */
export const PROVIDED_BY_PREFIX = "Provided by ";

/** The longest provider name kept; longer names are cut to this length. */
export const PROVIDED_BY_MAX_LENGTH = 80;

/**
 * The provider's name from a grant's note: the text between
 * `Provided by ` and the first `: `. Null when the note doesn't follow the
 * convention or the name is empty. Leading whitespace in the note and around
 * the name is ignored; names longer than {@link PROVIDED_BY_MAX_LENGTH} are
 * cut.
 */
export function parseProvidedBy(
  note: string | null | undefined,
): string | null {
  if (!note) return null;
  const text = note.trimStart();
  if (!text.startsWith(PROVIDED_BY_PREFIX)) return null;
  const rest = text.slice(PROVIDED_BY_PREFIX.length);
  const end = rest.indexOf(": ");
  if (end < 0) return null;
  const name = rest.slice(0, end).trim();
  if (!name) return null;
  return name.length > PROVIDED_BY_MAX_LENGTH
    ? name.slice(0, PROVIDED_BY_MAX_LENGTH).trimEnd()
    : name;
}

/** The provider of a ledger row: only staff grants (provider "manual"). */
export function grantProvidedBy(row: {
  provider: string | null;
  note: string | null;
}): string | null {
  return row.provider === "manual" ? parseProvidedBy(row.note) : null;
}

/** "Pro: included with your Acme plan" (the /billing plan title). */
export function providedPlanTitle(
  planName: string | null | undefined,
  providedBy: string,
): string {
  const plan = planName?.trim() ? planName.trim() : "Your plan";
  return `${plan}: included with your ${providedBy} plan`;
}

/** An active row of the entitlements view, as far as /billing needs it. */
export interface BillingRowKind {
  provider: string | null;
  store: string | null;
}

/**
 * The plan the account pays for, if any: the first active row that came from
 * a payment provider (not a no-charge grant). An account can hold a provided
 * grant and a paid plan at once, and either can sort first.
 */
export function paidPlanRow<T extends BillingRowKind>(
  rows: readonly T[] | null | undefined,
): T | null {
  return (
    rows?.find((r) => r.provider !== "manual" && r.store !== "promotional") ??
    null
  );
}

/**
 * What /billing shows besides the plan title, for an account whose first
 * row may be a provided grant:
 *
 * - `manage` (the provider's portal: change or cancel): whenever the account
 *   pays for a plan, whichever row is shown first.
 * - `invoices` (the Invoices card): always, except for an account that only
 *   holds a provided grant and has no past payments.
 */
export function billingSections(input: {
  /** The account's active rows, the shown one first. */
  rows: readonly BillingRowKind[] | null | undefined;
  /** Who provides the first row, when it is a provided grant. */
  providedBy: string | null;
  /** Past invoices found for the account (0 while loading). */
  invoiceCount: number;
}): { manage: boolean; invoices: boolean } {
  const paid = paidPlanRow(input.rows) !== null;
  return {
    manage: paid,
    invoices: !input.providedBy || paid || input.invoiceCount > 0,
  };
}
