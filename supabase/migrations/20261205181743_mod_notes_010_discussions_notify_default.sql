-- dream:expand Default page notify to replies/@mentions; split note_reads write
-- policies so SELECT is not covered by a second permissive policy (advisor).

alter table public.mod_notes_items
  alter column notify_level set default 'mentions';

drop policy if exists "mod_notes_note_reads: write own" on public.mod_notes_note_reads;

create policy "mod_notes_note_reads: insert own"
  on public.mod_notes_note_reads for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy "mod_notes_note_reads: update own"
  on public.mod_notes_note_reads for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "mod_notes_note_reads: delete own"
  on public.mod_notes_note_reads for delete to authenticated
  using (user_id = (select auth.uid()));
