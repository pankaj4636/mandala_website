-- Row-level security (NFR-SC-04, NFR-SC-12).
--  * public (anon) reads only published/sold catalogue data, approved reviews and public settings
--  * a signed-in customer reads and changes only their own rows (customer_id)
--  * admins (JWT app_metadata.role = 'admin') can do everything
--  * all writes that touch money, stock or coupons go through server code using the
--    service role, which bypasses RLS; those functions are not callable from the browser.

alter table public.settings add column is_public boolean not null default false;

-- Enable RLS everywhere.
do $$
declare t text;
begin
  for t in
    select tablename from pg_tables where schemaname = 'public'
  loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end;
$$;

-- Admin: full access on every table.
do $$
declare t text;
begin
  for t in
    select tablename from pg_tables where schemaname = 'public'
  loop
    execute format(
      'create policy admin_all on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())',
      t
    );
  end loop;
end;
$$;

-- Helper: is this artwork visible to the public?
create or replace function public.artwork_is_public(p_artwork_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from artworks where id = p_artwork_id and status in ('published', 'sold'));
$$;

-- Catalogue: public read.
create policy public_read on public.artworks for select to anon, authenticated
  using (status in ('published', 'sold'));
create policy public_read on public.artwork_images for select to anon, authenticated
  using (public.artwork_is_public(artwork_id));
create policy public_read on public.variants for select to anon, authenticated
  using (public.artwork_is_public(artwork_id));
create policy public_read on public.series for select to anon, authenticated using (true);
create policy public_read on public.collections for select to anon, authenticated using (true);
create policy public_read on public.slug_redirects for select to anon, authenticated using (true);
create policy public_read on public.settings for select to anon, authenticated using (is_public);
create policy public_read on public.reviews for select to anon, authenticated using (approved);

-- Customers: own row only. Email and auth link are changed by the server, not the browser.
create policy own_select on public.customers for select to authenticated
  using (auth_user_id = auth.uid());
create policy own_update on public.customers for update to authenticated
  using (auth_user_id = auth.uid() and deleted_at is null)
  with check (auth_user_id = auth.uid());
revoke update on public.customers from authenticated;
grant update (name, phone) on public.customers to authenticated; -- FR-AC-09 profile edit

-- Addresses, wishlist, stock alerts: full CRUD on own rows.
create policy own_all on public.addresses for all to authenticated
  using (customer_id = public.current_customer_id())
  with check (customer_id = public.current_customer_id());
create policy own_all on public.wishlist_items for all to authenticated
  using (customer_id = public.current_customer_id())
  with check (customer_id = public.current_customer_id());
create policy own_all on public.stock_alerts for all to authenticated
  using (customer_id = public.current_customer_id())
  with check (customer_id = public.current_customer_id());

-- Orders and items: customers read their own; only the server creates or changes them.
create policy own_select on public.orders for select to authenticated
  using (customer_id = public.current_customer_id());
create policy own_select on public.order_items for select to authenticated
  using (exists (
    select 1 from public.orders o where o.id = order_id and o.customer_id = public.current_customer_id()
  ));

-- Email preferences: a customer reads and flips their own switches (FR-AC-07).
create policy own_select on public.email_subscribers for select to authenticated
  using (customer_id = public.current_customer_id());
create policy own_update on public.email_subscribers for update to authenticated
  using (customer_id = public.current_customer_id())
  with check (customer_id = public.current_customer_id());
revoke update on public.email_subscribers from authenticated;
grant update (new_artworks, offers, newsletter, consent_at, consent_source, consent_text, unsubscribed_at)
  on public.email_subscribers to authenticated;

-- Commissions: customers read their own history (FR-AC-08). Requests are created by the server.
create policy own_select on public.commissions for select to authenticated
  using (customer_id = public.current_customer_id());

-- Members-only offers are listed on the account page (FR-AC-10); codes are never listed publicly.
create policy members_read on public.offers for select to authenticated
  using (active and members_only and code is null and (ends_at is null or ends_at > now()));

-- Tables with no public/customer policy (reservations, offer_redemptions, email_campaigns,
-- email_sends) are admin + service role only.

-- Server-only functions: not callable through the public API.
revoke execute on function public.reserve_variant(uuid, uuid, integer) from public, anon, authenticated;
revoke execute on function public.release_expired_reservations() from public, anon, authenticated;
revoke execute on function public.reserve_offer_use(uuid, uuid, citext, uuid) from public, anon, authenticated;
revoke execute on function public.settle_offer_use(uuid, boolean) from public, anon, authenticated;
revoke execute on function public.next_order_number() from public, anon, authenticated;
grant execute on function public.reserve_variant(uuid, uuid, integer) to service_role;
grant execute on function public.release_expired_reservations() to service_role;
grant execute on function public.reserve_offer_use(uuid, uuid, citext, uuid) to service_role;
grant execute on function public.settle_offer_use(uuid, boolean) to service_role;
grant execute on function public.next_order_number() to service_role;

-- Commission reference images and sketches: private bucket, 5 MB images only (NFR-SC-07).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('commission-uploads', 'commission-uploads', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;
