-- Teardown for `pnpm mod remove chat` (skipped with --keep-data).
select public.kit_unregister_app_schedule('mod-chat-index-content');
drop function if exists public.mod_chat_match_content(extensions.vector, integer, double precision);
drop table if exists public.mod_chat_pending_tool_calls cascade;
drop table if exists public.mod_chat_channel_codes cascade;
drop table if exists public.mod_chat_paywall_events cascade;
drop table if exists public.mod_chat_content_chunks cascade;
drop table if exists public.mod_chat_outbound_counters cascade;
drop table if exists public.mod_chat_processed_inbound cascade;
drop table if exists public.mod_chat_channel_contacts cascade;
drop table if exists public.mod_chat_votes cascade;
drop table if exists public.mod_chat_suggestions cascade;
drop table if exists public.mod_chat_documents cascade;
drop table if exists public.mod_chat_messages cascade;
drop table if exists public.mod_chat_threads cascade;
