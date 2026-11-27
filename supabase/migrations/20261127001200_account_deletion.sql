-- "Delete my account and data" (FR-AC-09, NFR-PR-04).
-- The customer requests it (soft delete, which hides the account at once); a scheduled job then removes
-- their profile, addresses, wishlist, alerts, email subscription and sign-in. Past orders stay for
-- accounting and tax records, no longer linked to any account; the privacy policy says so.

create or replace function public.request_account_deletion()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;
  update public.customers set deleted_at = coalesce(deleted_at, now()) where auth_user_id = auth.uid();
end;
$$;

-- Run from the 5-minute cleanup job; removes accounts deleted more than p_hours ago (default a day,
-- well inside the 7-day promise). Returns how many accounts were purged.
create or replace function public.purge_deleted_customers(p_hours integer default 24)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  c record;
  n integer := 0;
begin
  for c in
    select id, auth_user_id, email from public.customers
    where deleted_at is not null and deleted_at < now() - make_interval(hours => p_hours)
    for update skip locked
  loop
    delete from public.email_subscribers where customer_id = c.id or email = c.email;
    delete from public.customers where id = c.id; -- cascades addresses, wishlist, alerts; orders keep, unlinked
    if c.auth_user_id is not null then
      delete from auth.users where id = c.auth_user_id;
    end if;
    n := n + 1;
  end loop;
  return n;
end;
$$;

revoke execute on function public.request_account_deletion() from public, anon;
grant execute on function public.request_account_deletion() to authenticated;
revoke execute on function public.purge_deleted_customers(integer) from public, anon, authenticated;
