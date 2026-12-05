-- dream:expand One-time fictional sample notes for empty workspaces.
-- Titles and body copy are invented kit demos — never sourced from a user's
-- Notion HTML export or other uploaded examples.

alter table public.mod_notes_workspaces
  add column if not exists sample_notes_seeded boolean not null default false;

create or replace function public.mod_notes_seed_sample_notes(
  _workspace_id uuid,
  _created_by uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  _folder_getting_started uuid;
  _folder_playbooks uuid;
begin
  -- Reachable over PostgREST; require a session (migrations use postgres/service_role).
  if (select auth.uid()) is null
     and coalesce((select auth.role()), '') not in (
       'service_role', 'postgres', 'supabase_admin'
     ) then
    raise exception 'mod_notes_seed_sample_notes: signed in only'
      using errcode = '42501';
  end if;

  if _workspace_id is null or _created_by is null then
    return;
  end if;

  if not exists (select 1 from public.profiles p where p.id = _created_by) then
    return;
  end if;

  if exists (
    select 1 from public.mod_notes_items i where i.workspace_id = _workspace_id
  ) then
    return;
  end if;

  insert into public.mod_notes_folders (workspace_id, name, created_by)
  values (_workspace_id, 'Getting started', _created_by)
  returning id into _folder_getting_started;

  insert into public.mod_notes_folders (workspace_id, name, created_by)
  values (_workspace_id, 'Playbooks', _created_by)
  returning id into _folder_playbooks;

  insert into public.mod_notes_items (
    workspace_id, folder_id, created_by, title, icon, visibility,
    status, priority, start_at, due_at, content
  ) values
  (
    _workspace_id, _folder_getting_started, _created_by,
    'Welcome to Notes', '👋', 'workspace',
    'done', 'none',
    now() - interval '14 days', now() - interval '13 days',
    jsonb_build_array(
      jsonb_build_object(
        'type', 'p',
        'children', jsonb_build_array(jsonb_build_object(
          'text',
          'Sample note for the Notes module demo. Capture ideas, plans, and meeting write-ups here.'
        ))
      ),
      jsonb_build_object(
        'type', 'p',
        'children', jsonb_build_array(jsonb_build_object(
          'text',
          'Switch List, Feed, Timeline, Calendar, Gallery, and Table views from the library tabs.'
        ))
      )
    )
  ),
  (
    _workspace_id, _folder_getting_started, _created_by,
    'Product principles', '🧭', 'workspace',
    'in_progress', 'medium',
    now() - interval '7 days', now() + interval '21 days',
    jsonb_build_array(
      jsonb_build_object(
        'type', 'p',
        'children', jsonb_build_array(jsonb_build_object(
          'text', 'Keep the first viewport focused. Prefer clarity over cleverness.'
        ))
      ),
      jsonb_build_object(
        'type', 'p',
        'children', jsonb_build_array(jsonb_build_object(
          'text', 'Ship the smallest useful version, then iterate with feedback.'
        ))
      )
    )
  ),
  (
    _workspace_id, _folder_playbooks, _created_by,
    'Sprint planning template', '📋', 'workspace',
    'not_started', 'low',
    now() + interval '2 days', now() + interval '3 days',
    jsonb_build_array(
      jsonb_build_object(
        'type', 'p',
        'children', jsonb_build_array(jsonb_build_object(
          'text', 'Goal for the sprint:'
        ))
      ),
      jsonb_build_object(
        'type', 'p',
        'children', jsonb_build_array(jsonb_build_object(
          'text', 'Candidates:'
        ))
      ),
      jsonb_build_object(
        'type', 'p',
        'children', jsonb_build_array(jsonb_build_object(
          'text', 'Risks and dependencies:'
        ))
      )
    )
  ),
  (
    _workspace_id, _folder_playbooks, _created_by,
    'Launch checklist', '🚀', 'workspace',
    'in_progress', 'high',
    now() - interval '1 day', now() + interval '5 days',
    jsonb_build_array(
      jsonb_build_object(
        'type', 'p',
        'children', jsonb_build_array(jsonb_build_object(
          'text', 'Confirm env vars, migrations, and smoke tests before announcing.'
        ))
      ),
      jsonb_build_object(
        'type', 'p',
        'children', jsonb_build_array(jsonb_build_object(
          'text', 'Write the changelog and support macros the same day.'
        ))
      )
    )
  ),
  (
    _workspace_id, null, _created_by,
    'Design review: onboarding', '🎨', 'workspace',
    'done', 'medium',
    now() - interval '10 days', now() - interval '9 days',
    jsonb_build_array(
      jsonb_build_object(
        'type', 'p',
        'children', jsonb_build_array(jsonb_build_object(
          'text', 'Reviewed empty states, first-run tips, and the invite path.'
        ))
      ),
      jsonb_build_object(
        'type', 'p',
        'children', jsonb_build_array(jsonb_build_object(
          'text', 'Follow-up: tighten copy on the success screen.'
        ))
      )
    )
  ),
  (
    _workspace_id, null, _created_by,
    'Research: competitor walkthrough', '🔍', 'workspace',
    'not_started', 'medium',
    now() + interval '4 days', now() + interval '11 days',
    jsonb_build_array(
      jsonb_build_object(
        'type', 'p',
        'children', jsonb_build_array(jsonb_build_object(
          'text', 'Capture what works in navigation, search, and sharing flows.'
        ))
      ),
      jsonb_build_object(
        'type', 'p',
        'children', jsonb_build_array(jsonb_build_object(
          'text', 'Note gaps we can close without copying their layout.'
        ))
      )
    )
  ),
  (
    _workspace_id, null, _created_by,
    'Team sync agenda', '🗓️', 'workspace',
    'in_progress', 'low',
    date_trunc('week', now()) + interval '2 days',
    date_trunc('week', now()) + interval '2 days' + interval '1 hour',
    jsonb_build_array(
      jsonb_build_object(
        'type', 'p',
        'children', jsonb_build_array(jsonb_build_object(
          'text', 'Wins since last sync'
        ))
      ),
      jsonb_build_object(
        'type', 'p',
        'children', jsonb_build_array(jsonb_build_object(
          'text', 'Blockers'
        ))
      ),
      jsonb_build_object(
        'type', 'p',
        'children', jsonb_build_array(jsonb_build_object(
          'text', 'Decisions needed today'
        ))
      )
    )
  ),
  (
    _workspace_id, null, _created_by,
    'Bug triage notes', '🐛', 'workspace',
    'in_progress', 'urgent',
    now() - interval '2 hours', now() + interval '1 day',
    jsonb_build_array(
      jsonb_build_object(
        'type', 'p',
        'children', jsonb_build_array(jsonb_build_object(
          'text', 'Group by severity. Reproduce before assigning.'
        ))
      ),
      jsonb_build_object(
        'type', 'p',
        'children', jsonb_build_array(jsonb_build_object(
          'text', 'Keep customer-facing issues at the top of the queue.'
        ))
      )
    )
  ),
  (
    _workspace_id, null, _created_by,
    'Content calendar draft', '📰', 'workspace',
    'no_status', 'none',
    now() + interval '7 days', now() + interval '30 days',
    jsonb_build_array(
      jsonb_build_object(
        'type', 'p',
        'children', jsonb_build_array(jsonb_build_object(
          'text', 'Week 1: announce the feature. Week 2: deep-dive tutorial.'
        ))
      ),
      jsonb_build_object(
        'type', 'p',
        'children', jsonb_build_array(jsonb_build_object(
          'text', 'Week 3: customer story. Week 4: roadmap teaser.'
        ))
      )
    )
  ),
  (
    _workspace_id, _folder_playbooks, _created_by,
    'Incident retrospect outline', '🛠️', 'workspace',
    'canceled', 'high',
    now() - interval '20 days', now() - interval '19 days',
    jsonb_build_array(
      jsonb_build_object(
        'type', 'p',
        'children', jsonb_build_array(jsonb_build_object(
          'text', 'What happened, what we learned, and what we will change.'
        ))
      ),
      jsonb_build_object(
        'type', 'p',
        'children', jsonb_build_array(jsonb_build_object(
          'text', 'Sample only — replace with a real incident when needed.'
        ))
      )
    )
  );
end;
$$;

-- Seed once when a workspace is first ensured for a signed-in user.
create or replace function public.mod_notes_ensure_workspace(_org uuid default null)
returns public.mod_notes_workspaces
language plpgsql
security definer
set search_path = ''
as $$
declare
  _uid uuid := (select auth.uid());
  _mode text := public.mod_notes_effective_mode();
  ws public.mod_notes_workspaces;
  org uuid;
  preview uuid;
begin
  if _uid is null
     or coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) then
    raise exception 'mod_notes_ensure_workspace: signed in only' using errcode = '42501';
  end if;

  preview := coalesce(
    public.staff_member_preview_org(),
    public.staff_partner_preview_org());

  if preview is not null then
    select * into ws from public.mod_notes_workspaces w
     where w.kind = 'company' and w.org_id = preview;
    return ws;
  end if;

  if _mode = 'individual' then
    select * into ws from public.mod_notes_workspaces w
     where w.kind = 'personal' and w.owner_id = _uid;
    if ws.id is null and public.mod_notes_is_staff() is not null then
      insert into public.mod_notes_workspaces (kind, owner_id, name)
      values ('personal', _uid, 'Personal')
      on conflict (owner_id) where kind = 'personal' do nothing;
      select * into ws from public.mod_notes_workspaces w
       where w.kind = 'personal' and w.owner_id = _uid;
    elsif ws.id is null then
      insert into public.mod_notes_workspaces (kind, owner_id, name)
      values ('personal', _uid, 'Personal')
      on conflict (owner_id) where kind = 'personal' do nothing;
      select * into ws from public.mod_notes_workspaces w
       where w.kind = 'personal' and w.owner_id = _uid;
    end if;
  elsif _mode = 'workspace' then
    select * into ws from public.mod_notes_workspaces w where w.kind = 'site';
    if ws.id is null then
      insert into public.mod_notes_workspaces (kind, name)
      values ('site', 'Team')
      on conflict (kind) where kind = 'site' do nothing;
      select * into ws from public.mod_notes_workspaces w where w.kind = 'site';
    end if;
  else
    org := coalesce(
      _org,
      (select p.last_org_id from public.profiles p where p.id = _uid));
    if org is null
       or not exists (
         select 1 from public.memberships m
          where m.org_id = org and m.user_id = _uid
       ) and not public.mod_notes_is_staff() then
      return ws;
    end if;
    if public.mod_notes_is_staff() is false
       and not exists (
         select 1 from public.memberships m
          where m.org_id = org and m.user_id = _uid
       ) then
      return ws;
    end if;

    select * into ws from public.mod_notes_workspaces w
     where w.kind = 'company' and w.org_id = org;
    if ws.id is null then
      insert into public.mod_notes_workspaces (kind, org_id, name)
      select 'company', o.id, left(o.name, 120)
        from public.organizations o where o.id = org
      on conflict (org_id) where kind = 'company' do nothing;
      select * into ws from public.mod_notes_workspaces w
       where w.kind = 'company' and w.org_id = org;
    end if;
  end if;

  if ws.id is not null and ws.sample_notes_seeded is false then
    perform public.mod_notes_seed_sample_notes(ws.id, _uid);
    update public.mod_notes_workspaces
       set sample_notes_seeded = true
     where id = ws.id;
    ws.sample_notes_seeded := true;
  end if;

  return ws;
end;
$$;

-- Backfill empty workspaces that already exist (uses owner, else any staff).
do $$
declare
  r record;
  author uuid;
begin
  for r in
    select w.id, w.owner_id
      from public.mod_notes_workspaces w
     where w.sample_notes_seeded is false
  loop
    author := coalesce(
      r.owner_id,
      (select p.id from public.profiles p where p.is_staff order by p.created_at nulls last limit 1)
    );
    if author is null then
      continue;
    end if;
    perform public.mod_notes_seed_sample_notes(r.id, author);
    update public.mod_notes_workspaces
       set sample_notes_seeded = true
     where id = r.id;
  end loop;
end $$;
