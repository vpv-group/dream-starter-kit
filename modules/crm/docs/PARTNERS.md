# Partners (CRM 1.7, kit ≥ 2.16)

Outside collaborators — partners, contractors, agencies — who work on **some**
of your accounts and contacts, like Basecamp's "outside collaborator". They
work in the app (`/a`), never `/admin`, and can connect an AI assistant over
MCP with exactly the same reach. The kit side (roles, partner companies,
Preview as Partner) is in the kit's `docs/ROLES.md`.

## Turning it on

**/admin → Modules → CRM → Partners: On.** Off by default. Turning it off
hides everything from partners at once (database-enforced) and keeps every
partner company, assignment and person; turning it back on restores them.

## Setting up a partner

1. Open the partner's **Account** in the CRM (create one if needed) → **Partner
   access** card → **Make … a partner company**. Its workspace becomes a
   partner company (one is created and linked if it had none).
2. On the same card, **Invite owner**: the Partner owner gets the kit's
   invite email. Once in, they invite their own **managers** from
   `/a/crm/partner` → Team & access — no staff step needed.
3. Open each client **Account** or **Contact** the partner should work on →
   **Partner access** → add the partner company.

Who can do this: staff whose role holds **Manage partners** (Owner, Admin and
Editor by default).

## What a partner can do

By default the **Partner** role is the Author's access, on their assigned
records only (edit it in /admin → Settings → Roles & Permissions; create other
partner roles there, e.g. "Partner – read only", and pick one per partner
company):

|                                                                                             | Partner                                    |
| ------------------------------------------------------------------------------------------- | ------------------------------------------ |
| Assigned accounts, and their contacts, opportunities, cases, tasks, events, notes, timeline | read                                       |
| Contacts, opportunities, cases, tasks, events, notes under those accounts                   | create (they own what they create)         |
| Records they own                                                                            | edit, delete                               |
| Records others own                                                                          | read only                                  |
| New top-level accounts, leads                                                               | never                                      |
| CRM settings, import, members, audit log, merges                                            | never                                      |
| Client Portal (≥ 0.6): those accounts' threads and quotes                                   | read, reply as the team, edit draft quotes |
| Projects (≥ 0.5): those accounts' company projects                                          | as a workspace member                      |

An **assigned account** covers its contacts (by account or by an
account–contact association) and everything linked to the account, its
contacts or its opportunities. An **assigned contact** (with no account
assignment) covers that contact and what is linked to it.

**Narrowing.** The Partner owner can limit each manager to a subset of the
company's assigned records (`/a/crm/partner` → Team & access → Access).
Managers with no limits see everything assigned to the company.

## For staff

- The **Partners** tab (`/a/crm/partner`) lists partner companies and what
  is assigned to each.
- **Preview as Partner**: pick the partner company in the header switcher
  with Preview on to see exactly what it sees; you keep read and write access.
- Staff CRM access is also set in Roles & Permissions now (the `crm.*` keys):
  CRM 1.7 converted each staff member's old CRM role override into an
  equivalent role ("Editor · CRM admin"), so nobody's access changed on
  upgrade. The CRM's own member roles still apply to workspace and personal
  CRMs.

## For other modules (the contract)

Security-definer functions, safe to call from policies (wrap them as
`(select …)::uuid[]`):

| Function                            | Returns                                                                                                                 |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `mod_crm_partner_org()`             | the partner company the caller works for (a Partner user) or previews (staff); null otherwise or while Partners are off |
| `mod_crm_is_partner()`              | the caller is a Partner user (not staff previewing)                                                                     |
| `mod_crm_partner_account_ids()`     | assigned accounts (narrowed for managers)                                                                               |
| `mod_crm_partner_contact_ids()`     | their contacts plus directly assigned contacts                                                                          |
| `mod_crm_partner_opportunity_ids()` | opportunities of those accounts/contacts                                                                                |
| `mod_crm_partner_scope()`           | all of the above as JSON                                                                                                |

Pattern: a permissive policy for partners on rows tied to those ids, plus a
restrictive `(select mod_crm_partner_org()) is null or …` policy so staff
previewing a partner are narrowed too. The Client Portal (017_partners.sql)
and Projects (010_partners.sql) are worked examples.

## Reference

Migration `014_partners.sql`; tables `mod_crm_partner_assignments`,
`mod_crm_partner_member_limits`; RPCs `mod_crm_set_partners_enabled`,
`mod_crm_make_partner`, `mod_crm_unmake_partner`, `mod_crm_assign_partner`,
`mod_crm_unassign_partner`, `mod_crm_set_partner_member_limits`,
`mod_crm_partner_ensure_scope`, `mod_crm_partner_people`. UI:
`src/web/views/partner.tsx`, `src/web/components/partner-panel.tsx`,
`src/hooks/use-partners.ts`. MCP: `authorizePartner` in `src/server/mcp`.
Tests: `tests/rls/partners.test.ts`.
