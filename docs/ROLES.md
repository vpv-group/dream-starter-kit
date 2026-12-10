# Roles & Permissions

Who can do what, in one place: **/admin → Settings → Roles & Permissions**
(kit ≥ 2.16). Every person has **one role**. A role has a **kind** and a set of
**permissions**, each at a **level**.

| Kind        | Who                                                                                       | Signs in to        |
| ----------- | ----------------------------------------------------------------------------------------- | ------------------ |
| **staff**   | Your team: Owner, Admin, Editor, Author, and any staff role you create                    | `/admin` and `/a`  |
| **partner** | Outside collaborators (a partner company's people): Partner, and partner roles you create | `/a` only, and MCP |
| **member**  | App users and clients                                                                     | `/a`               |

`profiles.is_staff` still exists and every existing gate keeps using it: it
**follows the role's kind** (a database trigger), so partners and members can
never enter `/admin`.

## Built-in roles and their defaults

| Area                                               | Owner | Admin               | Editor | Author                              | Partner                                       |
| -------------------------------------------------- | ----- | ------------------- | ------ | ----------------------------------- | --------------------------------------------- |
| Open `/admin`                                      | ✓     | ✓                   | ✓      | ✓                                   | —                                             |
| Content · Community · Marketing · Channels         | all   | all                 | all    | own content                         | —                                             |
| People · Commerce · Settings · System · Navigation | all   | all                 | —      | —                                   | —                                             |
| Roles & Permissions                                | all   | all but Owner/Admin | —      | —                                   | —                                             |
| Manage partners                                    | ✓     | ✓                   | ✓      | —                                   | —                                             |
| Module records (CRM, portal, projects…)            | all   | all                 | all    | read all · create · edit/delete own | as Author, **on their assigned records only** |
| Module settings                                    | ✓     | ✓                   | —      | —                                   | —                                             |
| Connect an AI assistant (MCP)                      | ✓     | ✓                   | ✓      | ✓                                   | ✓                                             |

- **Owner** always holds every permission. Only owners grant or remove Owner
  and Admin, or edit the Admin role. Only owners and admins grant or remove
  any other staff role (kit ≥ 2.21.3): someone else who manages people can
  move people between member and partner roles only. There is always at least
  one owner while anyone else is staff, and the last owner can't delete their
  own account. The first person to sign up is the owner (and
  `pnpm dev:setup` makes the dev admin one).
- Upgrading changes nothing for existing people: the migration gives each
  person the role their CMS roles implied, and the founder becomes Owner.

## Levels

Each permission is a switch (**None / All**) or a three-way choice
(**None / Own / All**). _Own_ means records the person owns or wrote. For a
partner role, _All_ means all of **their assigned records** — never more.

## Custom roles

**New role** → name it, pick its kind (staff or partner) and the role to start
from. It copies that role's permissions; change what you need and Save.
Partner roles only list permissions a partner may ever hold (`partner_ok`);
`/admin`, settings, people, roles and leads are never among them.

A person's role is set on **People → Users → Role** (people managers; only
owners for Owner/Admin). Partner users get their partner company's partner
role when they join it.

## Partners

A **partner company** is a workspace with `organizations.kind = 'partner'`.
Its people are **Partner owner** (`owner` membership — invites and removes
managers, narrows what each sees) and **Partner managers** (`member`).
Partner companies have no admin tier.

What a partner can _see_ is decided by the modules that honour partner
scoping. Today that is the **CRM** (≥ 1.7), which owns the assignments, and
the modules that build on it (Client Portal ≥ 0.6, Projects ≥ 0.5). The CRM
has a **Partners** switch, off by default (CRM settings). Turning it off hides
everything from partners and keeps every assignment.

**Preview as Partner.** Staff who manage partners can pick a partner company
in the header switcher with _Preview_ on. The app then shows exactly what
that partner sees, but staff keep **read and write** access (unlike the
read-only member preview), and changes are saved as them. The banner says so.

