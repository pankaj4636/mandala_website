-- Marks an order paid in one transaction (FR-CO-08..10, FR-OR-05, NFR-SC-03).
-- Called by the verified Razorpay webhook with the service-role key only.
-- Returns 'paid' on success, 'already_paid' for a repeat delivery of the same payment,
-- 'not_pending' if the order is in another state, 'not_found' if it does not exist.
create or replace function public.mark_order_paid(p_order_id uuid, p_payment_id text, p_method text default null)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  o public.orders;
  it record;
begin
  select * into o from public.orders where id = p_order_id for update;
  if not found then return 'not_found'; end if;
  if o.razorpay_payment_id = p_payment_id and o.status <> 'pending_payment' then return 'already_paid'; end if;
  if o.status <> 'pending_payment' then return 'not_pending'; end if;

  update public.orders
    set status = 'paid', razorpay_payment_id = p_payment_id, paid_at = now()
    where id = o.id;

  for it in
    select oi.id as item_id, oi.qty, v.id as variant_id, v.is_original, v.artwork_id
    from public.order_items oi join public.variants v on v.id = oi.variant_id
    where oi.order_id = o.id
  loop
    update public.variants set stock = greatest(stock - it.qty, 0) where id = it.variant_id;
    if it.is_original then
      -- the one-of-one is gone: mark the artwork sold and issue its certificate serial (FR-OR-05)
      update public.artworks set status = 'sold' where id = it.artwork_id and status = 'published';
      update public.order_items
        set coa_serial = 'COA-' || to_char(now(), 'YYYY') || '-' || upper(substr(replace(it.item_id::text, '-', ''), 1, 8))
        where id = it.item_id and coa_serial is null;
    end if;
  end loop;

  delete from public.reservations where order_id = o.id;
  perform public.settle_offer_use(o.id, true);
  return 'paid';
end;
$$;

revoke execute on function public.mark_order_paid(uuid, text, text) from public, anon, authenticated;
