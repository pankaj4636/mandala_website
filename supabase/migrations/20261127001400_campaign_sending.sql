-- Campaign sending (FR-EM-01, FR-EM-02). The cron endpoint claims one due campaign at a time.
-- FOR UPDATE SKIP LOCKED means two overlapping runs never take the same campaign; a campaign that is
-- still 'sending' is handed out again so a large audience is finished over several runs, and the unique
-- (campaign_id, subscriber_id) row guarantees nobody is emailed twice.
create or replace function public.claim_due_campaign()
returns public.email_campaigns
language plpgsql
security definer
set search_path = public
as $$
declare
  c public.email_campaigns;
begin
  select * into c
  from public.email_campaigns
  where status in ('scheduled', 'sending') and scheduled_for <= now()
  order by scheduled_for
  limit 1
  for update skip locked;
  if not found then
    return null;
  end if;
  update public.email_campaigns
     set status = 'sending', started_at = coalesce(started_at, now())
   where id = c.id
  returning * into c;
  return c;
end;
$$;

-- people still to email for a campaign: opted in to that kind, verified, not suppressed, not already sent to
create or replace function public.campaign_pending_recipients(p_campaign uuid, p_limit integer)
returns table (subscriber_id uuid, email text)
language sql
security definer
set search_path = public
as $$
  select a.subscriber_id, a.email
  from public.email_campaigns c
  join public.email_audience a on (
       (c.kind = 'new_artwork' and a.new_artworks)
    or (c.kind = 'offer' and a.offers)
    or (c.kind = 'newsletter' and a.newsletter))
  where c.id = p_campaign
    and not exists (select 1 from public.email_sends s where s.campaign_id = c.id and s.subscriber_id = a.subscriber_id)
  order by a.subscriber_id
  limit greatest(p_limit, 0);
$$;

-- records the send before the email goes out; false means someone else already has it
create or replace function public.begin_send(p_campaign uuid, p_subscriber uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.email_sends (campaign_id, subscriber_id) values (p_campaign, p_subscriber)
  on conflict (campaign_id, subscriber_id) do nothing;
  return found;
end;
$$;

create or replace function public.finish_campaign(p_campaign uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update public.email_campaigns c
     set status = 'sent', sent_at = now(),
         sent_count = (select count(*) from public.email_sends s where s.campaign_id = c.id and s.status <> 'queued')
   where c.id = p_campaign;
$$;

revoke execute on function public.claim_due_campaign() from public, anon, authenticated;
revoke execute on function public.campaign_pending_recipients(uuid, integer) from public, anon, authenticated;
revoke execute on function public.begin_send(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.finish_campaign(uuid) from public, anon, authenticated;
