-- Delivery, open and click events from Resend (FR-EM-09). Each send moves forward through
-- queued < sent < delivered < opened < clicked and each campaign counter goes up once per send,
-- however many times Resend repeats an event. bounced and complained are terminal.
create or replace function public.record_email_event(p_message_id text, p_event text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.email_sends;
  rank_old integer;
  rank_new integer;
  new_status public.send_status;
  ranks constant text[] := array['queued', 'sent', 'delivered', 'opened', 'clicked'];
begin
  select * into s from public.email_sends where provider_message_id = p_message_id for update;
  if not found then
    return false;
  end if;
  new_status := case p_event
    when 'delivered' then 'delivered'
    when 'opened' then 'opened'
    when 'clicked' then 'clicked'
    when 'bounced' then 'bounced'
    when 'complained' then 'complained'
    else null end;
  if new_status is null or s.status in ('bounced', 'complained') then
    return false;
  end if;
  if new_status in ('bounced', 'complained') then
    update public.email_sends set status = new_status where id = s.id;
    return true;
  end if;
  rank_old := array_position(ranks, s.status::text);
  rank_new := array_position(ranks, new_status::text);
  if rank_new <= rank_old then
    return false;
  end if;
  update public.email_sends set status = new_status where id = s.id;
  -- a later event implies the earlier ones happened, so count every level newly reached
  update public.email_campaigns set
    delivered_count = delivered_count + case when rank_old < 3 and rank_new >= 3 then 1 else 0 end,
    open_count = open_count + case when rank_old < 4 and rank_new >= 4 then 1 else 0 end,
    click_count = click_count + case when rank_old < 5 and rank_new >= 5 then 1 else 0 end
  where id = s.campaign_id;
  return true;
end;
$$;

revoke execute on function public.record_email_event(text, text) from public, anon, authenticated;
