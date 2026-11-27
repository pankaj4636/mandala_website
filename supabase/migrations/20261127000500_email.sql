-- Email marketing: subscribers (consent), campaigns, per-recipient sends (SRS §4.14, §5.6, §7).

create table public.email_subscribers (
  id uuid primary key default gen_random_uuid(),
  email citext not null unique,
  customer_id uuid unique references public.customers (id) on delete set null,
  verified_at timestamptz,                  -- double opt-in confirmed (FR-HM-09)
  new_artworks boolean not null default false,
  offers boolean not null default false,
  newsletter boolean not null default false,
  consent_at timestamptz,                   -- NFR-PR-05: proof of consent
  consent_source text,                      -- 'checkout', 'newsletter_form', 'account', 'import'
  consent_text text,                        -- exact wording the person agreed to
  unsubscribed_at timestamptz,
  suppressed_reason text check (suppressed_reason in ('bounce', 'complaint')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint email_subscribers_consent check (
    not (new_artworks or offers or newsletter) or consent_at is not null
  )
);

-- NFR-PR-06: unsubscribing switches every marketing flag off at once and keeps it off.
create or replace function public.email_subscribers_unsubscribe_guard()
returns trigger
language plpgsql
as $$
begin
  if new.unsubscribed_at is not null and (tg_op = 'INSERT' or old.unsubscribed_at is null) then
    new.new_artworks := false;
    new.offers := false;
    new.newsletter := false;
  end if;
  -- re-subscribing requires a fresh consent timestamp
  if tg_op = 'UPDATE' and old.unsubscribed_at is not null and (new.new_artworks or new.offers or new.newsletter) then
    if new.consent_at is not distinct from old.consent_at then
      raise exception 'Re-subscribing needs a new consent record' using errcode = 'check_violation';
    end if;
    new.unsubscribed_at := null;
  end if;
  return new;
end;
$$;

create trigger email_subscribers_unsubscribe_guard
  before insert or update on public.email_subscribers
  for each row execute function public.email_subscribers_unsubscribe_guard();

-- FR-EM-02: who may receive a given kind of marketing email right now.
create or replace view public.email_audience
with (security_invoker = true) as
select
  s.id as subscriber_id,
  s.email,
  s.customer_id,
  s.new_artworks,
  s.offers,
  s.newsletter
from public.email_subscribers s
where s.verified_at is not null
  and s.unsubscribed_at is null
  and s.suppressed_reason is null;

create table public.email_campaigns (
  id uuid primary key default gen_random_uuid(),
  kind public.campaign_kind not null,
  subject text not null,
  preheader text,
  artwork_ids uuid[] not null default '{}',
  offer_id uuid references public.offers (id) on delete set null,
  segment text not null default 'all_opted_in', -- all_opted_in, past_buyers, wishlist:<artwork_id>, lapsed_180d
  status public.campaign_status not null default 'scheduled',
  scheduled_for timestamptz not null,
  started_at timestamptz,
  sent_at timestamptz,
  sent_count integer not null default 0,
  delivered_count integer not null default 0,
  open_count integer not null default 0,
  click_count integer not null default 0,
  order_count integer not null default 0,
  revenue_paise integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index email_campaigns_due_idx on public.email_campaigns (scheduled_for) where status = 'scheduled';

-- FR-EM-01 / FR-EM-04 / FR-EM-05: the first publish of an artwork schedules a new-artwork
-- campaign 30 minutes ahead (delay from settings). Artworks published inside an existing
-- scheduled window are folded into that campaign ("3 new mandalas").
create or replace function public.schedule_new_artwork_campaign()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  delay_minutes integer;
  existing uuid;
begin
  if new.first_published_at is null or (tg_op = 'UPDATE' and old.first_published_at is not null) then
    return new;
  end if;
  if coalesce((select (value ->> 'notify_on_publish')::boolean from settings where key = 'campaigns'), true) = false then
    return new;
  end if;

  delay_minutes := coalesce((select (value ->> 'delay_minutes')::integer from settings where key = 'campaigns'), 30);

  select id into existing from email_campaigns
    where kind = 'new_artwork' and status = 'scheduled' and scheduled_for > now()
    order by scheduled_for limit 1
    for update;

  if existing is not null then
    update email_campaigns
      set artwork_ids = array_append(artwork_ids, new.id),
          subject = (cardinality(artwork_ids) + 1)::text || ' new mandalas'
      where id = existing;
  else
    insert into email_campaigns (kind, subject, artwork_ids, scheduled_for)
    values ('new_artwork', 'New mandala: ' || new.title, array[new.id], now() + make_interval(mins => delay_minutes));
  end if;
  return new;
end;
$$;

-- No column list: first_published_at is filled in by a BEFORE trigger, so it never appears
-- in the UPDATE statement itself.
create trigger artworks_schedule_campaign_insert
  after insert on public.artworks
  for each row when (new.first_published_at is not null)
  execute function public.schedule_new_artwork_campaign();

create trigger artworks_schedule_campaign_update
  after update on public.artworks
  for each row when (old.first_published_at is null and new.first_published_at is not null)
  execute function public.schedule_new_artwork_campaign();

create table public.email_sends (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.email_campaigns (id) on delete cascade,
  subscriber_id uuid not null references public.email_subscribers (id) on delete cascade,
  provider_message_id text unique,
  status public.send_status not null default 'queued',
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (campaign_id, subscriber_id) -- never email the same person twice for one campaign
);

create index email_sends_status_idx on public.email_sends (campaign_id, status);

create trigger email_subscribers_updated_at before update on public.email_subscribers
  for each row execute function public.set_updated_at();
create trigger email_campaigns_updated_at before update on public.email_campaigns
  for each row execute function public.set_updated_at();
create trigger email_sends_updated_at before update on public.email_sends
  for each row execute function public.set_updated_at();
