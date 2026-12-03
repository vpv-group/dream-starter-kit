-- Teardown for `pnpm mod remove dashboard` (skipped with --keep-data).
drop table if exists public.mod_dashboard_defaults cascade;
drop table if exists public.mod_dashboard_layouts cascade;
