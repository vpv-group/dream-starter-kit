-- Notes · discussions, comments, per-note grants, notification producers.
--
-- In-app rows: triggers call mod_notifications_emit (dedupe keys below).
-- Push: module routes call notify() after insert with the same ids/dedupe keys
-- so a duplicate insert skips a second in-app row but push already ran.

-- ---------------------------------------------------------------------------
-- Note-level "notify me" preference
-- ---------------------------------------------------------------------------

alter table public.mod_notes_items
  add column if not exists notify_level text not null default 'all'
    check (notify_level in ('all', 'mentions', 'important', 'none'));

-- ---------------------------------------------------------------------------
-- Discussions (anchor a comment thread on a note)
-- ---------------------------------------------------------------------------

create table if not exists public.mod_notes_discussions (
  id uuid primary key default gen_random_uuid(),
  note_id uuid not null references public.mod_notes_items (id) on delete cascade,
  workspace_id uuid not null references public.mod_notes_workspaces (id) on delete cascade,
  document_content text,
  is_resolved boolean not null default false,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists mod_notes_discussions_note_idx
  on public.mod_notes_discussions (note_id);
create index if not exists mod_notes_discussions_workspace_idx
  on public.mod_notes_discussions (workspace_id);

-- ---------------------------------------------------------------------------
-- Comments (rich body + plain excerpt for notifications)
-- ---------------------------------------------------------------------------

create table if not exists public.mod_notes_comments (
  id uuid primary key default gen_random_uuid(),
  discussion_id uuid not null references public.mod_notes_discussions (id) on delete cascade,
  note_id uuid not null references public.mod_notes_items (id) on delete cascade,
  workspace_id uuid not null references public.mod_notes_workspaces (id) on delete cascade,
  parent_id uuid references public.mod_notes_comments (id) on delete cascade,
  created_by uuid not null references public.profiles (id) on delete cascade,
  content_rich jsonb not null default '[]'::jsonb,
  body text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists mod_notes_comments_discussion_idx
  on public.mod_notes_comments (discussion_id, created_at);
create index if not exists mod_notes_comments_note_idx
  on public.mod_notes_comments (note_id);

-- ---------------------------------------------------------------------------
-- Grants (invite a user to a note — Notion-style share)
-- ---------------------------------------------------------------------------

create table if not exists public.mod_notes_grants (
  id uuid primary key default gen_random_uuid(),
  note_id uuid not null references public.mod_notes_items (id) on delete cascade,
  workspace_id uuid not null references public.mod_notes_workspaces (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null default 'edit'
    check (role in ('view', 'comment', 'edit', 'full')),
  invited_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint mod_notes_grants_note_user_uq unique (note_id, user_id)
);

create index if not exists mod_notes_grants_note_idx
  on public.mod_notes_grants (note_id);
create index if not exists mod_notes_grants_user_idx
  on public.mod_notes_grants (user_id);

-- ---------------------------------------------------------------------------
-- Notification categories
-- ---------------------------------------------------------------------------

select public.mod_notifications_register_category(
  'notes.comment.created', 'notes', 'Note comments',
  'Someone commented on a note you can access.', 'everyone', '{in_app,push}', false);
select public.mod_notifications_register_category(
  'notes.shared', 'notes', 'Notes shared with you',
  'A note was shared with you.', 'everyone', '{in_app,push}', false);

-- ---------------------------------------------------------------------------
-- Row triggers (timestamps / defaults)
-- ---------------------------------------------------------------------------

create or replace function public.mod_notes_discussion_before()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.updated_at := now();
  if tg_op = 'INSERT' then
    new.created_by := coalesce(new.created_by, (select auth.uid()));
  end if;
  return new;
end;
$$;

create or replace function public.mod_notes_comment_before()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.updated_at := now();
  if tg_op = 'INSERT' then
    new.created_by := coalesce(new.created_by, (select auth.uid()));
  end if;
  return new;
end;
$$;

create or replace function public.mod_notes_grant_before()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.invited_by := coalesce(new.invited_by, (select auth.uid()));
  end if;
  return new;
end;
$$;

drop trigger if exists mod_notes_discussions_before on public.mod_notes_discussions;
create trigger mod_notes_discussions_before
  before insert or update on public.mod_notes_discussions
  for each row execute function public.mod_notes_discussion_before();

drop trigger if exists mod_notes_comments_before on public.mod_notes_comments;
create trigger mod_notes_comments_before
  before insert or update on public.mod_notes_comments
  for each row execute function public.mod_notes_comment_before();

drop trigger if exists mod_notes_grants_before on public.mod_notes_grants;
create trigger mod_notes_grants_before
  before insert on public.mod_notes_grants
  for each row execute function public.mod_notes_grant_before();

-- ---------------------------------------------------------------------------
-- Notification emit helpers (security definer + emit flag)
-- ---------------------------------------------------------------------------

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

  -- Note author (always when not the commenter).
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

create or replace function public.mod_notes_comment_after_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.mod_notes_emit_comment_notifications(new.id);
  return new;
end;
$$;

create or replace function public.mod_notes_grant_after_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.mod_notes_emit_share_notification(
    new.note_id, new.user_id, new.invited_by
  );
  return new;
end;
$$;

create or replace function public.mod_notes_item_after_update_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.visibility = 'private'
     and new.visibility = 'workspace'
     and old.visibility is distinct from new.visibility then
    perform public.mod_notes_emit_visibility_shared(
      new.id, (select auth.uid())
    );
  end if;
  return new;
end;
$$;

drop trigger if exists mod_notes_comments_after_insert on public.mod_notes_comments;
create trigger mod_notes_comments_after_insert
  after insert on public.mod_notes_comments
  for each row execute function public.mod_notes_comment_after_insert();

drop trigger if exists mod_notes_grants_after_insert on public.mod_notes_grants;
create trigger mod_notes_grants_after_insert
  after insert on public.mod_notes_grants
  for each row execute function public.mod_notes_grant_after_insert();

drop trigger if exists mod_notes_items_after_update_notify on public.mod_notes_items;
create trigger mod_notes_items_after_update_notify
  after update of visibility on public.mod_notes_items
  for each row execute function public.mod_notes_item_after_update_notify();

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

alter table public.mod_notes_discussions enable row level security;
alter table public.mod_notes_comments enable row level security;
alter table public.mod_notes_grants enable row level security;

-- Discussions: workspace members CRUD
drop policy if exists "mod_notes_discussions: all" on public.mod_notes_discussions;
create policy "mod_notes_discussions: all"
  on public.mod_notes_discussions for all to authenticated
  using (workspace_id = any (public.mod_notes_my_workspace_ids()))
  with check (workspace_id = any (public.mod_notes_my_workspace_ids()));

drop policy if exists "mod_notes_discussions: no anon" on public.mod_notes_discussions;
create policy "mod_notes_discussions: no anon"
  on public.mod_notes_discussions as restrictive for all to authenticated
  using (not coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false));

drop policy if exists "mod_notes_discussions: no write in preview" on public.mod_notes_discussions;
create policy "mod_notes_discussions: no write in preview"
  on public.mod_notes_discussions as restrictive for insert to authenticated
  with check (
    coalesce(public.staff_member_preview_org(), public.staff_partner_preview_org()) is null
  );

drop policy if exists "mod_notes_discussions: no update in preview" on public.mod_notes_discussions;
create policy "mod_notes_discussions: no update in preview"
  on public.mod_notes_discussions as restrictive for update to authenticated
  using (
    coalesce(public.staff_member_preview_org(), public.staff_partner_preview_org()) is null
  );

drop policy if exists "mod_notes_discussions: no delete in preview" on public.mod_notes_discussions;
create policy "mod_notes_discussions: no delete in preview"
  on public.mod_notes_discussions as restrictive for delete to authenticated
  using (
    coalesce(public.staff_member_preview_org(), public.staff_partner_preview_org()) is null
  );

-- Comments: workspace read/write; delete own or staff
drop policy if exists "mod_notes_comments: select" on public.mod_notes_comments;
create policy "mod_notes_comments: select"
  on public.mod_notes_comments for select to authenticated
  using (workspace_id = any (public.mod_notes_my_workspace_ids()));

drop policy if exists "mod_notes_comments: insert" on public.mod_notes_comments;
create policy "mod_notes_comments: insert"
  on public.mod_notes_comments for insert to authenticated
  with check (
    workspace_id = any (public.mod_notes_my_workspace_ids())
    and created_by = (select auth.uid())
  );

drop policy if exists "mod_notes_comments: update" on public.mod_notes_comments;
create policy "mod_notes_comments: update"
  on public.mod_notes_comments for update to authenticated
  using (workspace_id = any (public.mod_notes_my_workspace_ids()))
  with check (workspace_id = any (public.mod_notes_my_workspace_ids()));

drop policy if exists "mod_notes_comments: delete" on public.mod_notes_comments;
create policy "mod_notes_comments: delete"
  on public.mod_notes_comments for delete to authenticated
  using (
    workspace_id = any (public.mod_notes_my_workspace_ids())
    and (
      created_by = (select auth.uid())
      or public.mod_notes_is_staff()
    )
  );

drop policy if exists "mod_notes_comments: no anon" on public.mod_notes_comments;
create policy "mod_notes_comments: no anon"
  on public.mod_notes_comments as restrictive for all to authenticated
  using (not coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false));

drop policy if exists "mod_notes_comments: no write in preview" on public.mod_notes_comments;
create policy "mod_notes_comments: no write in preview"
  on public.mod_notes_comments as restrictive for insert to authenticated
  with check (
    coalesce(public.staff_member_preview_org(), public.staff_partner_preview_org()) is null
  );

drop policy if exists "mod_notes_comments: no update in preview" on public.mod_notes_comments;
create policy "mod_notes_comments: no update in preview"
  on public.mod_notes_comments as restrictive for update to authenticated
  using (
    coalesce(public.staff_member_preview_org(), public.staff_partner_preview_org()) is null
  );

drop policy if exists "mod_notes_comments: no delete in preview" on public.mod_notes_comments;
create policy "mod_notes_comments: no delete in preview"
  on public.mod_notes_comments as restrictive for delete to authenticated
  using (
    coalesce(public.staff_member_preview_org(), public.staff_partner_preview_org()) is null
  );

-- Grants: members read; invitee read own; author/staff write
drop policy if exists "mod_notes_grants: select member" on public.mod_notes_grants;
create policy "mod_notes_grants: select member"
  on public.mod_notes_grants for select to authenticated
  using (workspace_id = any (public.mod_notes_my_workspace_ids()));

drop policy if exists "mod_notes_grants: select invitee" on public.mod_notes_grants;
create policy "mod_notes_grants: select invitee"
  on public.mod_notes_grants for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "mod_notes_grants: insert" on public.mod_notes_grants;
create policy "mod_notes_grants: insert"
  on public.mod_notes_grants for insert to authenticated
  with check (
    workspace_id = any (public.mod_notes_my_workspace_ids())
    and (
      public.mod_notes_is_staff()
      or exists (
        select 1 from public.mod_notes_items n
         where n.id = note_id and n.created_by = (select auth.uid())
      )
    )
  );

drop policy if exists "mod_notes_grants: update" on public.mod_notes_grants;
create policy "mod_notes_grants: update"
  on public.mod_notes_grants for update to authenticated
  using (
    workspace_id = any (public.mod_notes_my_workspace_ids())
    and (
      public.mod_notes_is_staff()
      or exists (
        select 1 from public.mod_notes_items n
         where n.id = note_id and n.created_by = (select auth.uid())
      )
    )
  )
  with check (
    workspace_id = any (public.mod_notes_my_workspace_ids())
    and (
      public.mod_notes_is_staff()
      or exists (
        select 1 from public.mod_notes_items n
         where n.id = note_id and n.created_by = (select auth.uid())
      )
    )
  );

drop policy if exists "mod_notes_grants: delete" on public.mod_notes_grants;
create policy "mod_notes_grants: delete"
  on public.mod_notes_grants for delete to authenticated
  using (
    workspace_id = any (public.mod_notes_my_workspace_ids())
    and (
      public.mod_notes_is_staff()
      or exists (
        select 1 from public.mod_notes_items n
         where n.id = note_id and n.created_by = (select auth.uid())
      )
    )
  );

drop policy if exists "mod_notes_grants: no anon" on public.mod_notes_grants;
create policy "mod_notes_grants: no anon"
  on public.mod_notes_grants as restrictive for all to authenticated
  using (not coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false));

drop policy if exists "mod_notes_grants: no write in preview" on public.mod_notes_grants;
create policy "mod_notes_grants: no write in preview"
  on public.mod_notes_grants as restrictive for insert to authenticated
  with check (
    coalesce(public.staff_member_preview_org(), public.staff_partner_preview_org()) is null
  );

drop policy if exists "mod_notes_grants: no update in preview" on public.mod_notes_grants;
create policy "mod_notes_grants: no update in preview"
  on public.mod_notes_grants as restrictive for update to authenticated
  using (
    coalesce(public.staff_member_preview_org(), public.staff_partner_preview_org()) is null
  );

drop policy if exists "mod_notes_grants: no delete in preview" on public.mod_notes_grants;
create policy "mod_notes_grants: no delete in preview"
  on public.mod_notes_grants as restrictive for delete to authenticated
  using (
    coalesce(public.staff_member_preview_org(), public.staff_partner_preview_org()) is null
  );