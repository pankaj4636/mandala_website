-- Email preference switches for a signed-in customer (FR-AC-07, NFR-PR-05).
-- Order emails are not marketing and are always sent. Switching anything on records consent with the exact
-- wording shown; switching everything off marks the person unsubscribed. The row is created on first use.
create or replace function public.set_email_preferences(p_new_artworks boolean, p_offers boolean, p_newsletter boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  cid uuid := public.current_customer_id();
  mail citext;
  wanted boolean := coalesce(p_new_artworks, false) or coalesce(p_offers, false) or coalesce(p_newsletter, false);
begin
  if cid is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;
  select email into mail from public.customers where id = cid;

  insert into public.email_subscribers (email, customer_id, verified_at, new_artworks, offers, newsletter,
                                        consent_at, consent_source, consent_text, unsubscribed_at)
  values (mail, cid, now(), coalesce(p_new_artworks, false), coalesce(p_offers, false), coalesce(p_newsletter, false),
          case when wanted then clock_timestamp() end,
          case when wanted then 'account' end,
          case when wanted then 'I would like to receive these emails (set in my account).' end,
          case when wanted then null else now() end)
  on conflict (email) do update set
    customer_id = excluded.customer_id,
    verified_at = coalesce(public.email_subscribers.verified_at, now()),
    new_artworks = excluded.new_artworks,
    offers = excluded.offers,
    newsletter = excluded.newsletter,
    consent_at = case when wanted then clock_timestamp() else public.email_subscribers.consent_at end,
    consent_source = case when wanted then 'account' else public.email_subscribers.consent_source end,
    consent_text = case when wanted then excluded.consent_text else public.email_subscribers.consent_text end,
    unsubscribed_at = case when wanted then null else coalesce(public.email_subscribers.unsubscribed_at, now()) end;
end;
$$;

revoke execute on function public.set_email_preferences(boolean, boolean, boolean) from public, anon;
grant execute on function public.set_email_preferences(boolean, boolean, boolean) to authenticated;
