-- Teardown for `pnpm mod remove notes` (skipped with --keep-data).
drop table if exists public.mod_notes_items cascade;
