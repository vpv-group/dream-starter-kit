# CRM: wireframes

Drawn from `src/web/` (views in `src/web/views/`, pieces in
`src/web/components/`). Every web page sits inside `CrmShell`
(`components/shell.tsx`) under the app's sidebar, where the **CRM** group
lists Leads, Accounts, Contacts, Opportunities, Cases and Tasks.

## Shell (every page)

```
┌──────────────────────────────────────────────────────────────────────────┐
│ Home  Leads  Accounts  Contacts  Opportunities  Cases  Tasks             │
│                                     [⌕ Search CRM…           ⌘K]  [⚙]    │
├──────────────────────────────────────────────────────────────────────────┤
│ (page)                                                                   │
└──────────────────────────────────────────────────────────────────────────┘
 ⚙ shows for CRM admins: /a/crm/settings, or /admin/module-settings/crm
   for the company CRM.

⌘K dialog
┌──────────────────────────────────────────────────────────┐
│ ⌕ Search accounts, contacts, leads, opportunities…       │
├──────────────────────────────────────────────────────────┤
│ Go to                                                    │
│   ▸ Acme Inc                       Account               │
│   ▸ Jane Doe                       Contact               │
│ Create                                                   │
│   + New Lead   + New Account   + New Contact             │
│   + New Opportunity   + New Case   + New Task            │
└──────────────────────────────────────────────────────────┘
```

When `mod_crm_ensure_scope` fails or returns no role, the shell shows one of:

```
┌──────────────────────────────────────────┐
│ The CRM couldn't open                    │
│ <error message>                          │
└──────────────────────────────────────────┘
┌──────────────────────────────────────────┐
│ You don't have access to this CRM        │
│ Switch to a workspace you belong to, or  │
│ use your personal CRM.                   │
└──────────────────────────────────────────┘
```

People that fail `mod_crm_access_ok()` never get here: the kit's access
check hides the menu and redirects `/a/crm*`.

## Home `/a/crm` (`views/home.tsx`)

```
┌──────────────────────────────────────────────────────────────────────────┐
│ Good morning, Jane                               [This month ▾]          │
│ 2 tasks overdue · 1 due today · 3 opportunities close this week          │
├──────────────┬────────────┬────────────┬────────────┬────────────────────┤
│ Quarter      │ Customers  │ New        │ Open deals │ Revenue won        │
│ target  (◔)  │ 42         │ sign-ups 9 │ 12 · $84k  │ $31k               │
├──────────────┴────────────┴────────────┴────────────┴────────────────────┤
│ Pipeline by stage                                   [Amount | Count]     │
│ ███████████▓▓▓▓▓▓▓▒▒▒▒░░░                                                │
│ Stage          Deals   Share   Amount                                    │
│ ● Qualify          5     40%   $34,000                                   │
│ ● Propose          4     35%   $29,000                                   │
│ ● Negotiate        3     25%   $21,000                                   │
│ Open pipeline $84,000 · Expected revenue $41,500         Open board →    │
├─────────────────────────────────┬────────────────────────────────────────┤
│ Leads by source     [This month]│ My tasks                   [New Task]  │
│      ╭───╮   ● Web         12   │ ☐ Call Jane back          Today        │
│     ( ◕ )   ● Sign-up       9   │ ☐ Send proposal           Overdue      │
│      ╰───╯   ● Referral     3   │ (You're all caught up.)                │
│                                 │                       All my tasks →   │
├─────────────────────────────────┴────────────────────────────────────────┤
│ Recent leads                                                 View all    │
│ Name        Company    Lead Source  Lead Status  Lead Owner   Created    │
│ Sam Lee     Initech    Web          New          Jane         2d ago     │
└──────────────────────────────────────────────────────────────────────────┘
```

Range options: This month, Last month, This quarter, This year. An empty
CRM shows, for admins:

```
┌──────────────────────────────────────────────────────────┐
│ Your CRM is empty                                        │
│ [New Lead]   [Import]   [Load sample data]               │
└──────────────────────────────────────────────────────────┘
```

## List `/a/crm/<object>` (`views/list.tsx`)

