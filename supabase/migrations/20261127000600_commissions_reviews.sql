-- Commissions (SRS §4.6) and reviews / buyer photos (SRS §4.8).

create sequence public.commission_ref_seq;

create table public.commissions (
  id uuid primary key default gen_random_uuid(),
  ref text not null unique default 'CM-' || lpad(nextval('public.commission_ref_seq')::text, 4, '0'),
  customer_id uuid references public.customers (id) on delete set null,
  status public.commission_status not null default 'new',
  name text not null,
  phone text not null check (phone ~ '^\+?[0-9]{10,15}$'),
  email citext not null,
  occasion text,
  size text,
  colours text,
  meaning text,              -- meaning or names to include
  budget_band text,
  deadline date,
  reference_artwork_id uuid references public.artworks (id) on delete set null, -- FR-CL-12 "Order in my colours"
  sketch_url text,           -- symmetry sketch pad export (FR-CM-02)
  reference_urls text[] not null default '{}' check (cardinality(reference_urls) <= 3), -- FR-CM-03
  quote_paise integer check (quote_paise > 0),
  advance_paise integer check (advance_paise >= 0),
  razorpay_payment_link_id text,
  notes text,                -- admin-only notes
  completed_at timestamptz,  -- NFR-PR-04: reference images deleted 12 months after this
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index commissions_status_idx on public.commissions (status, created_at desc);
create index commissions_customer_idx on public.commissions (customer_id);

create or replace function public.commissions_set_completed_at()
returns trigger
language plpgsql
as $$
begin
  if new.status = 'completed' and old.status <> 'completed' then
    new.completed_at := now();
  end if;
  return new;
end;
$$;

create trigger commissions_completed_at before update of status on public.commissions
  for each row execute function public.commissions_set_completed_at();

create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade, -- verified badge (FR-TR-01)
  artwork_id uuid references public.artworks (id) on delete set null,
  rating smallint not null check (rating between 1 and 5),
  text text check (length(text) <= 2000),
  photo_url text,            -- buyer photo of the artwork on their wall (FR-TR-02)
  first_name text not null,
  city text,
  approved boolean not null default false, -- admin approves before publishing
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (order_id, artwork_id)
);

create index reviews_published_idx on public.reviews (artwork_id) where approved;

create trigger commissions_updated_at before update on public.commissions
  for each row execute function public.set_updated_at();
create trigger reviews_updated_at before update on public.reviews
  for each row execute function public.set_updated_at();
