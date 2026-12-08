# Client portal: wireframes

Conventions: box-drawing characters, at most 80 columns, one block per page,
and one per breakpoint only where the layout changes. Label every control
with its visible text. The current widget has no sizes and takes one cell
(about 20 columns by 6 lines here); the planned kit 2.13 widgets are drawn
at their sizes.

Every page renders inside the app shell (sidebar, header). Client pages
are wrapped in `PortalShell` (`src/web/components/shell.tsx`), which picks
what to show:

| Who                                 | Shows                                          |
| ----------------------------------- | ---------------------------------------------- |
| Staff, All workspaces               | the page's `staff` variant                     |
| Staff, one workspace picked         | the client page, read-only, under a banner     |
| Staff previewing a closed workspace | "This workspace's members can't open the …"    |
| A signed-in user who isn't a client | "You don't have access to the client portal …" |
| A client                            | the client page                                |

Staff tools under `/a/portal/…` use `StaffShell` instead (tabs, staff only).

## Access states (any client page)

```
┌──────────────────────────────────────────────────────────┐
│                         [lock]                           │
│      You don't have access to the client portal yet      │
│   Ask your contact at the company to invite you. If you  │
│   were just invited, sign out and back in.               │
└──────────────────────────────────────────────────────────┘
```

Staff client view banner (one workspace picked), above the client page:

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ [eye] You're seeing what clients at Acme Ltd see                             │
│ Read-only, with no internal notes or draft quotes. Pick All workspaces in    │
│ the sidebar to reply, add notes and edit quotes.                             │
└──────────────────────────────────────────────────────────────────────────────┘
```

## `/a/portal`: Overview (client)

`PortalHome` (`src/web/views/home.tsx`). Counts are the RPC's totals. Tiles hide when Messages or Quotes are off. The Projects card is
the `client-portal.overview-projects` slot (renders nothing without
Projects).

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ Welcome back, Dana                                          [ + New ticket ] │
│ Support for Acme Ltd — you see your whole team's tickets.                    │
├──────────────────────────────────────────────────────────────────────────────┤
│ ┌───────────────┐ ┌────────────────┐ ┌────────────────┐ ┌──────────────────┐ │
│ │ Open tickets  │ │ Waiting on you │ │ Unread messages│ │ Quotes to review │ │
│ │ 4             │ │ 1              │ │ 2              │ │ 1                │ │
│ │ Being worked  │ │ We need your   │ │ From our team  │ │ Awaiting your    │ │
│ │ on            │ │ reply          │ │                │ │ decision         │ │
│ └───────────────┘ └────────────────┘ └────────────────┘ └──────────────────┘ │
│ ┌──────────────────────────────────────────────────────────────────────────┐ │
│ │ (Projects slot: open tasks in the client's workspace)                    │ │
│ └──────────────────────────────────────────────────────────────────────────┘ │
│ ┌────────────────────────────────────────────────┐ ┌───────────────────────┐ │
│ │ Recent tickets                       View all  │ │ Quick actions         │ │
│ │ #1042 Login fails on Safari       [In progress]│ │ [Open a ticket     →] │ │
│ │       Updated 2h ago · Sam Lee                 │ │ [Message our team  →] │ │
│ │ #1039 Invoice address wrong    [Waiting on you]│ │ [Make a request    →] │ │
│ │       Updated 1d ago                           │ │ [Review quotes     →] │ │
│ └────────────────────────────────────────────────┘ └───────────────────────┘ │
└──────────────────────────────────────────────────────────────────────────────┘
```

Empty: "No open tickets" with [ + New ticket ]. "New ticket" opens the
new-ticket sheet (below).