```
┌──────────────────────────────────────────────────────────────────────────┐
│ OPPORTUNITIES                                                            │
│ All Open Opportunities ▾        [Table|Board] [Import] [Export] [+ New]  │
├──────────────────────────────────────────────────────────────────────────┤
│ [⌕ Search this list…]  (Stage = Propose ×) [+ Add filter]  [Columns ▾]   │
├──────────────────────────────────────────────────────────────────────────┤
│ ☐ │ Name ▴          │ Account     │ Amount  │ Stage     │ Close   │ ⋯    │
│ ☐ │ Acme renewal    │ Acme Inc    │ $12,000 │ Propose   │ Jun 30  │ ⋯    │
│ ☐ │ Initech pilot   │ Initech     │  $4,000 │ Qualify   │ Jul 15  │ ⋯    │
├──────────────────────────────────────────────────────────────────────────┤
│ Rows per page [25▾] · 37 records · Σ $16,000 on this page  Page 1 of 2 ‹›│
└──────────────────────────────────────────────────────────────────────────┘
 ⋯ row menu: Peek · Edit · Delete
 Table/Board only for opportunities and cases; Import for admins only;
 Σ only for opportunities. Rows per page 10/25/50/100.

With rows selected, the toolbar becomes:
│ 3 selected   [Export] [Change Owner] [Edit] [Delete]          [Cancel]   │

Empty: "No opportunities yet" with [+ New].
```

List views per object come from `LIST_VIEWS` (`src/data/list-query.ts`),
for example Recently Viewed, All Open Leads, My Open Leads, Converted
Leads. "Add filter" opens a dialog with Field, Operator and Value.
"Columns" toggles visible columns (kept in localStorage).

### Board (opportunities by `stage_name`, cases by `status`)

```
┌──────────────────────────────────────────────────────────────────────────┐
│ ● Qualify  (5) +  │ ● Propose  (4) +  │ ● Negotiate (3) + │ ● Closed Won │
│ Σ $34,000         │ Σ $29,000         │ Σ $21,000         │ Σ $31,000    │
│ ┌───────────────┐ │ ┌───────────────┐ │ ┌───────────────┐ │              │
│ │⠿ Acme renewal │ │ │⠿ Initech pilot│ │ │⠿ Globex       │ │              │
│ │ Acme · $12,000│ │ │ $4,000 · Jul15│ │ │ $21,000       │ │              │
│ └───────────────┘ │ └───────────────┘ │ └───────────────┘ │              │
│ + 3 more          │                   │                   │              │
│ [New Opportunity] │ [New Opportunity] │ [New Opportunity] │              │
└──────────────────────────────────────────────────────────────────────────┘
 Drag a card by its handle, or focus the handle and use Space and the
 arrow keys.
```

One column per active picklist value; five cards per column, then
"+ N more". Loads at most 500 rows.

## Tasks `/a/crm/tasks` (`views/tasks.tsx`)

```
┌──────────────────────────────────────────────────────────────────────────┐
│ Tasks                                                        [New Task]  │
│ [My Tasks 6 | Overdue 2 | Today 1 | All 14]          [⌕ Search tasks…]   │
├──────────────────────────────────────────────────────────────────────────┤
│ [Add a task… (press Enter to save)        ] [Due date] [High|Normal|Low] │
├──────────────────────────────────────────────────────────────────────────┤
│ Subject          Related To    Due Date  Status       Priority Assigned  │
│ ▾ Overdue                                                                │
│ ☐ Send proposal  Acme renewal  Jun 2     Not Started  High     Jane      │
│ ▾ Today                                                                  │
│ ☐ Call Sam       Sam Lee       Jun 5     In Progress  Normal   Jane      │
│ ▸ Next 7 days · Later · No due date · Completed (collapsed)              │
└──────────────────────────────────────────────────────────────────────────┘
```

## Record `/a/crm/<object>/<id>` (`views/record.tsx`)

Opportunity:

```
┌──────────────────────────────────────────────────────────────────────────┐
│ ← Opportunities                                         [Edit] [⋯]       │
│ ◆ OPPORTUNITY                                                            │
│   Acme renewal                          [Signed up] [Sample]             │
├──────────────────────────────────────────────────────────────────────────┤
│ ✓ Qualify ›  ● Propose  › Negotiate › Closed       [Mark Stage as        │
│                                                      Complete]           │
├──────────────────────┬───────────────────────────────────────────────────┤
│ Details              │ [Overview] Activity  Notes  Tasks  Related        │
│ Name    Acme renewal │ ┌────────┬────────┬────────┬────────┐             │
│ Account Acme Inc     │ │ Amount │ Close  │ Stage  │ Owner  │ highlights  │
│ Amount  $12,000      │ └────────┴────────┴────────┴────────┘             │
│ Stage   Propose      │ Tasks                                   [+]       │
│ Close   Jun 30       │  ☐ Send proposal · Jun 2                          │
│ Owner   Jane         │ Notes                                   [+]       │
│ …                    │  Pricing call — "they want annual…"               │
│ Additional           │ Activity                             View all     │
│ Information          │  ● Stage changed Qualify → Propose · 2d           │
│ (custom fields)      │  ✉ Re: renewal · 3d                               │
└──────────────────────┴───────────────────────────────────────────────────┘
 ⋯ menu: Copy link · <links registered by other modules> · Delete
 Leads also get [Convert] in the header until converted.
```

