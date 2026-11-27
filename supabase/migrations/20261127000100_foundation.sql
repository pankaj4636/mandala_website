-- Foundation: extensions, shared helpers and enum types used across the schema.
-- Conventions (SRS §7): every table has id uuid, created_at, updated_at; money is integer paise.

create extension if not exists citext;

-- Keep updated_at current on every UPDATE.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Role helpers read the JWT claims Supabase Auth issues. Admins carry app_metadata.role = 'admin'.
create or replace function public.is_admin()
returns boolean
language sql
stable
as $$
  select coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin', false);
$$;

create type public.artwork_type as enum ('original', 'print_only');
create type public.artwork_status as enum ('draft', 'published', 'sold', 'archived');
create type public.image_kind as enum ('main', 'detail', 'lifestyle', 'wall_preview');
create type public.size_band as enum ('S', 'M', 'L');
create type public.collection_kind as enum ('gift', 'theme');
create type public.order_status as enum (
  'pending_payment', 'paid', 'packed', 'shipped', 'delivered', 'cancelled', 'refunded'
);
create type public.offer_kind as enum ('percent', 'flat', 'free_shipping', 'buy_n');
create type public.offer_scope as enum ('all', 'prints', 'originals', 'artworks', 'series', 'collection');
create type public.redemption_status as enum ('reserved', 'used', 'released');
create type public.stock_alert_kind as enum ('back_in_stock', 'similar');
create type public.campaign_kind as enum (
  'new_artwork', 'offer', 'newsletter', 'welcome', 'abandoned_cart', 'stock_alert'
);
create type public.campaign_status as enum ('scheduled', 'sending', 'sent', 'cancelled');
create type public.send_status as enum (
  'queued', 'sent', 'delivered', 'bounced', 'complained', 'opened', 'clicked'
);
create type public.commission_status as enum (
  'new', 'quoted', 'advance_paid', 'in_progress', 'sketch_approved', 'completed', 'declined'
);
