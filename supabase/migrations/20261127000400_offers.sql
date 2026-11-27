-- Offers and coupons (SRS §4.12, §7): codes, automatic offers, welcome, personal and referral codes.

create table public.offers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  code citext unique check (code is null or length(code) >= 4), -- null = automatic offer (FR-OF-02)
  kind public.offer_kind not null,
  value integer not null default 0 check (value >= 0),   -- percent (0–100), flat paise, or percent for buy_n
  buy_n smallint check (buy_n is null or buy_n >= 2),     -- "buy N prints, get X% off" (FR-OF-01)
  max_discount_paise integer check (max_discount_paise > 0),
  min_order_paise integer not null default 0 check (min_order_paise >= 0),
  scope public.offer_scope not null default 'all',
  scope_ids uuid[] not null default '{}',
  include_originals boolean not null default false, -- FR-OF-05: originals excluded unless ticked
  first_order_only boolean not null default false,
  members_only boolean not null default false,
  starts_at timestamptz,
  ends_at timestamptz,
  max_uses integer check (max_uses > 0),
  per_customer_limit integer check (per_customer_limit > 0),
  customer_id uuid references public.customers (id) on delete cascade, -- personal single-customer codes
  show_badge boolean not null default true,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint offers_percent_range check (kind not in ('percent', 'buy_n') or value between 1 and 100),
  constraint offers_flat_value check (kind <> 'flat' or value > 0),
  constraint offers_buy_n check ((kind = 'buy_n') = (buy_n is not null)),
  constraint offers_dates check (ends_at is null or starts_at is null or ends_at > starts_at),
  constraint offers_scope_ids check (scope in ('all', 'prints', 'originals') or cardinality(scope_ids) > 0)
);

create index offers_active_auto_idx on public.offers (active) where code is null;

alter table public.orders
  add constraint orders_offer_fk foreign key (offer_id) references public.offers (id) on delete set null;

create table public.offer_redemptions (
  id uuid primary key default gen_random_uuid(),
  offer_id uuid not null references public.offers (id) on delete cascade,
  order_id uuid not null unique references public.orders (id) on delete cascade, -- FR-OF-06: one discount per order
  customer_id uuid references public.customers (id) on delete set null,
  email citext not null,
  status public.redemption_status not null default 'reserved',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index offer_redemptions_offer_idx on public.offer_redemptions (offer_id, status);
create index offer_redemptions_email_idx on public.offer_redemptions (offer_id, email);

-- FR-OF-07: hold a use of an offer while the buyer pays. Locks the offer row so two
-- buyers paying at the same moment cannot both take the last use (§10.2).
-- Returns null on success, otherwise a reason code the app maps to FR-OF-08 messages.
create or replace function public.reserve_offer_use(
  p_offer_id uuid, p_order_id uuid, p_email citext, p_customer_id uuid default null
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  o public.offers;
  used_total integer;
  used_by_customer integer;
begin
  select * into o from public.offers where id = p_offer_id for update;
  if not found or not o.active then return 'not_found'; end if;
  if o.starts_at is not null and now() < o.starts_at then return 'not_started'; end if;
  if o.ends_at is not null and now() >= o.ends_at then return 'expired'; end if;
  if o.customer_id is not null and o.customer_id is distinct from p_customer_id then return 'not_yours'; end if;
  if o.members_only and p_customer_id is null then return 'members_only'; end if;

  if o.first_order_only and exists (
    select 1 from public.orders
    where email = p_email and status not in ('pending_payment', 'cancelled') and id <> p_order_id
  ) then
    return 'first_order_only';
  end if;

  select count(*) into used_total
    from public.offer_redemptions where offer_id = o.id and status in ('reserved', 'used');
  if o.max_uses is not null and used_total >= o.max_uses then return 'used_up'; end if;

  select count(*) into used_by_customer
    from public.offer_redemptions
    where offer_id = o.id and status in ('reserved', 'used') and email = p_email;
  if o.per_customer_limit is not null and used_by_customer >= o.per_customer_limit then
    return 'already_used';
  end if;

  insert into public.offer_redemptions (offer_id, order_id, customer_id, email)
  values (o.id, p_order_id, p_customer_id, p_email)
  on conflict (order_id) do update
    set offer_id = excluded.offer_id, status = 'reserved', updated_at = now();
  return null;
end;
$$;

-- Payment captured → count the use. Payment failed or reservation timed out → release it.
create or replace function public.settle_offer_use(p_order_id uuid, p_paid boolean)
returns void
language sql
security definer
set search_path = public
as $$
  update public.offer_redemptions
    set status = case when p_paid then 'used'::public.redemption_status else 'released'::public.redemption_status end
    where order_id = p_order_id and status = 'reserved';
$$;

create trigger offers_updated_at before update on public.offers
  for each row execute function public.set_updated_at();
create trigger offer_redemptions_updated_at before update on public.offer_redemptions
  for each row execute function public.set_updated_at();
