# Reply by email

Clients can answer ticket and message emails directly. Their replies land
on the right ticket or conversation.

## How it works

1. **Outgoing.**
   - Notifications for client-facing replies carry a reply address:
     `<name>+<kind>.<id>.<signature>@<inbound domain>`.
   - `kind` is `c` for a ticket (case) or `t` for a conversation.
   - The signature is an HMAC with a key that only the database holds
     (`mod_client_portal_site_secrets`). Addresses can't be guessed or
     changed to point at another ticket.
   - The notifications module sends these emails once its email channel
     ships ([NOTIFICATIONS.md](NOTIFICATIONS.md)).
2. **Incoming.**
   - Your inbound email provider posts each email to
     `/api/mod/client-portal/email/inbound?provider=…`.
   - The route checks the webhook secret and turns the provider's payload
     into one shape (`src/email/inbound.ts`).
   - It strips quoted history and signatures (`src/email/parser.ts`). The
     parser is one-portal's, with the bugs in its `EMAIL_PARSER_BUGS.md`
     fixed, and outputs plain text only.
   - It then calls `mod_client_portal_apply_inbound_email`.
3. **The database decides:**
   - it skips duplicates (by Message-ID);
   - it verifies the reply address;
   - it requires the sender to be the ticket's contact;
   - it adds a published comment (and the CRM email record) or a message;
   - it moves a waiting or closed ticket back to work, per the settings.
   - With **New emails become cases** on, an email with no reply address
     from a known contact opens a new case (Email-to-Case).
   - Every email is logged in `mod_client_portal_inbound_emails`, with the
     reason when it was rejected.

## Setup

1. Pick an inbound domain, for example `reply.example.com`, and point its MX
   records at your provider.
2. Set `MOD_CLIENT_PORTAL_INBOUND_SECRET` (16+ characters) on the server.
3. Configure the provider's webhook. The route accepts the secret as the
   basic-auth password, a Bearer token, or an `x-client-portal-secret`
   header.

   | Provider                                               | Webhook URL                                                                             | Notes                                                    |
   | ------------------------------------------------------ | --------------------------------------------------------------------------------------- | -------------------------------------------------------- |
   | Postmark                                               | `https://anyuser:SECRET@your.app/api/mod/client-portal/email/inbound?provider=postmark` | Uses `StrippedTextReply` when present                    |
   | SendGrid Inbound Parse                                 | `…?provider=sendgrid`                                                                   | Multipart form; use basic auth in the URL                |
   | Mailgun routes                                         | `…?provider=mailgun`                                                                    | Uses `stripped-text`                                     |
   | Anything else (Cloudflare Email Workers, SES → Lambda) | `…?provider=generic`                                                                    | POST JSON `{ messageId, from, to, subject, text, html }` |

4. In `/admin` → Modules → Client portal → Messages & email:
   - turn on **Accept replies by email**;
   - set the address name (default `support`) and the inbound domain.

To add a provider, write a parser that returns `InboundEmail` and add it
to `INBOUND_PARSERS` in `src/email/inbound.ts`.