## For module authors

**Register your permission keys** in a migration (modules may not write the
kit's tables directly):

```sql
select public.kit_register_permissions('notes', $json$[
  {"key":"notes.note.read","label":"Read notes","category":"Notes","levels":["none","all"],
   "partner_ok":true,"defaults":{"owner":"all","admin":"all","editor":"all","author":"all","partner":"all"}},
  {"key":"notes.note.edit","label":"Edit notes","category":"Notes","levels":["none","own","all"],
   "partner_ok":true,"defaults":{"owner":"all","admin":"all","editor":"all","author":"own","partner":"own"}}
]$json$::jsonb);
```

and forget them in `drop.sql`: `select public.kit_unregister_permissions('notes');`.
Re-registering updates labels and defaults but never overwrites a level an
admin changed.

**Check them** in policies and RPCs with `(select public.has_permission('notes.note.edit', 'own'))`
(`permission_level(key)` returns the level). In TypeScript, use
`can(user, key, level)` / `viewerCan(viewer, key)` from
`@acme/mod-kit/permissions`; Payload access helpers from
`@acme/mod-kit/payload` (`hasPermission(key)`, `isAdmin`, `isStaff`, …) read
the same map. Module pages and routes get the person through the host service
`getHostServices()?.getViewer?.()` → `{ role, kind, permissions, partnerOrgId, partnerPreviewOrgId }`.

**Partner scoping.** A module that lets partners in should:

1. scope rows with the CRM's contract — `mod_crm_partner_account_ids()`,
   `mod_crm_partner_contact_ids()`, `mod_crm_partner_opportunity_ids()`,
   `mod_crm_partner_scope()` (they're empty, or `mod_crm_partner_org()` is
   null, for everyone else) — as a permissive policy for partners **and** a
   restrictive "partner scope" policy, so staff previewing a partner are
   narrowed too;
2. use the `partners` / `staff_partners` nav audiences for its menu entries;
3. set `partners: true` on its MCP extension and return a grant limited to
   the partner's records from `authorize` (only then are its tools offered
   to partners).

Check whether the CRM is installed (`to_regprocedure('public.mod_crm_partner_org()')`)
if your module doesn't require it — Projects does this.

## Reference

| Object                                                                                                                                              | What                                                           |
| --------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| `public.kit_roles`                                                                                                                                  | Roles (built-in + custom), kind, rank, based_on                |
| `public.kit_permissions`                                                                                                                            | The catalog: core keys + modules' keys                         |
| `public.kit_role_permissions`                                                                                                                       | Role × key → none / own / all                                  |
| `public.kit_user_roles`                                                                                                                             | Each person's role (RLS reads this)                            |
| `public.organizations.kind`, `partner_default_role`                                                                                                 | Partner companies                                              |
| `has_permission`, `permission_level`, `caller_role`, `caller_role_kind`, `is_partner_caller`, `my_permissions`                                      | Checks for the signed-in person                                |
| `kit_save_role`, `kit_delete_role`, `kit_set_role_permissions`, `kit_reset_role_permissions`, `kit_set_user_role`                                   | Writes (audited; the page calls them through `/api/cms/roles`) |
| `kit_register_permissions`, `kit_unregister_permissions`, `kit_define_role`, `kit_role_level`                                                       | For module migrations                                          |
| `set_workspace_partner`, `set_partner_default_role`, `partner_workspaces`, `caller_partner_org_id`, `is_partner_owner`, `staff_partner_preview_org` | Partner companies                                              |
| `user_access`, `user_permissions`                                                                                                                   | Server-only lookups (MCP)                                      |

Migrations: `20261205000000_roles_permissions.sql`,
`20261205000100_partner_workspaces.sql`, `20261205000200_mcp_callers.sql`,
`20261205000300_kit_define_role.sql`. Tests: `tooling/rls-tests/src/roles.test.ts`,
`partner-workspaces.test.ts`.