The path's button reads "Mark as Current Stage" (another stage picked),
"Mark Stage as Complete" (next stage) or "Select Closed Stage", which opens:

```
┌──────────────────────────────────────────┐
│ Close this opportunity                   │
│ Pick how it closed.                      │
│ Stage [Closed Won ▾]                     │
│                         [Cancel] [Save]  │
└──────────────────────────────────────────┘
```

Activity tab (`components/timeline.tsx`):

```
│ [All] [Tasks, meetings & notes] [Emails] [Product] [Field history]     │
│ ● Jun 5  Signed in                                         Product     │
│ ✉ Jun 4  Welcome to Acme App                                Email      │
│ ✎ Jun 3  Amount  $10,000 → $12,000                   Field history     │
```

Related tab: cards for children (account → Contacts, Opportunities, Cases;
contact → Opportunities, Cases; opportunity → Cases) and an Associations
card with "Associate a record" (record search + label).

Delete confirmation:

```
┌──────────────────────────────────────────────────────────┐
│ Delete "Acme renewal"?                                   │
│ It moves to the Recycle Bin, where an admin can restore  │
│ it for 30 days.                         [Cancel][Delete] │
└──────────────────────────────────────────────────────────┘
```

Case record: same header and status path; tabs are Feed, Overview,
Activity. Feed (`components/case-feed.tsx`):

```
┌──────────────────────────────────────────────────────────────────────────┐
│ Feed                                                                     │
│ Replies visible to the client appear in their portal; internal notes     │
│ stay with staff.                                                         │
│ ┌──────────────────────────────────────────────────────────────────────┐ │
│ │ Add an internal note…                                                │ │
│ └──────────────────────────────────────────────────────────────────────┘ │
│ ( ) Visible to client                                      [Add note]    │
│   (switch on → "Write a reply to the customer…" and [Send reply])        │
├──────────────────────────────────────────────────────────────────────────┤
│ Sam Lee  · 2h  [Portal]                                            ⋯     │
│ The export still fails on large files.                                   │
│ Jane     · 1h  [Visible to client]                                 ⋯     │
│ Thanks, we're on it.                                                     │
│ Jane     · 1h  [Internal]                                          ⋯     │
│ Repro'd on staging.                                                      │
└──────────────────────────────────────────────────────────────────────────┘
 ⋯ menu: Hide from client · Delete. Refreshes every 30 s.
```

## Peek (sheet from a list row, `views/peek.tsx`)

```
                         ┌───────────────────────────────────────────────┐
                         │ [▲][▼]  2 of 25 in All Open Leads     [×]     │
                         │                           [Open full page]    │
                         │ LEAD  Sam Lee                                 │
                         │ Quick view of this lead                       │
                         │ Details …                                     │
                         │ Activity                                      │
                         │  ● Created · 2d                               │
                         └───────────────────────────────────────────────┘
```

## Record form (`components/record-form.tsx`)

```
┌──────────────────────────────────────────────┐
│ New Opportunity                        [×]   │
│ Create a opportunity                         │
│ Opportunity Name* [                       ]  │
│ Account          [Search accounts…      ▾]   │
│ Amount           [                       ]   │
│ Close Date*      [                       ]   │
│ Stage*           [Qualify               ▾]   │
│ [Show all fields]                            │
│                            [Cancel] [Save]   │
└──────────────────────────────────────────────┘
 Edit mode: "Edit <name>", all fields shown by section.
```

## Convert Lead (`components/convert-dialog.tsx`)

```
┌──────────────────────────────────────────────────────────┐
│ Convert Lead                                             │
│ ── Account ───────────────────────────────────────────── │
│ [Create New | Choose Existing]  [Initech            ]    │
│ ── Contact ───────────────────────────────────────────── │
│ [Create New | Choose Existing]  [Sam Lee            ]    │
│ ── Opportunity ───────────────────────────────────────── │
│ Opportunity Name [Initech-                          ]    │
│ [ ] Don't create an opportunity upon conversion          │
│ *Record Owner [Jane ▾]     *Converted Status [Qualified▾]│
│ 2 tasks and 1 note move to the contact. The lead closes  │
│ as Qualified.                                            │
│                                   [Cancel] [Convert]     │
└──────────────────────────────────────────────────────────┘
```

