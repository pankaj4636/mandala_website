-- Cancels unpaid orders that were abandoned, frees their holds and offer uses (FR-CO-06).
-- Orders get 60 minutes by default: longer than the 15-minute hold, so a slow UPI approval still lands,
-- and a late payment on a cancelled order is flagged for refund by the webhook rather than lost.
-- Also clears expired holds. Returns how many orders were cancelled.
create or replace function public.expire_stale_orders(p_minutes integer default 60)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  o record;
  n integer := 0;
begin
  perform public.release_expired_reservations();
  for o in
    select id from public.orders
    where status = 'pending_payment' and razorpay_payment_id is null
      and created_at < now() - make_interval(mins => p_minutes)
    for update skip locked
  loop
    update public.orders set status = 'cancelled', cancelled_at = now() where id = o.id;
    delete from public.reservations where order_id = o.id;
    perform public.settle_offer_use(o.id, false);
    n := n + 1;
  end loop;
  return n;
end;
$$;

revoke execute on function public.expire_stale_orders(integer) from public, anon, authenticated;
