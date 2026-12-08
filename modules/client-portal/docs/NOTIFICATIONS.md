# Notifications

The portal **produces** notifications; the `notifications` module
**delivers** them. The portal never sends email or push itself. See the
producer contract in the kit's `modules/notifications/README.md`.

## Categories

The portal registers these in its migrations
(`mod_notifications_register_category`):

| Key                                 | For                  | When                                                                           |
| ----------------------------------- | -------------------- | ------------------------------------------------------------------------------ |
| `client-portal.case.reply`          | client               | Staff publish a reply ("Visible to client", or an internal note made visible)  |
| `client-portal.case.status`         | client               | A ticket's client-facing status label changes (not when the client changed it) |
| `client-portal.case.client_comment` | staff (case owner)   | A client replies, in the portal or by email                                    |
| `client-portal.message.reply`       | client               | Staff reply in a conversation (internal notes excluded)                        |
| `client-portal.message.new`         | staff (assignee)     | A client writes in a conversation                                              |
| `client-portal.quote.sent`          | client               | Staff send a quote                                                             |
| `client-portal.quote.responded`     | staff (quote author) | The client accepts or declines                                                 |
| `client-portal.access.enabled`      | client               | Staff give an existing user portal access                                      |

New tickets also notify their owner, through the CRM's own
`crm.case.assigned`.

## What each notification carries

- `url`: the record in the portal (for clients) or in the CRM or Messages
  (for staff).
- `entity` (`case`, `thread`, `quote`), `actor`, and a `dedupe_key`.
- `payload.email`, rendered for the future email channel:
  - a subject like `[#00001042] Subject`, a text body, and a
    call to action (`action.url` is an app path the email channel resolves);
  - for client-facing replies, the **signed reply address**
    (`replyTo`) and threading headers (`messageId`, `inReplyTo`,
    `references`), so clients can answer by email.

## Delivered today vs. later

| Channel              | Today                                                                                                  | When the notifications module grows it                            |
| -------------------- | ------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------- |
| In-app feed and bell | ✓                                                                                                      | —                                                                 |
| Mobile push          | ✓ for TypeScript-emitted notifications (access); database-emitted ones once its delivery worker exists | ✓                                                                 |
| Email                | stored with its rendering, not sent                                                                    | sent with the portal's reply-to address. No portal change needed. |
| Web push             | stored                                                                                                 | sent                                                              |

Channels and preferences are managed by the notifications module. The
portal's `/admin` settings list its categories, read-only.
