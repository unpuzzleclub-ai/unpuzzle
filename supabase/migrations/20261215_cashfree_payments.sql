-- Cashfree payment gateway support for tournament registrations.
-- Run in the Supabase SQL editor (or `supabase db push`).

alter table public.tournament_registrations
  add column if not exists cashfree_order_id text,
  add column if not exists cf_payment_id text,
  add column if not exists payment_method text,
  add column if not exists paid_at timestamptz;

create unique index if not exists tournament_registrations_cashfree_order_id_key
  on public.tournament_registrations (cashfree_order_id);

-- Online payments have no screenshot.
alter table public.tournament_registrations
  alter column payment_screenshot drop not null,
  alter column payment_file_name drop not null;

-- Registrations are now created by the server (/api/cashfree/create-order)
-- with the service-role key, which bypasses RLS. The browser no longer needs
-- to insert rows, and allowing it lets anyone insert a row already marked
-- "Verified". Once this is deployed, drop the public insert policy, e.g.:
--
--   select policyname, cmd, roles from pg_policies
--   where tablename = 'tournament_registrations';
--   drop policy "<public insert policy name>" on public.tournament_registrations;
