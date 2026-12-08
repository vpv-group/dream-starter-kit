import { defineNotificationCategories } from "@acme/mod-notifications";

/**
 * The notification categories the portal emits (registered in its
 * migrations with mod_notifications_register_category). Delivery — in-app,
 * push, and email once the notifications module ships it — is the
 * notifications module's job; see docs/NOTIFICATIONS.md.
 */
export const CATEGORIES = defineNotificationCategories({
  caseReply: {
    key: "client-portal.case.reply",
    label: "Replies to your tickets",
    audience: "client",
    defaultChannels: ["in_app", "push", "email"],
    transactional: true,
  },
  caseStatus: {
    key: "client-portal.case.status",
    label: "Ticket status changes",
    audience: "client",
    defaultChannels: ["in_app", "push", "email"],
  },
  caseClientComment: {
    key: "client-portal.case.client_comment",
    label: "Client replies on cases",
    audience: "staff",
    defaultChannels: ["in_app", "push", "email"],
  },
  messageReply: {
    key: "client-portal.message.reply",
    label: "Replies to your messages",
    audience: "client",
    defaultChannels: ["in_app", "push", "email"],
    transactional: true,
  },
  messageNew: {
    key: "client-portal.message.new",
    label: "New client messages",
    audience: "staff",
    defaultChannels: ["in_app", "push", "email"],
  },
  quoteSent: {
    key: "client-portal.quote.sent",
    label: "Quotes for you",
    audience: "client",
    defaultChannels: ["in_app", "push", "email"],
    transactional: true,
  },
  quoteResponded: {
    key: "client-portal.quote.responded",
    label: "Quote responses",
    audience: "staff",
    defaultChannels: ["in_app", "push", "email"],
  },
  accessEnabled: {
    key: "client-portal.access.enabled",
    label: "Portal access",
    audience: "client",
    defaultChannels: ["in_app", "email"],
    transactional: true,
  },
});
