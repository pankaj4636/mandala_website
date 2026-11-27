-- Abandoned-checkout reminder (FR-EM-12): one email, 4 hours to 2 days after a checkout expired unpaid, only to
-- an opted-in, verified, unsuppressed subscriber, only for pieces still on sale, and at most one per person per
-- week. The order is marked inside the same transaction (row lock with SKIP LOCKED) so overlapping runs cannot double up.
alter table public.orders add column abandoned_reminder_at timestamptz;

create or replace function public.claim_abandoned_carts(p_limit integer)
returns table (order_id uuid, subscriber_id uuid, email text, artwork_ids uuid[])
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  ids uuid[];
begin
  for r in
    select distinct on (o.email) o.id as oid, o.email::text as mail, s.id as sid
    from public.orders o
    join public.email_subscribers s on s.email = o.email
    where o.status = 'cancelled'
      and o.razorpay_payment_id is null
      and o.abandoned_reminder_at is null
      and o.created_at < now() - interval '4 hours'
      and o.created_at > now() - interval '2 days'
      and s.verified_at is not null
      and s.unsubscribed_at is null
      and s.suppressed_reason is null
      and (s.offers or s.new_artworks or s.newsletter)
      and not exists (select 1 from public.orders p
                      where p.email = o.email and p.created_at > o.created_at
                        and p.status in ('paid', 'packed', 'shipped', 'delivered'))
      and not exists (select 1 from public.orders q
                      where q.email = o.email and q.abandoned_reminder_at > now() - interval '7 days')
    order by o.email, o.created_at desc
    limit greatest(p_limit, 0)
  loop
    -- take the row lock now; another run that got here first makes us skip it
    perform 1 from public.orders where id = r.oid and abandoned_reminder_at is null for update skip locked;
    if not found then
      continue;
    end if;
    select coalesce(array_agg(distinct a.id), '{}') into ids
    from public.order_items i
    join public.variants v on v.id = i.variant_id
    join public.artworks a on a.id = v.artwork_id
    where i.order_id = r.oid
      and a.status = 'published'
      and v.stock > 0
      and not exists (select 1 from public.reservations x where x.variant_id = v.id and x.expires_at > now());
    update public.orders set abandoned_reminder_at = now() where id = r.oid;
    if cardinality(ids) > 0 then
      order_id := r.oid;
      subscriber_id := r.sid;
      email := r.mail;
      artwork_ids := ids;
      return next;
    end if;
  end loop;
end;
$$;

-- if the email fails to send, the order goes back in the queue
create or replace function public.unclaim_abandoned_cart(p_order uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update public.orders set abandoned_reminder_at = null where id = p_order;
$$;

revoke execute on function public.claim_abandoned_carts(integer) from public, anon, authenticated;
revoke execute on function public.unclaim_abandoned_cart(uuid) from public, anon, authenticated;