## `/a/portal`: Overview (staff, All workspaces)

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ Client portal                                       [ ⚙ Portal settings ]    │
│ Every client's tickets, messages and quotes, across all workspaces.          │
├──────────────────────────────────────────────────────────────────────────────┤
│ The portal needs the company CRM. Open the CRM once to create it; …          │
│   (only when there is no company CRM)                                        │
│ [Open tickets] [Waiting on clients] [Unread messages] [Quotes out]           │
│ ┌────────────────────────────────────────────────┐ ┌───────────────────────┐ │
│ │ Recent tickets                       View all  │ │ Quick actions         │ │
│ │ #1042 Login fails on Safari       [In progress]│ │ [Portal access     →] │ │
│ │       Updated 2h ago · Acme Ltd                │ │ [New quote         →] │ │
│ │                                                │ │ [Client messages   →] │ │
│ │                                                │ │ [Request forms     →] │ │
│ └────────────────────────────────────────────────┘ └───────────────────────┘ │
└──────────────────────────────────────────────────────────────────────────────┘
```

"Portal settings" links to `/admin/module-settings/client-portal`.

## `/a/tickets`: Tickets (list layout)

`PortalTickets`. Query string: `filter` (open, waiting, closed, all),
`layout=board`, `create=true` (opens the sheet). Client column "Requested
by" shows with account visibility; staff get a "Client" column and no "New
ticket" button, and the filter reads "Waiting on client".

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ Tickets                                                     [ + New ticket ] │
│ Everything you've asked us for, and where it stands.                         │
├──────────────────────────────────────────────────────────────────────────────┤
│ [Open][Waiting on you][Closed][All]  [ Search tickets…       ]  [List][Board]│
│ ┌──────────────────────────────────────────────────────────────────────────┐ │
│ │ Ticket  Subject                 Status         Priority Requested Updated│ │
│ │ #1042   Login fails on Safari   [In progress]  [High]   You       2h ago │ │
│ │         [bug]                                                            │ │
│ │ #1039   Invoice address wrong   [Waiting on…]  [Low]    Sam Lee   1d ago │ │
│ └──────────────────────────────────────────────────────────────────────────┘ │
└──────────────────────────────────────────────────────────────────────────────┘
```

