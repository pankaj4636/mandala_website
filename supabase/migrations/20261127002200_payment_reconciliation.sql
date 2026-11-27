-- Nightly reconciliation of Razorpay payments against orders (NFR-RL-04). Mismatches are listed for the
-- artist to resolve; nothing is changed automatically, because money questions need a person.
create table public.payment_mismatches (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('captured_no_order', 'order_not_paid', 'amount_mismatch', 'paid_not_at_razorpay')),
  razorpay_payment_id text,
  razorpay_order_id text,
  order_id uuid references public.orders (id) on delete set null,
  razorpay_amount_paise integer,
  order_amount_paise integer,
  detail text not null,
  detected_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_note text
);
-- the same problem is reported once, however many nights it is seen
create unique index payment_mismatches_open_idx
  on public.payment_mismatches (kind, coalesce(razorpay_payment_id, ''), coalesce(order_id::text, ''));

alter table public.payment_mismatches enable row level security;
create policy admin_all on public.payment_mismatches for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
