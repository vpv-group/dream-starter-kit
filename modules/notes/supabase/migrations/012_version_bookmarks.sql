-- dream:expand Version history bookmarks + lock flag for protected snapshots.

alter table public.mod_notes_versions
  add column if not exists bookmarked boolean not null default false,
  add column if not exists locked boolean not null default false;

comment on column public.mod_notes_versions.bookmarked is
  'User-bookmarked snapshot shown when grouping by Bookmarks.';
comment on column public.mod_notes_versions.locked is
  'Protected snapshot (UI lock affordance; restore still allowed for editors).';

-- Broader activity kinds for version-detail timelines.
alter table public.mod_notes_activity
  drop constraint if exists mod_notes_activity_kind_check;

alter table public.mod_notes_activity
  add constraint mod_notes_activity_kind_check
  check (kind in (
    'created',
    'viewed',
    'edited',
    'commented',
    'replied',
    'reacted',
    'restored'
  ));
