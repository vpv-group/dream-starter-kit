-- Billing 2.8 · a workspace's plan outlives the member who bought it.
--
-- user_id was `not null references profiles on delete cascade`, so when the
-- buyer of a WORKSPACE plan deleted their account the purchase row went with
-- it and the workspace lost its plan; later provider events then failed on
-- the foreign key and were retried forever.
--
--   * user_id becomes nullable and its FK `on delete set null`.
--   * A PERSONAL row (no org_id) still disappears with its owner: the update
--     the FK action makes fires a trigger that deletes it.
--   * mod_billing_apply_subscription() stores a workspace purchase whose buyer
--     is gone with a null user_id instead of failing on the foreign key.
--
-- Expand-compatible: the previous release's code only ever reads user_id and
-- writes a real one. Reattach-friendly.

alter table public.mod_billing_subscriptions
  alter column user_id drop not null;

alter table public.mod_billing_subscriptions
  drop constraint if exists mod_billing_subscriptions_user_id_fkey;
alter table public.mod_billing_subscriptions
  add constraint mod_billing_subscriptions_user_id_fkey
  foreign key (user_id) references public.profiles (id) on delete set null;

create or replace function public.mod_billing_drop_ownerless_purchase()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.mod_billing_subscriptions where id = old.id;
  return null;
end;
$$;

drop trigger if exists mod_billing_subscriptions_ownerless
  on public.mod_billing_subscriptions;
create trigger mod_billing_subscriptions_ownerless
  after update of user_id on public.mod_billing_subscriptions
  for each row
  when (new.user_id is null and new.org_id is null)
  execute function public.mod_billing_drop_ownerless_purchase();

-- 006's function; only the user_id handling changes. A workspace purchase
-- keeps a buyer who still has a profile, otherwise none.
create or replace function public.mod_billing_apply_subscription(
  _row jsonb,
  _event_at timestamptz
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  _applied boolean;
  _provider text := coalesce(_row ->> 'provider', 'stripe');
  _org uuid := (_row ->> 'org_id')::uuid;
  _user uuid := (_row ->> 'user_id')::uuid;
begin
  if coalesce((select auth.role()), '') in ('authenticated', 'anon') then
    raise exception 'mod_billing_apply_subscription: not allowed' using errcode = '42501';
  end if;
  if _org is not null
     and not exists (select 1 from public.profiles p where p.id = _user) then
    _user := null;
  end if;
  if _row ->> 'price_id' is not null then
    insert into public.mod_billing_prices (id, active, provider)
    values (_row ->> 'price_id', true, _provider)
    on conflict (id) do nothing;
  end if;
  insert into public.mod_billing_subscriptions as s (
    id, user_id, price_id, status, quantity, cancel_at_period_end,
    current_period_end, stripe_event_at, provider_event_at, updated_at,
    provider, kind, plan_id, entitlement, store, environment,
    org_id, granted_by, note
  )
  values (
    _row ->> 'id',
    _user,
    _row ->> 'price_id',
    _row ->> 'status',
    (_row ->> 'quantity')::integer,
    coalesce((_row ->> 'cancel_at_period_end')::boolean, false),
    (_row ->> 'current_period_end')::timestamptz,
    case when _provider = 'stripe' then _event_at end,
    _event_at,
    now(),
    _provider,
    coalesce(_row ->> 'kind', 'subscription'),
    _row ->> 'plan_id',
    coalesce(_row ->> 'entitlement', 'premium'),
    coalesce(_row ->> 'store', 'web'),
    _row ->> 'environment',
    _org,
    (_row ->> 'granted_by')::uuid,
    _row ->> 'note'
  )
  on conflict (id) do update
    set user_id = excluded.user_id,
        price_id = excluded.price_id,
        status = excluded.status,
        quantity = excluded.quantity,
        cancel_at_period_end = excluded.cancel_at_period_end,
        current_period_end = excluded.current_period_end,
        stripe_event_at = excluded.stripe_event_at,
        provider_event_at = excluded.provider_event_at,
        provider = excluded.provider,
        kind = excluded.kind,
        plan_id = coalesce(excluded.plan_id, s.plan_id),
        entitlement = excluded.entitlement,
        store = excluded.store,
        environment = coalesce(excluded.environment, s.environment),
        org_id = coalesce(excluded.org_id, s.org_id),
        granted_by = coalesce(excluded.granted_by, s.granted_by),
        note = coalesce(excluded.note, s.note),
        updated_at = now()
    where coalesce(s.provider_event_at, s.stripe_event_at) is null
       or excluded.provider_event_at is null
       or excluded.provider_event_at >= coalesce(s.provider_event_at, s.stripe_event_at)
  returning true into _applied;
  return coalesce(_applied, false);
end;
$$;
