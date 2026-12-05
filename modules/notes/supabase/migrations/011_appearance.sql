-- dream:expand Per-page Appearance & layout prefs (font, density, width, TOC).

alter table public.mod_notes_items
  add column if not exists appearance jsonb not null default '{}'::jsonb;

comment on column public.mod_notes_items.appearance is
  'Page chrome prefs: { font, smallText, fullWidth, showToc }.';
