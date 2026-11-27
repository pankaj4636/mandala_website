-- What the public storefront may know about offers (FR-OF-09): live automatic offers that the artist
-- chose to badge. Codes, usage limits, personal and members-only offers are never exposed here.
create view public.public_offers as
  select id, name, kind, value, buy_n, max_discount_paise, min_order_paise, scope, scope_ids,
         include_originals, first_order_only, starts_at, ends_at
  from public.offers
  where active
    and code is null
    and customer_id is null
    and not members_only
    and show_badge
    and (ends_at is null or ends_at > now());

grant select on public.public_offers to anon, authenticated;
