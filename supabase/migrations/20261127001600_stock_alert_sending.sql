-- "Notify me" emails (FR-EM-13, FR-AC-06). One email per request, ever: notified_at is set when a request is handed out.
--   back_in_stock: the variant has stock again and the artwork is published.
--   similar: a different artwork in the same series was first published after the request was made.
create or replace function public.claim_stock_alerts(p_limit integer)
returns table (alert_id uuid, email text, kind public.stock_alert_kind, artwork_id uuid, variant_label text)
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
begin
  for r in
    select a.id as aid, a.kind as akind, coalesce(a.email::text, c.email::text) as who,
           case a.kind
             when 'back_in_stock' then a.artwork_id
             else (select w.id from public.artworks w
                   where w.series_id = (select s.series_id from public.artworks s where s.id = a.artwork_id)
                     and w.id <> a.artwork_id and w.status = 'published' and w.first_published_at > a.created_at
                   order by w.first_published_at desc limit 1)
           end as target_artwork,
           v.label as vlabel
    from public.stock_alerts a
    left join public.customers c on c.id = a.customer_id
    left join public.variants v on v.id = a.variant_id
    where a.notified_at is null
      and (
        (a.kind = 'back_in_stock' and v.stock > 0
          and exists (select 1 from public.artworks x where x.id = a.artwork_id and x.status = 'published'))
        or
        (a.kind = 'similar' and a.artwork_id is not null and exists (
          select 1 from public.artworks w
          where w.series_id = (select s.series_id from public.artworks s where s.id = a.artwork_id)
            and w.id <> a.artwork_id and w.status = 'published' and w.first_published_at > a.created_at))
      )
    order by a.created_at
    limit greatest(p_limit, 0)
    for update of a skip locked
  loop
    if r.who is null or r.target_artwork is null then
      continue;
    end if;
    update public.stock_alerts set notified_at = now() where id = r.aid;
    alert_id := r.aid;
    email := r.who;
    kind := r.akind;
    artwork_id := r.target_artwork;
    variant_label := r.vlabel;
    return next;
  end loop;
end;
$$;

create or replace function public.unclaim_stock_alert(p_alert uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update public.stock_alerts set notified_at = null where id = p_alert;
$$;

revoke execute on function public.claim_stock_alerts(integer) from public, anon, authenticated;
revoke execute on function public.unclaim_stock_alert(uuid) from public, anon, authenticated;
