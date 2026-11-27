-- Local/staging seed data. PLACEHOLDER content: real artworks, prices, rates and contact
-- details come from the artist (SRS §10.3 open items). Never run against production.

insert into public.settings (key, value, is_public) values
  ('contact', '{"whatsapp": "910000000000", "email": "hello@example.com", "reply_hours": 24}', true),
  ('shipping', '{"rates_paise": {"S": 15000, "M": 25000, "L": 40000}, "free_threshold_paise": 500000, "dispatch_days": 3}', true),
  ('gst', '{"enabled": false, "gstin": null}', false),
  ('loader', '{"captions": ["Every line begins at the centre", "Hours become patterns", "Patience, drawn by hand", "Made for your walls"]}', true),
  ('campaigns', '{"notify_on_publish": true, "delay_minutes": 30}', false),
  ('announcement', '{"enabled": false, "text": "", "link": null, "starts_at": null, "ends_at": null}', true),
  ('homepage', '{"featured_slugs": ["lotus-of-stillness", "sun-within", "midnight-bloom", "the-quiet-centre"]}', true);

insert into public.series (slug, name, description) values
  ('lotus', 'Lotus', 'Mandalas grown from the lotus — purity rising from still water.'),
  ('celestial', 'Celestial', 'Suns, moons and the turning sky.');

with s as (select id, slug from public.series)
insert into public.artworks
  (slug, title, type, status, year, medium, surface, width_cm, height_cm, framed, hours_taken, pen_size,
   stroke_count, story, dominant_colours, series_id, featured, seo_title, seo_description)
values
  ('lotus-of-stillness', 'Lotus of Stillness', 'original', 'published', 2026, 'Micron pen and gold ink', 'Archival paper',
   45, 45, true, 62, '0.05 mm', 48000,
   '<p>Drawn over six quiet weeks, this lotus opens in sixteen petals — one for each phase of a breath held and released.</p><p>The gold ring marks the moment of stillness at the centre of every busy day.</p>',
   '{gold,black}', (select id from s where slug = 'lotus'), true,
   'Lotus of Stillness — handmade mandala original', 'One-of-one 45 cm lotus mandala in Micron pen and gold ink, framed. Signed with certificate of authenticity.'),
  ('sun-within', 'Sun Within', 'original', 'published', 2026, 'Acrylic and fineliner', 'Canvas',
   60, 60, false, 80, '0.1 mm', 61000,
   '<p>A twelve-rayed sun, painted in turmeric and vermilion, for homes that want warmth at their centre.</p>',
   '{orange,red,gold}', (select id from s where slug = 'celestial'), true,
   'Sun Within — large handmade sun mandala on canvas', '60 cm hand-painted sun mandala in acrylic and fineliner. One of one.'),
  ('midnight-bloom', 'Midnight Bloom', 'print_only', 'published', 2025, 'Giclée print of ink original', 'Cotton rag paper',
   30, 30, false, 40, '0.05 mm', 30500,
   '<p>White ink on a deep indigo ground — a flower that only opens at night.</p>',
   '{blue,white}', (select id from s where slug = 'lotus'), true,
   'Midnight Bloom — mandala art print', 'Museum-grade giclée print of an indigo and white ink mandala. A4 and A3.'),
  ('the-quiet-centre', 'The Quiet Centre', 'original', 'sold', 2025, 'Micron pen', 'Archival paper',
   30, 30, true, 35, '0.03 mm', 27000,
   '<p>The smallest of the series and the most intricate: thirty-five hours spent within a thirty-centimetre circle.</p>',
   '{black}', null, true, null, null),
  ('moon-garden', 'Moon Garden', 'original', 'published', 2026, 'Gel pen on black paper', 'Black card',
   40, 40, false, 50, '0.4 mm', 39000,
   '<p>Silver lines on black — a garden that only appears by moonlight.</p>',
   '{black,silver}', (select id from s where slug = 'celestial'), false, null, null),
  ('saffron-wheel', 'Saffron Wheel', 'print_only', 'published', 2026, 'Giclée print of acrylic original', 'Cotton rag paper',
   42, 42, false, 55, '0.1 mm', 42000,
   '<p>A wheel of saffron and gold, made for pooja rooms and morning light.</p>',
   '{orange,gold}', null, false, null, null);

-- Images use Cloudinary's public demo cloud until the artist's photos arrive.
insert into public.artwork_images (artwork_id, cloudinary_public_id, alt, kind, sort_order, width, height)
select a.id, 'samples/landscapes/nature-mountains', 'Placeholder photo for ' || a.title || ' — replace with the artwork scan', 'main', 0, 1600, 1600
from public.artworks a;

insert into public.variants (artwork_id, label, price_paise, stock, size_band, is_original, sku, sort_order)
select id, 'Original', price, case when status = 'sold' then 0 else 1 end, band, true, 'OR-' || upper(slug), 0
from (values
  ('lotus-of-stillness', 3200000, 'L'::public.size_band),
  ('sun-within', 4500000, 'L'::public.size_band),
  ('the-quiet-centre', 1800000, 'M'::public.size_band),
  ('moon-garden', 2400000, 'M'::public.size_band)
) v(slug, price, band) join public.artworks using (slug);

insert into public.variants (artwork_id, label, price_paise, stock, size_band, is_original, sku, sort_order)
select a.id, v.label, v.price, v.stock, v.band, false, 'PR-' || upper(a.slug) || '-' || v.code, v.ord
from public.artworks a
cross join (values
  ('A4 print', 'A4', 180000, 20, 'S'::public.size_band, 1),
  ('A3 print', 'A3', 320000, 10, 'M'::public.size_band, 2)
) v(label, code, price, stock, band, ord)
where a.slug in ('midnight-bloom', 'saffron-wheel', 'lotus-of-stillness');

insert into public.collections (slug, name, kind, description, artwork_ids, sort_order)
select 'housewarming', 'Housewarming', 'gift'::public.collection_kind, 'Calm, centring pieces for a new home.',
       array(select id from public.artworks where slug in ('lotus-of-stillness', 'saffron-wheel')), 1
union all
select 'diwali', 'Diwali', 'gift'::public.collection_kind, 'Gold and saffron for the festival of lights.',
       array(select id from public.artworks where slug in ('sun-within', 'saffron-wheel')), 2;

insert into public.offers (name, code, kind, value, scope, max_uses, per_customer_limit, first_order_only)
values ('Welcome 5% on prints', 'WELCOME5', 'percent', 5, 'prints', null, 1, true);
