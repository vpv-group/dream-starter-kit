import "server-only";

import type Stripe from "stripe";

import type {
  BillingInvoice,
  BillingProvider,
  ProviderStatus,
} from "@acme/mod-billing/server";
import {
  BillingError,
  createAdminClient,
  findSubjectCustomer,
  findUserCustomer,
} from "@acme/mod-billing/server";

import {
  getPaymentsStripeOrNull,
  getStripeOrNull,
  stripeCredentials,
  stripeSettings,
} from "../stripe/client";
import { stripeDashboardUrl } from "../stripe/dashboard";
import { deleteCoupon, deletePlan, syncCoupon, syncPlan } from "./catalog";
import { resolveCustomer, resolveOrgCustomer } from "./customers";
import { legacyRoutes } from "./legacy";

/**
 * Stripe as billing's web payment provider — the `adapter` billing calls out
 * to (`getModAdapters("billing")`): hosted Checkout, the customer portal,
 * invoices, catalog sync, cleanup before account deletion, and the admin
 * status line.
 */

async function enabledStripe(): Promise<Stripe | null> {
  if (!(await stripeSettings()).enabled) return null;
  return await getPaymentsStripeOrNull();
}

export const adapter: BillingProvider = {
  id: "stripe",
  label: "Stripe",
  platforms: ["web"],

  async isConfigured() {
    if (!(await stripeSettings()).enabled) return false;
    const res = await stripeCredentials();
    return res.status === "ok" && res.credentials.ready;
  },

  /** Hosted Stripe Checkout for a plan (guest buyers welcome). */
  async createCheckout({ plan, user, orgId, origin }) {
    const stripe = await enabledStripe();
    if (!stripe) throw new BillingError(503, "Billing not configured");
    if (!plan.stripePriceId) {
      throw new BillingError(
        409,
        "This plan isn't available for purchase yet.",
      );
    }
    const settings = await stripeSettings();
    const isSubscription = plan.pricingType === "recurring";

    // Reuse the signed-in user's Stripe customer (validated + healed if the
    // saved id is stale); guests pass no customer so Checkout collects the
    // email and the webhook creates the account from it.
    // A workspace buys on the workspace's customer (billing checked the buyer
    // is one of its owners/admins).
    const customerId =
      orgId && user
        ? await resolveOrgCustomer(stripe, orgId, user)
        : await resolveCustomer(stripe, user);

    // An intro offer is auto-applied via its duration:once coupon. Otherwise
    // allow promotion codes when enabled (Stripe forbids combining the two).
    const introCoupon = isSubscription ? plan.stripeIntroCouponId : null;
    const metadata: Record<string, string> = {
      plan_id: String(plan.id),
      ...(user ? { supabase_user_id: user.id } : {}),
      ...(orgId ? { org_id: orgId } : {}),
    };

    const params: Stripe.Checkout.SessionCreateParams = {
      mode: isSubscription ? "subscription" : "payment",
      line_items: [{ price: plan.stripePriceId, quantity: 1 }],
      metadata,
      success_url: `${origin}/checkout/return?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/pricing`,
      billing_address_collection: settings.requireBillingAddress
        ? "required"
        : "auto",
      ...(settings.phoneNumberCollection
        ? { phone_number_collection: { enabled: true } }
        : {}),
      ...(settings.automaticTax ? { automatic_tax: { enabled: true } } : {}),
      ...(customerId ? { customer: customerId } : {}),
      ...(customerId && settings.automaticTax
        ? { customer_update: { address: "auto", name: "auto" } }
        : {}),
      ...(user ? { client_reference_id: user.id } : {}),
      ...(introCoupon
        ? { discounts: [{ coupon: introCoupon }] }
        : settings.allowPromotionCodes
          ? { allow_promotion_codes: true }
          : {}),
    };

    if (isSubscription) {
      params.subscription_data = {
        metadata,
        ...(plan.trialDays ? { trial_period_days: plan.trialDays } : {}),
      };
    } else {
      // One-time (lifetime): ensure a Customer exists so the webhook can link it.
      params.payment_intent_data = { metadata };
      if (!customerId) params.customer_creation = "always";
    }

    const session = await stripe.checkout.sessions.create(params);
    if (!session.url) throw new BillingError(502, "Stripe returned no URL");
    return { url: session.url };
  },

  /** The Stripe customer portal (change plan, cancel, payment method). */
  async createPortalSession({ subject, origin }) {
    const customerId = await findSubjectCustomer(
      createAdminClient(),
      subject,
      "stripe",
    );
    if (!customerId) return null;
    const stripe = await getStripeOrNull();
    if (!stripe) throw new BillingError(503, "Billing not configured");
    const session = await stripe.billingPortal.sessions.create({
      customer: customerId,
      return_url: `${origin}/a`,
    });
    return { url: session.url };
  },

  async listInvoices({ subject }): Promise<BillingInvoice[]> {
    const customerId = await findSubjectCustomer(
      createAdminClient(),
      subject,
      "stripe",
    );
    if (!customerId) return [];
    const stripe = await getStripeOrNull();
    if (!stripe) return [];
    const list = await stripe.invoices.list({
      customer: customerId,
      limit: 24,
    });
    return list.data.map((inv) => ({
      id: inv.id,
      provider: "stripe",
      number: inv.number,
      amountPaid: inv.amount_paid,
      currency: inv.currency,
      status: inv.status,
      created: inv.created,
      hostedInvoiceUrl: inv.hosted_invoice_url ?? null,
      invoicePdf: inv.invoice_pdf ?? null,
    }));
  },

  /** For the staff support view: the customer + its Stripe dashboard page. */
  async customerLink({ subject }) {
    const customerId = await findSubjectCustomer(
      createAdminClient(),
      subject,
      "stripe",
    );
    if (!customerId) return null;
    const creds = await stripeCredentials();
    return {
      customerId,
      dashboardUrl: stripeDashboardUrl(
        creds.status === "ok" ? creds.credentials : null,
        `customers/${customerId}`,
      ),
    };
  },

  syncPlan,
  syncCoupon,
  deletePlan,
  deleteCoupon,

  /** Cancel what the user still pays for (account deletion). */
  async onAccountDelete({ userId }) {
    const customerId = await findUserCustomer(
      createAdminClient(),
      userId,
      "stripe",
    );
    if (!customerId) return;
    const stripe = await getStripeOrNull();
    if (!stripe) return;
    // Auto-paginate: a customer can have more subscriptions than one page.
    const live: string[] = [];
    for await (const sub of stripe.subscriptions.list({
      customer: customerId,
      status: "all",
      limit: 100,
    })) {
      if (sub.status !== "canceled") live.push(sub.id);
    }
    await Promise.all(live.map((id) => stripe.subscriptions.cancel(id)));
  },

  async beginAccountDelete({ userId }) {
    const customerId = await findUserCustomer(
      createAdminClient(),
      userId,
      "stripe",
    );
    if (!customerId) return null;
    const stripe = await getStripeOrNull();
    if (!stripe) return null;
    const live: string[] = [];
    // Those this call set to end with the period (rollback restores them).
    const scheduled: string[] = [];
    for await (const sub of stripe.subscriptions.list({
      customer: customerId,
      status: "all",
      limit: 100,
    })) {
      if (sub.status === "canceled") continue;
      live.push(sub.id);
      if (sub.cancel_at_period_end) continue;
      try {
        await stripe.subscriptions.update(sub.id, {
          cancel_at_period_end: true,
        });
        scheduled.push(sub.id);
      } catch (err) {
        // e.g. an incomplete subscription: `commit` still cancels it.
        console.warn("[stripe] could not schedule a cancellation", err);
      }
    }
    if (live.length === 0) return null;
    return {
      commit: async () => {
        await Promise.all(live.map((id) => stripe.subscriptions.cancel(id)));
      },
      rollback: async () => {
        await Promise.all(
          scheduled.map((id) =>
            stripe.subscriptions.update(id, { cancel_at_period_end: false }),
          ),
        );
      },
    };
  },

  async status(): Promise<ProviderStatus> {
    const settings = await stripeSettings();
    const creds = await stripeCredentials();
    if (creds.status !== "ok") {
      return {
        configured: false,
        summary: "Not connected",
        detail: creds.message,
      };
    }
    const c = creds.credentials;
    const mode = c.livemode === null ? "" : c.livemode ? " (live)" : " (test)";
    return {
      configured: settings.enabled,
      summary: settings.enabled
        ? c.source === "env"
          ? `Own API keys${mode}`
          : `Connected via Meet Dream${mode}`
        : "Switched off",
      detail: c.accountName ?? c.accountId,
    };
  },

  legacyRoutes,
};
