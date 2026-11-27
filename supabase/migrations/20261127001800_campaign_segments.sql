-- Offer campaigns to a segment (FR-EM-10). The audience is still opted in, verified and unsuppressed; the
-- segment only narrows it. Unknown segment text matches nobody, so a typo can never email everyone.
create or replace function public.campaign_pending_recipients(p_campaign uuid, p_limit integer)
returns table (subscriber_id uuid, email text)
language sql
security definer
set search_path = public
as $$
  select a.subscriber_id, a.email::text
  from public.email_campaigns c
  join public.email_audience a on (
       (c.kind = 'new_artwork' and a.new_artworks)
    or (c.kind = 'offer' and a.offers)
    or (c.kind = 'newsletter' and a.newsletter))
  where c.id = p_campaign
    and (
         c.segment = 'all_opted_in'
      or (c.segment = 'past_buyers' and exists (
            select 1 from public.orders o
            where o.email = a.email and o.status in ('paid', 'packed', 'shipped', 'delivered')))
      or (c.segment = 'lapsed_180d' and not exists (
            select 1 from public.orders o
            where o.email = a.email and o.status in ('paid', 'packed', 'shipped', 'delivered')
              and o.paid_at > now() - interval '180 days'))
      or (c.segment ~ '^wishlist:[0-9a-fA-F-]{36}$' and exists (
            select 1 from public.wishlist_items w
            where w.customer_id = a.customer_id
              and w.artwork_id = substring(c.segment from 10)::uuid))
    )
    and not exists (select 1 from public.email_sends s where s.campaign_id = c.id and s.subscriber_id = a.subscriber_id)
  order by a.subscriber_id
  limit greatest(p_limit, 0);
$$;
revoke execute on function public.campaign_pending_recipients(uuid, integer) from public, anon, authenticated;
