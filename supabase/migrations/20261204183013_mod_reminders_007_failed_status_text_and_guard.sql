-- Reminders 1.4 · failed status, optional text, and a narrower update path.
--
-- * 'failed': a reminder that still can't be delivered after its last attempt
--   used to stay 'processing' for good. The claim now closes those out, and
--   the processor does it right after the last failed attempt.
-- * title/body: optional text for the notification; empty keeps the generic
--   "Reminder" wording.
-- * Members may reschedule a pending reminder (due_at, channel, text) or
--   cancel it. They can no longer touch status, attempts or claimed_at, so a
--   client can't reset a reminder the cron already handled. Module SQL can't
--   REVOKE column grants, so a trigger enforces the column list.
--
-- Reattach-friendly (if not exists / drop-then-create / or replace).

alter table public.mod_reminders
  add column if not exists title text,
  add column if not exists body text;

alter table public.mod_reminders drop constraint if exists mod_reminders_title_length;
alter table public.mod_reminders
  add constraint mod_reminders_title_length
  check (title is null or char_length(title) <= 120);
alter table public.mod_reminders drop constraint if exists mod_reminders_body_length;
alter table public.mod_reminders
  add constraint mod_reminders_body_length
  check (body is null or char_length(body) <= 500);

alter table public.mod_reminders drop constraint if exists mod_reminders_status_check;
alter table public.mod_reminders
  add constraint mod_reminders_status_check
  check (status in ('pending', 'processing', 'sent', 'canceled', 'failed'));

-- Per-action policies replace the single `for all` one.
drop policy if exists "mod_reminders: own" on public.mod_reminders;
drop policy if exists "ext_reminders: own" on public.mod_reminders;
drop policy if exists "mod_reminders: select own" on public.mod_reminders;
drop policy if exists "mod_reminders: insert own" on public.mod_reminders;
drop policy if exists "mod_reminders: update own pending" on public.mod_reminders;
drop policy if exists "mod_reminders: delete own" on public.mod_reminders;

create policy "mod_reminders: select own"
  on public.mod_reminders for select to authenticated
  using (user_id = (select auth.uid()));

create policy "mod_reminders: insert own"
  on public.mod_reminders for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and status = 'pending'
    and attempts = 0
    and claimed_at is null
  );

create policy "mod_reminders: update own pending"
  on public.mod_reminders for update to authenticated
  using (user_id = (select auth.uid()) and status = 'pending')
  with check (user_id = (select auth.uid()));

create policy "mod_reminders: delete own"
  on public.mod_reminders for delete to authenticated
  using (user_id = (select auth.uid()));

-- Signed-in clients may change only due_at/channel/title/body, and move a
-- pending reminder to 'canceled'. The cron (service role) and migrations
-- (no JWT) are unrestricted.
create or replace function public.mod_reminders_guard_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if coalesce((select auth.role()), '') not in ('authenticated', 'anon') then
    return new;
  end if;
  if new.id is distinct from old.id
     or new.user_id is distinct from old.user_id
     or new.attempts is distinct from old.attempts
     or new.claimed_at is distinct from old.claimed_at
     or new.created_at is distinct from old.created_at then
    raise exception 'mod_reminders: only due_at, channel, title and body can be edited'
      using errcode = '42501';
  end if;
  if new.status is distinct from old.status
     and not (old.status = 'pending' and new.status = 'canceled') then
    raise exception 'mod_reminders: a reminder can only be canceled while pending'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists mod_reminders_guard_update on public.mod_reminders;
create trigger mod_reminders_guard_update
  before update on public.mod_reminders
  for each row execute function public.mod_reminders_guard_update();

-- Same claim as 003, plus: a stale claim that has used all 5 attempts is
-- closed out as 'failed' instead of lingering in 'processing'.
create or replace function public.mod_reminders_claim(
  _limit integer default 100,
  _stale_after interval default interval '10 minutes'
)
returns table (id uuid, user_id uuid, channel text, attempts integer)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce((select auth.role()), '') in ('authenticated', 'anon') then
    raise exception 'mod_reminders_claim: not allowed' using errcode = '42501';
  end if;

  update public.mod_reminders r
     set status = 'failed'
   where r.status = 'processing'
     and r.attempts >= 5
     and r.claimed_at < now() - _stale_after;

  return query
    update public.mod_reminders r
       set status = 'processing',
           claimed_at = now(),
           attempts = r.attempts + 1
     where r.id in (
       select c.id
       from public.mod_reminders c
       where (c.status = 'pending' and c.due_at <= now())
          or (c.status = 'processing'
              and c.claimed_at < now() - _stale_after
              and c.attempts < 5)
       order by c.due_at
       for update skip locked
       limit least(greatest(coalesce(_limit, 100), 1), 1000)
     )
    returning r.id, r.user_id, r.channel, r.attempts;
end;
$$;
