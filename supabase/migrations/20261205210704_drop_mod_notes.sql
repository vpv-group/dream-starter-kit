-- Teardown for the removed "notes" module (pnpm mod remove).
-- dream:contract removes the module's tables (removal PRs never auto-merge)
-- Teardown for `pnpm mod remove notes` (verbatim with --keep-data).
select public.mod_notifications_unregister_module('notes');

-- Drop named triggers while tables still exist, then tables (CASCADE clears
-- RLS policies that depend on helper functions), then the helpers themselves.
drop trigger if exists mod_notes_items_after_update_notify on public.mod_notes_items;
drop trigger if exists mod_notes_grants_after_insert on public.mod_notes_grants;
drop trigger if exists mod_notes_comments_after_insert on public.mod_notes_comments;
drop trigger if exists mod_notes_grants_before on public.mod_notes_grants;
drop trigger if exists mod_notes_comments_before on public.mod_notes_comments;
drop trigger if exists mod_notes_discussions_before on public.mod_notes_discussions;
drop trigger if exists mod_notes_views_before on public.mod_notes_views;

drop table if exists public.mod_notes_note_reads cascade;
drop table if exists public.mod_notes_versions cascade;
drop table if exists public.mod_notes_activity cascade;
drop table if exists public.mod_notes_views cascade;
drop table if exists public.mod_notes_grants cascade;
drop table if exists public.mod_notes_comments cascade;
drop table if exists public.mod_notes_discussions cascade;
drop table if exists public.mod_notes_share_links cascade;
drop table if exists public.mod_notes_items cascade;
drop table if exists public.mod_notes_templates cascade;
drop table if exists public.mod_notes_folders cascade;
drop table if exists public.mod_notes_workspaces cascade;
drop table if exists public.mod_notes_site cascade;

drop function if exists public.mod_notes_item_after_update_notify();
drop function if exists public.mod_notes_view_before();
drop function if exists public.mod_notes_grant_after_insert();
drop function if exists public.mod_notes_comment_after_insert();
drop function if exists public.mod_notes_emit_visibility_shared(uuid, uuid);
drop function if exists public.mod_notes_emit_share_notification(uuid, uuid, uuid);
drop function if exists public.mod_notes_emit_comment_notifications(uuid);
drop function if exists public.mod_notes_grant_before();
drop function if exists public.mod_notes_comment_before();
drop function if exists public.mod_notes_discussion_before();

drop function if exists public.mod_notes_resolve_share(text);
drop function if exists public.mod_notes_seed_sample_notes(uuid, uuid);
drop function if exists public.mod_notes_ensure_workspace(uuid);
drop function if exists public.mod_notes_lock_mode(text, text);
drop function if exists public.mod_notes_set_mode(text);
drop function if exists public.mod_notes_can_manage(uuid);
drop function if exists public.mod_notes_access_ok();
drop function if exists public.mod_notes_my_workspace_ids();
drop function if exists public.mod_notes_effective_mode();
drop function if exists public.mod_notes_mode();
drop function if exists public.mod_notes_is_staff();
drop function if exists public.mod_notes_item_before();
drop function if exists public.mod_notes_folder_before();
drop function if exists public.mod_notes_template_before();
drop function if exists public.mod_notes_view_before();
