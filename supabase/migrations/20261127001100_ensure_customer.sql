-- Called by the browser right after a passwordless or Google sign-in (FR-AC-01, FR-AC-02).
-- Creates the customer row for the signed-in user (once), marks the email verified, and links earlier
-- guest orders placed with that same email, so "my orders" includes them. Idempotent.
-- The email comes from auth.users, never from the caller, so nobody can claim someone else's orders.
create or replace function public.ensure_customer()
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  mail text;
  cid uuid;
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;
  select email into mail from auth.users where id = uid;
  if mail is null then
    raise exception 'no email on this account' using errcode = '22023';
  end if;

  select id into cid from public.customers where auth_user_id = uid;
  if cid is null then
    -- a guest-created row for this email (if any) is adopted instead of duplicated
    update public.customers
      set auth_user_id = uid, email_verified_at = coalesce(email_verified_at, now()), deleted_at = null
      where email = mail::citext and auth_user_id is null
      returning id into cid;
    if cid is null then
      insert into public.customers (auth_user_id, email, email_verified_at)
      values (uid, mail, now())
      returning id into cid;
    end if;
  end if;

  update public.orders set customer_id = cid where customer_id is null and email = mail::citext;
  return cid;
end;
$$;

revoke execute on function public.ensure_customer() from public, anon;
grant execute on function public.ensure_customer() to authenticated;
