-- Staff roles are granted and removed by Owners and Admins only.
--
-- kit_set_user_role let anyone with the `admin.people` permission give a
-- person any staff role except Owner and Admin (those were already
-- owner-only), so a custom role with that permission could hand out staff
-- access. Now a change that involves a staff role, on either side, needs an
-- Owner or Admin. The app applies the same rule before it calls this
-- (payload/access/roles.ts → roleChangeRefusal); server calls (service role)
-- are still trusted, as before.
create or replace function public.kit_set_user_role(_user uuid, _role text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  cur text;
  service boolean := coalesce((select auth.role()) = 'service_role', false) or me is null;
begin
  if not exists (select 1 from public.kit_roles where key = _role) then
    raise exception 'No such role.' using errcode = 'P0002';
  end if;
  select role_key into cur from public.kit_user_roles where user_id = _user;
  if not service then
    perform private.assert_signed_in();
    if not public.has_permission('admin.people', 'all') then
      raise exception 'You can''t change people''s roles.' using errcode = '42501';
    end if;
    if (coalesce(cur, '') in ('owner', 'admin') or _role in ('owner', 'admin'))
       and public.caller_role() <> 'owner' then
      raise exception 'Only owners can grant or remove Owner and Admin.' using errcode = '42501';
    end if;
    if exists (
         select 1 from public.kit_roles
         where key in (coalesce(cur, ''), _role) and kind = 'staff'
       )
       and public.caller_role() not in ('owner', 'admin') then
      raise exception 'Only owners and admins can grant or remove staff roles.' using errcode = '42501';
    end if;
    if _user = me and public.caller_role() <> 'owner' then
      raise exception 'You can''t change your own role. Ask an owner.' using errcode = '42501';
    end if;
  end if;
  if exists (select 1 from public.profiles where id = _user and is_anonymous) then
    raise exception 'Guests can''t have a role.' using errcode = '22023';
  end if;
  insert into public.kit_user_roles (user_id, role_key, updated_by)
  values (_user, _role, me)
  on conflict (user_id) do update
    set role_key = excluded.role_key, updated_at = now(), updated_by = excluded.updated_by;
  perform private.audit_roles('roles.assign', jsonb_build_object('user', _user, 'from', cur, 'to', _role));
end;
$$;
