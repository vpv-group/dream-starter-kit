-- AI Chat · the daily outbound quota is claimed in one statement.
--
-- The channel handler used to read the day's counter, compare, and write it
-- back after replying, so parallel messages could all pass the check. This
-- function takes one slot with a single insert-or-increment and says whether
-- it fit under the limit. Security invoker: only the service role (which
-- bypasses RLS) can touch mod_chat_outbound_counters, which has no policies.

create or replace function public.mod_chat_claim_outbound(
  _sender text,
  _day date,
  _limit integer
)
returns boolean
language sql
security invoker
set search_path = ''
as $$
  with claimed as (
    insert into public.mod_chat_outbound_counters as c (sender, day, count)
    values (_sender, _day, 1)
    on conflict (sender, day)
    do update set count = c.count + 1
    where c.count < _limit
    returning 1
  )
  select exists (select 1 from claimed);
$$;