## Import `/a/crm/import` (`views/import.tsx`, admins only)

```
┌──────────────────────────────────────────────────────────────────────────┐
│ 1 Choose file ─── 2 Map columns ─── 3 Review and import                  │
├──────────────────────────────────────────────────────────────────────────┤
│ Object  [Contacts ▾]   Format (•) Salesforce ( ) HubSpot ( ) Dream       │
│ ┌──────────────────────────────────────────────────────────────┐         │
│ │  Drop a CSV here or browse  (up to 10 MB, 50,000 rows)       │         │
│ └──────────────────────────────────────────────────────────────┘         │
│ Match existing records                                                   │
│ (•) Salesforce/HubSpot Id, then email/name                               │
│ ( ) Salesforce/HubSpot Id only                                           │
│ ( ) Don't match — always create                                          │
│ Nothing is saved until the last step.                         [Next]     │
└──────────────────────────────────────────────────────────────────────────┘
2: CSV column → CRM field selects (auto-mapped).
3: counts to create / update / skip, row errors, [Import].
Then "Import finished" with the totals.
Non-admins: "Only CRM admins can import".
```

Objects: accounts, contacts, leads, opportunities, tasks.

## Settings `/a/crm/settings` (`views/settings.tsx`)

```
┌───────────────────┬──────────────────────────────────────────────────────┐
│ General           │ General                                              │
│ Members & roles   │ Product sign-ups                                     │
│ Record visibility │  Team email domains [acme.com, …]                    │
│ Picklists &       │  [x] This CRM receives product sign-ups              │
│   stages          │ Sales settings                                       │
│ Custom fields     │  Currency [USD▾]  Fiscal year starts in [Jan▾]       │
│ Recycle Bin       │  Quarterly target [      ]  Default owner [Jane▾]    │
│ Data              │ Privacy                                              │
│ Audit log         │  [ ] Store email bodies from Google sync             │
│                   │  Keep system emails and sign-in events for [365] days│
└───────────────────┴──────────────────────────────────────────────────────┘
```

- Product sign-ups shows for staff or when this is the company CRM.
- Members & roles: member list with a role select (Admin, Manager, Rep,
  Read only). Hidden in personal CRMs.
- Record visibility: per object (Account, Contact, Lead, Opportunity, Case,
  Task, Event, Note) Public read/write · Public read only · Private.
  Hidden in personal CRMs.
- Picklists & stages: per object and field, drag to reorder, add/edit
  values (label, probability, closed/won, tone, active).
- Custom fields: list and an editor (label, API name `…__c`, type,
  section, required, help text, values, show in list).
- Recycle Bin: deleted records by object, Restore or Delete forever.
- Data: Export everything · Sync existing sign-ups · Refresh billing ·
  Remove sample data · Apply retention now ("Also runs daily").
- Audit log: recent actions.
- Non-admins see only Members & roles and Recycle Bin.

For the company CRM, `/a/crm/settings` redirects to /admin:

```
/admin/module-settings/crm   (AdminSettings, Payload styles)
┌──────────────────────────────────────────────────────────────────────────┐
│ Who can use the CRM                                                      │
│ (•) Staff only                                                           │
│ ( ) Everyone signed in                                                   │
├──────────────────────────────────────────────────────────────────────────┤
│ Company CRM                                                              │
│ (the same sections as above)                                             │
└──────────────────────────────────────────────────────────────────────────┘
```

## Native (`src/native/screen.tsx`)

All three routes are placeholders:

```
┌──────────────────────┐ ┌──────────────────────┐ ┌──────────────────────┐
│ CRM                  │ │ leads                │ │ leads 6f1c…          │
│                      │ │                      │ │                      │
│                      │ │                      │ │                      │
└──────────────────────┘ └──────────────────────┘ └──────────────────────┘
  /a/crm                   /a/crm/<object>          /a/crm/<object>/<id>
```

## Dashboard widget

One legacy widget, `crm:main`, size 1x1, order 100 (kit 2.13 mapping of
`widgets`), hidden from people `mod_crm_access_ok()` denies.
`CrmWidget` returns `null` on web and native, so its 1x1 slot renders
no content:

```
1x1 (crm:main)
┌──────────────┐
│              │   CrmWidget → null
└──────────────┘
```

The planned 2.13 widgets are not built: a staff-only 2x1 pipeline and a
2x2 "my opportunities" (see `extending.md`).