Empty: "No tickets here" / "No tickets match" ("Try another search, or look
in All."). Error: "We couldn't load your tickets."

### Board layout

One column per client-facing status label.

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ ┌──────────────────┐ ┌──────────────────┐ ┌──────────────────┐               │
│ │ Open          2  │ │ In progress   1  │ │ Waiting on you 1 │               │
│ │ ┌──────────────┐ │ │ ┌──────────────┐ │ │ ┌──────────────┐ │               │
│ │ │ #1045 Export │ │ │ │ #1042 Login  │ │ │ │ #1039 Invoice│ │               │
│ │ │ [Medium] 1h  │ │ │ │ [High]   2h  │ │ │ │ [Low]    1d  │ │               │
│ │ └──────────────┘ │ │ └──────────────┘ │ │ └──────────────┘ │               │
│ └──────────────────┘ └──────────────────┘ └──────────────────┘               │
└──────────────────────────────────────────────────────────────────────────────┘
```

### New ticket sheet (clients)

`NewTicketSheet`, a side sheet. Type and Priority list the site's
`client_types` / `client_priorities`; Labels the CRM's active case labels.
Files upload after the case is created (owner `case`).

```
┌──────────────────────────────────────┐
│ New ticket                       [×] │
├──────────────────────────────────────┤
│ Subject                              │
│ [ A short summary                  ] │
│ Type              Priority           │
│ [ Choose… ▾ ]     [ Choose… ▾ ]      │
│   (Not sure)        (Normal)         │
│ Labels                               │
│ [bug] [billing] [access]  (toggles)  │
│ Description                          │
│ [ What happened, what you expected,  │
│   steps to reproduce…              ] │
│ Attachments                          │
│ [ Choose files ]                     │
├──────────────────────────────────────┤
│                     [ Create ticket ]│
└──────────────────────────────────────┘
```

## `/a/tickets/[id]`: a ticket

`PortalTicket`. Polls every 15 s. Clients see published replies and
non-internal files; staff (All workspaces) also see internal notes (badge
"Internal"), get "Open in CRM", "Client" in Details, and an "Internal note"
switch in the composer. The "Reply by email" card shows for clients when
reply by email is on.

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ [← Tickets]                                                                  │
│ Login fails on Safari                                                        │
│ [In progress] [Problem] [bug] Opened 2d ago  #1042   [Open in CRM] (staff)   │
│ We're waiting on your reply.        (when the status is a waiting one)       │
├────────────────────────────────────────────────┬─────────────────────────────┤
│ ┌────────────────────────────────────────────┐ │ ┌─────────────────────────┐ │
│ │ Description                                │ │ │ Actions                 │ │
│ │ Safari 18 shows a blank page after login.  │ │ │ [ ✓ Close ticket      ] │ │
│ └────────────────────────────────────────────┘ │ └─────────────────────────┘ │
│ ┌────────────────────────────────────────────┐ │ ┌─────────────────────────┐ │
│ │ Conversation                               │ │ │ Details                 │ │
│ │ Sam Lee [Support]                   1d ago │ │ │ Created  Dec 1, 09:12   │ │
│ │   Can you send a screenshot?               │ │ │ Last updated  2h ago    │ │
│ │ Dana Ruiz [Email]                   2h ago │ │ │ Requested by  You       │ │
│ │   Attached.                                │ │ │ Handled by  Sam Lee     │ │
│ │ ┌────────────────────────────────────────┐ │ │ │ Priority  [High]        │ │
│ │ │ Write a reply…                         │ │ │ └─────────────────────────┘ │
│ │ │                                        │ │ │ ┌─────────────────────────┐ │
│ │ │ [📎] (Internal note ○)  ⌘↵ [Send reply]│ │ │ │ Attachments (1)   [Add] │ │
│ │ └────────────────────────────────────────┘ │ │ │ screenshot.png  120 KB  │ │
│ └────────────────────────────────────────────┘ │ └─────────────────────────┘ │
│                                                │ ┌─────────────────────────┐ │
│                                                │ │ Reply by email          │ │
│                                                │ │ [support+c.…@reply…][⧉] │ │
│                                                │ └─────────────────────────┘ │
└────────────────────────────────────────────────┴─────────────────────────────┘
```

- Closed ticket: the composer reads "Reply to reopen this ticket…" and
  "Reply and reopen"; with reopen on reply off: "This ticket is closed.
  Open a new ticket if you need more help." Actions shows "Reopen ticket".
- Below `lg` the right column stacks under the conversation.

## `/a/messages` and `/a/messages/[id]`: Messages (client)

`PortalMessages` with `ConversationsLayout`. Below `md` the list and the
pane are separate screens (a back arrow on the pane). Polls threads every
30 s and messages every 10 s; opening a thread marks it read.

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ Messages                                                   [ + New message ] │
│ Questions and conversations with our team.                                   │
├───────────────────────────┬──────────────────────────────────────────────────┤
│ Conversations             │ Renewal questions                                │
│ [ Search conversations… ] │ Closed — a new message reopens it.               │
│ ● Renewal questions   2h  │──────────────────────────────────────────────────│
│   Support: Sure, we can… │ Dana Ruiz                               1d ago   │
│   Onboarding call     3d  │   When does our plan renew?                      │
│   You: Thanks!            │ Support                                 2h ago   │
│                           │   Sure, we can move it to March.                 │
│                           │──────────────────────────────────────────────────│
│                           │ [ Write a message…                            ]  │
│                           │                               ⌘↵ [ Send ]        │
└───────────────────────────┴──────────────────────────────────────────────────┘
```

No thread selected: "Pick a conversation" / "Start a conversation with our
team, or open one on the left." Staff replies show as "Support" (clients can't read staff profiles).

### New message dialog (`?new=1`)

```
┌──────────────────────────────────────────────────┐
│ New message                                      │
│ Our team replies here and by email. For a        │
│ problem to fix, a ticket is better.              │
│ Subject                                          │
│ [                                              ] │
│ On behalf of          (only with 2+ accounts)    │
│ [ Acme Ltd ▾                                   ] │
│ Message                                          │
│ [                                              ] │
│                             [ Cancel ] [ + Send ]│
└──────────────────────────────────────────────────┘
```

## `/a/messages` (staff, All workspaces): the inbox

`PortalInbox` (`src/web/staff/inbox.tsx`). Old `/a/client-portal/staff/…`
links land here.

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ Messages                                                                     │
│ Conversations clients start in the portal or by email. Tickets are CRM cases.│
├───────────────────────────┬──────────────────────────────────────────────────┤
│ Conversations [Open][Clos…│ Renewal questions  [Contact][Make a case][Close] │
│ [ Search conversations… ] │──────────────────────────────────────────────────│
│ ● Renewal questions   2h  │ Dana Ruiz                               1d ago   │
│   Acme Ltd · Dana Ruiz    │   When does our plan renew?                      │
│                           │ Support [Internal]                      1h ago   │
│                           │   Check the contract first.                      │
│                           │──────────────────────────────────────────────────│
│                           │ [ Reply to the client…                        ]  │
│                           │ (Internal note ○)             ⌘↵ [ Send ]        │
└───────────────────────────┴──────────────────────────────────────────────────┘
```

"Make a case" becomes "Case" (link to `/a/crm/cases/<id>`) once linked;
"Close" toggles to "Reopen".

## `/a/forms`: Requests

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ Requests                                                                     │
│ Ask for something specific: access, a quote, a change.                       │
├──────────────────────────────────────────────────────────────────────────────┤
│ ┌────────────────────────┐ ┌────────────────────────┐ ┌────────────────────┐ │
│ │ Access request         │ │ Change request         │ │ Feedback           │ │
│ │ New logins for your    │ │                        │ │                    │ │
│ │ team                   │ │                        │ │                    │ │
│ │ Opens a ticket         │ │ Sends a request to our │ │ Sends us your      │ │
│ │                        │ │ team                   │ │ answers            │ │
│ └────────────────────────┘ └────────────────────────┘ └────────────────────┘ │
└──────────────────────────────────────────────────────────────────────────────┘
```

Staff see "The request forms clients fill in. Each submission becomes a CRM
case or a message." (the code makes a case, an opportunity, or stores it).
Empty: "No request forms yet".

## `/a/forms/[id]`: one form

Fields come from the Payload form (text, textarea, email, select,
checkbox, number…). Staff see a note and "Edit form" (to
`/admin/collections/forms/<id>`), with the fields disabled.

```
┌──────────────────────────────────────────────────────────────┐
│ [← Requests]                                                 │
│ ┌──────────────────────────────────────────────────────────┐ │
│ │ Access request                                           │ │
│ │ New logins for your team                                 │ │
│ │ Name *            [                                    ] │ │
│ │ Email *           [                                    ] │ │
│ │ Role              [ Choose… ▾                          ] │ │
│ │                                          [ Submit ]      │ │
│ └──────────────────────────────────────────────────────────┘ │
└──────────────────────────────────────────────────────────────┘
```

Done: "Thanks — we've got it", "We opened ticket #1050 for you." (case) or
"Our team will be in touch.", and "Back to overview".

## `/a/quotes`: Quotes (client)

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ Quotes                                                  [ + Request a quote ]│
│ Proposals from our team, ready for your decision.                            │
├──────────────────────────────────────────────────────────────────────────────┤
│ Quote                         Status                   Valid until     Total │
│ Q-01004 Website redesign      [Awaiting your decision] Jan 2, 2027 $12,400.00│
│ Q-01001 Support retainer      [Accepted]               Nov 1, 2026  $1,800.00│
└──────────────────────────────────────────────────────────────────────────────┘
```

Empty: "No quotes yet" / "When we send you a quote, it appears here."

## `/a/quotes/[id]`: a quote (client)

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ [← Quotes]                                                                   │
│ Q-01004 Website redesign  [Awaiting your decision]  [✕ Decline][✓ Accept quo…│
│ ┌──────────────────────────────────────────────────────────────────────────┐ │
│ │ Description                         Qty        Price           Amount    │ │
│ │ Design system                       1      $4,000.00        $4,000.00    │ │
│ │ Pages                               8      $1,050.00        $8,400.00    │ │
│ │                                      Subtotal           $12,400.00       │ │
│ │                                      Discount               −$0.00       │ │
│ │                                      Total              $12,400.00       │ │
│ │ Notes  …                                                                 │ │
│ │ Terms  …                                                                 │ │
│ │ Sent Dec 3, 2026 · Valid until Jan 2, 2027                               │ │
│ └──────────────────────────────────────────────────────────────────────────┘ │
└──────────────────────────────────────────────────────────────────────────────┘
```

Accept dialog: "Accept this quote", "Type your full name to accept. This
records your acceptance with the date and time.", Full name, [Cancel]
[Accept]. Decline dialog: "Decline this quote", Reason (optional),
[Cancel] [Decline]. The footer then reads "Accepted by … on …" or
"Declined … — reason".

## `/a/quotes/request`: Request a quote

When a portal form with action "Create an opportunity" is shown, that form
renders here instead (back link "Quotes"). With quotes off: "Quotes are
turned off". Staff see the form disabled with "Clients send this; each
request opens an opportunity in the CRM." and [Opportunities].

```
┌──────────────────────────────────────────────────────────────┐
│ [← Quotes]                                                   │
│ ┌──────────────────────────────────────────────────────────┐ │
│ │ Request a quote                                          │ │
│ │ Tell us what you need. We'll send a quote here for you   │ │
│ │ to accept or decline.                                    │ │
│ │ What do you need a quote for?                            │ │
│ │ [ e.g. A new marketing site                            ] │ │
│ │ Details                                                  │ │
│ │ [ Scope, quantities, anything we should know           ] │ │
│ │ Budget (optional)          Needed by (optional)          │ │
│ │ [                    ]     [                    ]        │ │
│ │                                     [ Request quote ]    │ │
│ └──────────────────────────────────────────────────────────┘ │
└──────────────────────────────────────────────────────────────┘
```

Done: "Thanks — we've got your request" with [View all quotes].

## Staff tools (`StaffShell`)

Every `/a/portal/<tool>` page shares this frame; non-staff get "Staff only"
with [Go to the portal].

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ Messages   Cases (CRM)   Quotes   Access                               [⚙]  │
│ ───────────────────────  ══════                                              │
│ (tool page)                                                                  │
└──────────────────────────────────────────────────────────────────────────────┘
```

### `/a/portal/quotes` (and `/a/quotes` for staff)

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ Quotes                                                        [ + New quote ]│
│ Draft a quote from an opportunity, send it, and the client accepts or        │
│ declines in the portal.                                                      │
├──────────────────────────────────────────────────────────────────────────────┤
│ Quote                      Client          Status     Updated         Total  │
│ Q-01005 Hosting            Dana Ruiz       [Draft]    5m ago      $2,000.00  │
│ Q-01004 Website redesign   Dana Ruiz       [Sent]     1d ago     $12,400.00  │
└──────────────────────────────────────────────────────────────────────────────┘
```

### `/a/portal/quotes/[id]` (and `/a/quotes/[id]` for staff): editor

`id = new` creates one; `?opportunity=<id>` (CRM → More → Create quote)
prefills it. Sent quotes are read-only.

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ New quote                              [ Save draft ] [ ➤ Send to client ]   │
│ Drafts are visible to staff only. Sending notifies the client.               │
├──────────────────────────────────────────────────────────────────────────────┤
│ Details                                                                      │
│ Title [                         ]  Client contact [ Search contacts…      ]  │
│ Opportunity (optional) [ Search opportunities… ]  Valid until [ date ]       │
│ Lines                                                                        │
│ Description                       Qty     Unit price      Amount             │
│ [ Design system               ]  [ 1 ]  [ 4000.00  ]   $4,000.00   [🗑]      │
│ [ + Add line ]                                                               │
│                                   Subtotal  $4,000.00                        │
│                                   Discount  [ 0     ]                        │
│                                   Tax rate (%) [ 0  ]                        │
│                                   Total     $4,000.00                        │
│ Notes and terms                                                              │
│ Notes for the client [                                                    ]  │
│ Terms [ Empty: the portal's default terms.                                ]  │
└──────────────────────────────────────────────────────────────────────────────┘
```

### `/a/portal/access`: Portal access

Three views. No query: open an account and list open accounts.
`?account=<id>` and `?contact=<id>` come from the CRM's "Portal access"
record links. The description follows the Access setting.

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ Portal access                                                                │
│ Clients get in when you open the portal to their account or invite them.     │
├──────────────────────────────────────────────────────────────────────────────┤
│ Open the portal to an account                                                │
│ [ Search accounts…                                                       ]   │
│ Accounts with the portal                                                     │
│ Acme Ltd                       [Open]                                        │
│ Globex                         [Closed]                                      │
└──────────────────────────────────────────────────────────────────────────────┘
```

`?account=<id>`:

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ ┌──────────────────────────────────────────────────────────────────────────┐ │
│ │ Acme Ltd                                             (●) Portal open     │ │
│ │ Everyone at this account can use the portal while it's open to them.     │ │
│ │ People here see [ The portal default ▾ ]                                 │ │
│ │   (All of the account's tickets / Only their own tickets)                │ │
│ └──────────────────────────────────────────────────────────────────────────┘ │
│ ┌──────────────────────────────────────────────────────────────────────────┐ │
│ │ People                                                                   │ │
│ │ Person                         Portal        Last seen                   │ │
│ │ Dana Ruiz  dana@acme.test      [● Active]    2h ago          [ Disable ] │ │
│ │ Sam Lee  sam@acme.test · not   [Not invited] —               [✉ Invite ] │ │
│ │   signed up                                                              │ │
│ └──────────────────────────────────────────────────────────────────────────┘ │
└──────────────────────────────────────────────────────────────────────────────┘
```

Disabled people show [Re-enable]. `?contact=<id>` shows one person with
"Has an account. Enabling them shows them the portal and notifies them."
or "Hasn't signed up yet. Inviting them emails a sign-up link."

### `/a/portal/workspace?account=<id>`: Client workspace

From CRM account → More → Create client workspace. Without `?account`:
"Open this from a CRM account".

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ Client workspace                                                             │
│ For Acme Ltd. Its people share one workspace: the portal, their projects and │
│ this CRM account stay in step.                                               │
├──────────────────────────────────────────────────────────────────────────────┤
│ Create the workspace                                                         │
│ Name [ Acme Ltd                    ]                                         │
│ Invite people                                                                │
│ [ name@client.com            ] [ Owner ▾ ]  [×]                              │
│ [ + Add someone ]                                                            │
│ [ Create workspace ]                                                         │
└──────────────────────────────────────────────────────────────────────────────┘
```

Then "Workspace ready" with each invite's result ("Invite emailed",
"Invited (they already have an account)", "Already a member", "Not a valid
email") and [Open Members]. An account that has one: "Acme Ltd already has
a workspace" and [Open Members].

### `/a/portal/project?opportunity=<id>`: Project for a deal

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ Project for a deal                                                           │
│ The client sees it under Projects in their portal. Its tickets and messages  │
│ can name it too.                                                             │
├──────────────────────────────────────────────────────────────────────────────┤
│ Website redesign                                                             │
│ Made in the account's workspace and linked to this opportunity. If it        │
│ exists already, you'll go to it.                                             │
│ [ Create or open the project ]                                               │
└──────────────────────────────────────────────────────────────────────────────┘
```

## /admin → Modules → Client portal (AdminSettings)

Payload styling through `@acme/mod-crm/admin-ui`; each change saves at
once (toast "Saved.").

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ Client portal                                                                │
│ The client side of Dream CRM: who gets in, how tickets look to clients, …    │
├────────────────────┬─────────────────────────────────────────────────────────┤
│ ▸ Access           │ Who can use the portal                                  │
│   Tickets          │ (●) Invited accounts and people                         │
│   Messages & email │ ( ) Everyone with an account                            │
│   Forms & quotes   │ ( ) Off                                                 │
│   Integrations     │ A client's company                                      │
│                    │ Company comes from [ Their workspace (every member… ▾ ] │
│                    │ What clients see                                        │
│                    │ Tickets visible to a client [ Their company's tick… ▾ ] │
└────────────────────┴─────────────────────────────────────────────────────────┘
```

Other sections: Tickets (Status labels, New tickets, When a client
replies), Messages & email (Messages, Reply by email with the webhook URL
and secret status, Notifications table), Forms & quotes (Forms, Portal
forms with a per-form dialog, Quotes), Integrations (Sync with other tools,
Connections with Pause/Resume).

## Native: Support (`/a/portal`)

`ClientPortalScreen` inside `PortalGate`. "Projects" shows when Projects
fills the `client-portal.projects` slot.

```
┌──────────────────────────┐
│ Support           [bell] │
├──────────────────────────┤
│ Welcome back, Dana       │
│ ┌──────────┐┌──────────┐ │
│ │Open      ││Waiting on│ │
│ │tickets 4 ││you     1 │ │
│ └──────────┘└──────────┘ │
│ [ Projects             ] │
│ ┌──────────────────────┐ │
│ │Unread messages     2 │ │
│ └──────────────────────┘ │
│ Recent tickets           │
│ Login fails on Safari    │
│ [In progress] 2h ago     │
│──────────────────────────│
│ [ All tickets          ] │
└──────────────────────────┘
```

`PortalGate` states: "No access yet" / "Ask your contact at the company to
invite you to the client portal."; staff see "Client portal" / "You're
staff: work client tickets, messages and quotes on the web, with All
workspaces picked."

## Native: Tickets (`/a/tickets`) and a ticket

```
┌──────────────────────────┐   ┌──────────────────────────┐
│ Tickets                  │   │ #1042                    │
├──────────────────────────┤   ├──────────────────────────┤
│ [Open] [Closed]  New     │   │ Login fails on Safari    │
│ [ Subject              ] │   │ [In progress]            │
│ [ What do you need?    ] │   │ Safari 18 shows a blank… │
│ [ Create ticket        ] │   │ ┌──────────────────────┐ │
│──────────────────────────│   │ │Sam Lee · Support · 1d│ │
│ Login fails on Safari    │   │ │Can you send a screen…│ │
│ [In progress] #1042 · 2h │   │ └──────────────────────┘ │
│──────────────────────────│   │──────────────────────────│
│ Invoice address wrong    │   │ [ Write a reply…  ][Send]│
│ [Waiting on you] #1039 ·1d│  └──────────────────────────┘
└──────────────────────────┘
```

The form shows after "New". No type, priority, labels, files, close or
reopen on native. Pull to refresh.

## Native: Messages (`/a/messages`) and a conversation

```
┌──────────────────────────┐   ┌──────────────────────────┐
│ Messages                 │   │ Renewal questions        │
├──────────────────────────┤   ├──────────────────────────┤
│ [ New message          ] │   │ Dana Ruiz · 1d           │
│──────────────────────────│   │ When does our plan renew?│
│ Renewal questions        │   │ Support · Sam · 2h       │
│ 2h · Sure, we can move…  │   │ Sure, we can move it…    │
│──────────────────────────│   │──────────────────────────│
│ Onboarding call          │   │ [ Write a message…][Send]│
│ 3d · Thanks!             │   └──────────────────────────┘
└──────────────────────────┘
```

"New message" toggles a Subject / Message form with [Send]; it always uses
the client's first account. Unread threads are bold. Opening a thread on
native doesn't mark it read.

## Widget: Support (current)

Legacy `widgets` field: one widget, `client-portal:main`, one grid cell on
`/a`, default order 100. Only clients see it (it renders nothing for
staff). The whole card links to `/a/tickets`.

```
┌──────────────────────┐
│ [lifebuoy] Support   │
│                      │
│ 4                    │
│ open tickets ·       │
│ 1 waiting on you     │
└──────────────────────┘
```

"· N waiting on you" only when N > 0. Native Home: a full-width pressable
row, "Support" / "4 open tickets · 1 waiting on you".

## Widgets planned for kit 2.13 (`dashboard.member`, not built yet)

1x1 "Open tickets":

```
┌──────────────────────┐
│ Open tickets         │
│ 4                    │
│              [Open]  │
└──────────────────────┘
```

2x1 "Waiting on you": the tickets whose status is a waiting one.

```
┌─────────────────────────────────────────┐
│ Waiting on you                          │
│ 2 tickets need your reply      [Open]   │
│ #1039 Invoice address wrong       1d    │
│ #1031 Confirm the DNS change      3d    │
└─────────────────────────────────────────┘
```
