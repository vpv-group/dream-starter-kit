-- Notes module · initial schema (owner-scoped, canonical RLS pattern).
create table if not exists public.mod_notes_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  title text not null,
  created_at timestamptz not null default now()
);
create index if not exists mod_notes_items_user_id_idx on public.mod_notes_items (user_id);

alter table public.mod_notes_items enable row level security;

drop policy if exists "mod_notes_items: own" on public.mod_notes_items;
create policy "mod_notes_items: own"
  on public.mod_notes_items for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
