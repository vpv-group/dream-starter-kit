-- dream:expand Merge grants SELECT policies (advisor: multiple_permissive_policies)
-- and guard notification emit helpers with auth.uid() so anon RPC is a no-op
-- (definer-guards suite requires auth.uid|role|jwt in SECURITY DEFINER bodies).

-- One SELECT policy instead of member + invitee (OR is fine; avoids two
-- permissive policies for authenticated/SELECT).
drop policy if exists "mod_notes_grants: select member" on public.mod_notes_grants;
drop policy if exists "mod_notes_grants: select invitee" on public.mod_notes_grants;
drop policy if exists "mod_notes_grants: select" on public.mod_notes_grants;
create policy "mod_notes_grants: select"
  on public.mod_notes_grants for select to authenticated
  using (
    workspace_id = any (public.mod_notes_my_workspace_ids())
    or user_id = (select auth.uid())
  );

create or replace function public.mod_notes_emit_comment_notifications(_comment_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  _c public.mod_notes_comments;
  _note public.mod_notes_items;
  _actor uuid;
  _title text := 'New comment';
  _body text;
  _url text;
  _uid uuid;
begin
  -- Allow triggers / emit flag / signed-in callers; refuse bare anon RPC.
  if not coalesce(
    pg_trigger_depth() > 0
    or coalesce(current_setting('mod_notifications.emit', true), '') = 'on'
    or (select auth.uid()) is not null,
    false
  ) then
    return;
  end if;

  perform set_config('mod_notifications.emit', 'on', true);

  select * into _c from public.mod_notes_comments where id = _comment_id;
  if not found then
    return;
  end if;

  select * into _note from public.mod_notes_items where id = _c.note_id;
  if not found then
    return;
  end if;

  _actor := _c.created_by;
  _body := coalesce(nullif(btrim(_c.body), ''), 'Someone commented on a note.');
  _url := '/a/notes/' || _note.id::text;

  if _note.created_by is distinct from _actor then
    perform public.mod_notifications_emit(
      _user => _note.created_by,
      _category => 'notes.comment.created',
      _title => _title,
      _body => _body,
      _url => _url,
      _entity_type => 'note',
      _entity_id => _note.id::text,
      _dedupe_key => 'notes-comment:' || _comment_id::text || ':' || _note.created_by::text,
      _actor => _actor,
      _source_module => 'notes'
    );
  end if;

  if coalesce(_note.notify_level, 'all') = 'none' then
    return;
  end if;

  for _uid in
    select distinct r.uid
      from (
        select g.user_id as uid
          from public.mod_notes_grants g
         where g.note_id = _note.id
           and g.user_id is distinct from _actor
           and g.user_id is distinct from _note.created_by
        union
        select m.user_id as uid
          from public.mod_notes_workspaces w
          join public.memberships m on m.org_id = w.org_id
         where w.id = _note.workspace_id
           and w.kind = 'company'
           and coalesce(_note.notify_level, 'all') = 'all'
           and _note.visibility = 'workspace'
           and m.user_id is distinct from _actor
           and m.user_id is distinct from _note.created_by
      ) r
  loop
    perform public.mod_notifications_emit(
      _user => _uid,
      _category => 'notes.comment.created',
      _title => _title,
      _body => _body,
      _url => _url,
      _entity_type => 'note',
      _entity_id => _note.id::text,
      _dedupe_key => 'notes-comment:' || _comment_id::text || ':' || _uid::text,
      _actor => _actor,
      _source_module => 'notes'
    );
  end loop;
end;
$$;

create or replace function public.mod_notes_emit_share_notification(
  _note_id uuid,
  _user_id uuid,
  _invited_by uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  _note public.mod_notes_items;
  _title text := 'Note shared with you';
  _body text;
  _url text;
begin
  if not coalesce(
    pg_trigger_depth() > 0
    or coalesce(current_setting('mod_notifications.emit', true), '') = 'on'
    or (select auth.uid()) is not null,
    false
  ) then
    return;
  end if;

  if _user_id is null then
    return;
  end if;

  perform set_config('mod_notifications.emit', 'on', true);

  select * into _note from public.mod_notes_items where id = _note_id;
  if not found then
    return;
  end if;

  _body := coalesce(nullif(btrim(_note.title), ''), 'A note was shared with you.');
  _url := '/a/notes/' || _note.id::text;

  perform public.mod_notifications_emit(
    _user => _user_id,
    _category => 'notes.shared',
    _title => _title,
    _body => _body,
    _url => _url,
    _entity_type => 'note',
    _entity_id => _note.id::text,
    _dedupe_key => 'notes-share:' || _note.id::text || ':' || _user_id::text,
    _actor => _invited_by,
    _source_module => 'notes'
  );
end;
$$;

create or replace function public.mod_notes_emit_visibility_shared(
  _note_id uuid,
  _actor uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  _note public.mod_notes_items;
  _uid uuid;
begin
  if not coalesce(
    pg_trigger_depth() > 0
    or coalesce(current_setting('mod_notifications.emit', true), '') = 'on'
    or (select auth.uid()) is not null,
    false
  ) then
    return;
  end if;

  perform set_config('mod_notifications.emit', 'on', true);

  select * into _note from public.mod_notes_items where id = _note_id;
  if not found then
    return;
  end if;

  for _uid in
    select distinct r.uid
      from (
        select g.user_id as uid
          from public.mod_notes_grants g
         where g.note_id = _note.id
           and g.user_id is distinct from _actor
        union
        select m.user_id as uid
          from public.mod_notes_workspaces w
          join public.memberships m on m.org_id = w.org_id
         where w.id = _note.workspace_id
           and w.kind = 'company'
           and m.user_id is distinct from _actor
      ) r
  loop
    perform public.mod_notes_emit_share_notification(_note.id, _uid, _actor);
  end loop;
end;
$$;
