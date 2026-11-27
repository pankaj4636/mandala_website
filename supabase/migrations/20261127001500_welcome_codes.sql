-- Welcome email and single-use welcome code (FR-EM-11, FR-OF-10).
alter table public.email_subscribers add column welcome_sent_at timestamptz;

-- Hands out the next people who still need a welcome email and creates each one a single-use code,
-- valid 30 days and only on prints. welcome_sent_at is set here, inside the same transaction, so the same
-- person is never given two codes even if two runs overlap (FOR UPDATE SKIP LOCKED).
create or replace function public.claim_welcome(p_limit integer, p_percent integer default 5)
returns table (subscriber_id uuid, email text, code text, ends_at timestamptz)
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  c text;
  ends timestamptz := now() + interval '30 days';
begin
  for r in
    select s.id, s.email::text as email
    from public.email_subscribers s
    where s.welcome_sent_at is null
      and s.verified_at is not null
      and s.unsubscribed_at is null
      and s.suppressed_reason is null
      and (s.new_artworks or s.offers or s.newsletter)
    order by s.created_at
    limit greatest(p_limit, 0)
    for update skip locked
  loop
    c := 'WELCOME-' || upper(substr(md5(random()::text || clock_timestamp()::text || r.id::text), 1, 6));
    insert into public.offers (name, code, kind, value, scope, include_originals, max_uses, per_customer_limit, ends_at, show_badge)
    values ('Welcome code', c, 'percent', p_percent, 'prints', false, 1, 1, ends, false);
    update public.email_subscribers set welcome_sent_at = now() where id = r.id;
    subscriber_id := r.id;
    email := r.email;
    code := c;
    ends_at := ends;
    return next;
  end loop;
end;
$$;

-- If the email then fails to send, the person is put back in the queue and the unused code is switched off.
create or replace function public.unclaim_welcome(p_subscriber uuid, p_code text)
returns void
language sql
security definer
set search_path = public
as $$
  update public.offers set active = false where code = p_code and name = 'Welcome code';
  update public.email_subscribers set welcome_sent_at = null where id = p_subscriber;
$$;

revoke execute on function public.claim_welcome(integer, integer) from public, anon, authenticated;
revoke execute on function public.unclaim_welcome(uuid, text) from public, anon, authenticated;
