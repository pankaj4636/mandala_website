-- Customers, addresses, wishlist, stock alerts, orders, order items, reservations (SRS §7).

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique references auth.users (id) on delete set null, -- null for guests
  email citext not null unique,
  email_verified_at timestamptz,
  name text,
  phone text check (phone ~ '^\+?[0-9]{10,15}$'),
  google_linked boolean not null default false,
  referral_code text unique check (length(referral_code) >= 8),
  deleted_at timestamptz, -- FR-AC-09: deletion requested; purged within 7 days
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Returns the customers.id of the signed-in user, or null.
create or replace function public.current_customer_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select id from public.customers where auth_user_id = auth.uid() and deleted_at is null;
$$;

create table public.addresses (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers (id) on delete cascade,
  label text,                -- "Home", "Office"
  name text not null,
  phone text not null check (phone ~ '^\+?[0-9]{10,15}$'),
  line1 text not null,
  line2 text,
  city text not null,
  state text not null,
  pincode text not null check (pincode ~ '^[1-9][0-9]{5}$'),
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index addresses_customer_idx on public.addresses (customer_id);
create unique index addresses_one_default on public.addresses (customer_id) where is_default;

-- FR-AC-04: at most 5 saved addresses per customer.
create or replace function public.addresses_limit()
returns trigger
language plpgsql
as $$
begin
  if (select count(*) from public.addresses where customer_id = new.customer_id) >= 5 then
    raise exception 'A customer can save at most 5 addresses' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger addresses_limit before insert on public.addresses
  for each row execute function public.addresses_limit();

create table public.wishlist_items (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers (id) on delete cascade,
  artwork_id uuid not null references public.artworks (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (customer_id, artwork_id)
);

create table public.stock_alerts (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid references public.customers (id) on delete cascade,
  email citext,
  artwork_id uuid references public.artworks (id) on delete cascade,
  variant_id uuid references public.variants (id) on delete cascade,
  kind public.stock_alert_kind not null,
  notified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint stock_alerts_who check (customer_id is not null or email is not null),
  constraint stock_alerts_what check (artwork_id is not null or variant_id is not null)
);

create index stock_alerts_pending_idx on public.stock_alerts (variant_id, artwork_id) where notified_at is null;

-- Order numbers look like MA-2026-0001.
create sequence public.order_number_seq;

create or replace function public.next_order_number()
returns text
language sql
volatile
as $$
  select 'MA-' || to_char(now() at time zone 'Asia/Kolkata', 'YYYY') || '-' ||
         lpad(nextval('public.order_number_seq')::text, 4, '0');
$$;

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  number text not null unique default public.next_order_number(),
  customer_id uuid references public.customers (id) on delete set null,
  status public.order_status not null default 'pending_payment',
  buyer_name text not null,
  phone text not null check (phone ~ '^\+?[0-9]{10,15}$'),
  email citext not null,
  shipping_address jsonb not null,
  gift_note text check (length(gift_note) <= 500),
  subtotal_paise integer not null check (subtotal_paise >= 0),
  shipping_paise integer not null default 0 check (shipping_paise >= 0),
  discount_paise integer not null default 0 check (discount_paise >= 0),
  total_paise integer not null check (total_paise >= 0),
  offer_id uuid, -- FK added in the offers migration
  razorpay_order_id text unique,
  razorpay_payment_id text unique, -- NFR-SC-03: payments idempotent by payment id
  access_token text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), -- secures /order/[id] for guests (FR-OR-04)
  courier text,
  tracking_no text,
  paid_at timestamptz,
  shipped_at timestamptz,
  delivered_at timestamptz,
  cancelled_at timestamptz,
  refunded_at timestamptz,
  refund_paise integer check (refund_paise >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint orders_total_matches check (total_paise = subtotal_paise + shipping_paise - discount_paise),
  constraint orders_paid_has_payment check (status = 'pending_payment' or status = 'cancelled' or razorpay_payment_id is not null)
);

create index orders_customer_idx on public.orders (customer_id, created_at desc);
create index orders_status_idx on public.orders (status, created_at desc);
create index orders_email_idx on public.orders (email);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  variant_id uuid references public.variants (id) on delete set null,
  title_snapshot text not null, -- keeps history if the artwork changes later
  price_paise integer not null check (price_paise >= 0),
  discount_paise integer not null default 0 check (discount_paise >= 0),
  qty smallint not null default 1 check (qty > 0),
  coa_serial text unique, -- FR-OR-05: one certificate serial per original sold
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index order_items_order_idx on public.order_items (order_id);

-- FR-CO-03: originals are held for 15 minutes while the buyer pays.
-- One row per variant at most; expired rows are cleared by reserve_variant() and the cron job.
create table public.reservations (
  id uuid primary key default gen_random_uuid(),
  variant_id uuid not null unique references public.variants (id) on delete cascade,
  order_id uuid not null references public.orders (id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index reservations_expiry_idx on public.reservations (expires_at);

-- Atomically reserve a variant. Returns true on success, false if someone else holds it
-- or it is out of stock. Two buyers racing for the same original: exactly one wins
-- (acceptance criterion §10.2) because of the unique index on variant_id.
create or replace function public.reserve_variant(p_variant_id uuid, p_order_id uuid, p_minutes integer default 15)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_stock integer;
begin
  select stock into v_stock from public.variants where id = p_variant_id for update;
  if v_stock is null or v_stock < 1 then
    return false;
  end if;

  delete from public.reservations where variant_id = p_variant_id and expires_at <= now();

  insert into public.reservations (variant_id, order_id, expires_at)
  values (p_variant_id, p_order_id, now() + make_interval(mins => p_minutes))
  on conflict (variant_id) do nothing;

  return exists (
    select 1 from public.reservations where variant_id = p_variant_id and order_id = p_order_id
  );
end;
$$;

-- Called by the 5-minute cron (SRS §6.1). Returns the number of holds released.
create or replace function public.release_expired_reservations()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  n integer;
begin
  delete from public.reservations where expires_at <= now();
  get diagnostics n = row_count;
  return n;
end;
$$;

do $$
declare t text;
begin
  foreach t in array array['customers', 'addresses', 'wishlist_items', 'stock_alerts', 'orders', 'order_items', 'reservations']
  loop
    execute format('create trigger %I_updated_at before update on public.%I for each row execute function public.set_updated_at()', t, t);
  end loop;
end;
$$;
