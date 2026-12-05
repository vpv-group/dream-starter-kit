-- dream:expand Seed Gallery + Table tabs for workspaces that only got the
-- earlier List/Feed/Timeline/Calendar starter set. Idempotent (name+layout).
-- Board / Chart / Dashboard stay in the layout CHECK for forward-compat but
-- are not seeded (archived Notion HTML layouts only).

insert into public.mod_notes_views (workspace_id, name, icon, layout, position)
select w.id, s.name, s.icon, s.layout, s.position
  from public.mod_notes_workspaces w
  cross join (
    values
      ('Gallery', 'gallery', 'gallery', 5),
      ('Table', 'table', 'table', 6)
  ) as s(name, icon, layout, position)
 where not exists (
   select 1 from public.mod_notes_views v
    where v.workspace_id = w.id and v.name = s.name and v.layout = s.layout
 );
