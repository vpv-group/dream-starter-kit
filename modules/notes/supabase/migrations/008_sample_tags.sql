-- dream:expand Seed sample tags on demo notes for the Tags property picker.

update public.mod_notes_items
set tags = array['getting-started', 'walkthrough']
where title = 'Welcome to Notes'
  and tags = '{}'::text[];

update public.mod_notes_items
set tags = array['product', 'principles']
where title = 'Product principles'
  and tags = '{}'::text[];

update public.mod_notes_items
set tags = array['planning', 'sprint']
where title = 'Sprint planning template'
  and tags = '{}'::text[];

update public.mod_notes_items
set tags = array['launch', 'checklist']
where title = 'Launch checklist'
  and tags = '{}'::text[];

update public.mod_notes_items
set tags = array['design', 'onboarding']
where title = 'Design review: onboarding'
  and tags = '{}'::text[];

update public.mod_notes_items
set tags = array['research', 'walkthrough']
where title = 'Research: competitor walkthrough'
  and tags = '{}'::text[];

update public.mod_notes_items
set tags = array['meeting', 'agenda']
where title = 'Team sync agenda'
  and tags = '{}'::text[];

update public.mod_notes_items
set tags = array['bugs', 'triage']
where title = 'Bug triage notes'
  and tags = '{}'::text[];

update public.mod_notes_items
set tags = array['content', 'calendar']
where title = 'Content calendar draft'
  and tags = '{}'::text[];

update public.mod_notes_items
set tags = array['ops', 'incident']
where title = 'Incident retrospect outline'
  and tags = '{}'::text[];
