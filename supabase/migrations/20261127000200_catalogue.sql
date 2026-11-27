-- Catalogue: series, artworks, images, variants, collections, settings (SRS §7).

create table public.series (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null,
  description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.artworks (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title text not null check (length(title) between 1 and 120),
  type public.artwork_type not null default 'original',
  status public.artwork_status not null default 'draft',
  first_published_at timestamptz, -- set once on first publish; triggers the new-artwork campaign (FR-EM-01)
  year smallint check (year between 1990 and 2100),
  medium text,                     -- e.g. "Micron pen on paper"
  surface text,                    -- paper or canvas
  width_cm numeric(6, 1) check (width_cm > 0),
  height_cm numeric(6, 1) check (height_cm > 0),
  framed boolean not null default false,
  hours_taken numeric(6, 1) check (hours_taken >= 0),
  pen_size text,                   -- e.g. "0.05 mm"
  stroke_count integer check (stroke_count >= 0),
  story text,                      -- rich text (HTML from the admin editor), FR-CL-06
  making_notes text,
  dominant_colours text[] not null default '{}',
  series_id uuid references public.series (id) on delete set null,
  featured boolean not null default false,
  seo_title text check (length(seo_title) <= 70),
  seo_description text check (length(seo_description) <= 170),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index artworks_status_idx on public.artworks (status);
create index artworks_series_idx on public.artworks (series_id);
create index artworks_featured_idx on public.artworks (featured) where featured;

-- first_published_at is set the first time status becomes 'published' and never changes after.
create or replace function public.artworks_set_first_published()
returns trigger
language plpgsql
as $$
begin
  if new.status = 'published' and new.first_published_at is null then
    new.first_published_at := now();
  end if;
  if tg_op = 'UPDATE' and old.first_published_at is not null then
    new.first_published_at := old.first_published_at;
  end if;
  return new;
end;
$$;

create trigger artworks_first_published
  before insert or update on public.artworks
  for each row execute function public.artworks_set_first_published();

create table public.artwork_images (
  id uuid primary key default gen_random_uuid(),
  artwork_id uuid not null references public.artworks (id) on delete cascade,
  cloudinary_public_id text not null,
  alt text not null check (length(trim(alt)) >= 5), -- FR-SE-04 / NFR-AC-03: alt text is mandatory
  kind public.image_kind not null default 'detail',
  sort_order smallint not null default 0,
  width integer not null check (width > 0),
  height integer not null check (height > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index artwork_images_artwork_idx on public.artwork_images (artwork_id, sort_order);
create unique index artwork_images_one_main on public.artwork_images (artwork_id) where kind = 'main';

create table public.variants (
  id uuid primary key default gen_random_uuid(),
  artwork_id uuid not null references public.artworks (id) on delete cascade,
  label text not null,             -- "Original", "A4 print", "A3 print"
  price_paise integer not null check (price_paise > 0),
  stock integer not null default 0 check (stock >= 0),
  sku text unique,
  size_band public.size_band not null, -- drives shipping (FR-CO-04)
  is_original boolean not null default false,
  sort_order smallint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- an original is one-of-one: stock is always 0 or 1 (SRS §1.3)
  constraint variants_original_stock check (not is_original or stock <= 1)
);

create index variants_artwork_idx on public.variants (artwork_id, sort_order);
create unique index variants_one_original on public.variants (artwork_id) where is_original;

create table public.collections (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null,
  kind public.collection_kind not null default 'gift',
  description text,
  artwork_ids uuid[] not null default '{}',
  sort_order smallint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- NFR-SE-02: changing a slug creates a 301 automatically.
create table public.slug_redirects (
  id uuid primary key default gen_random_uuid(),
  from_path text not null unique,
  to_path text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.artworks_record_slug_change()
returns trigger
language plpgsql
as $$
begin
  if new.slug <> old.slug then
    insert into public.slug_redirects (from_path, to_path)
    values ('/collection/' || old.slug, '/collection/' || new.slug)
    on conflict (from_path) do update set to_path = excluded.to_path, updated_at = now();
    -- collapse chains: anything that pointed at the old slug now points at the new one
    update public.slug_redirects
      set to_path = '/collection/' || new.slug, updated_at = now()
      where to_path = '/collection/' || old.slug;
    delete from public.slug_redirects where from_path = '/collection/' || new.slug;
  end if;
  return new;
end;
$$;

create trigger artworks_slug_change
  after update of slug on public.artworks
  for each row execute function public.artworks_record_slug_change();

create table public.settings (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  value jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

do $$
declare t text;
begin
  foreach t in array array['series', 'artworks', 'artwork_images', 'variants', 'collections', 'slug_redirects', 'settings']
  loop
    execute format('create trigger %I_updated_at before update on public.%I for each row execute function public.set_updated_at()', t, t);
  end loop;
end;
$$;
