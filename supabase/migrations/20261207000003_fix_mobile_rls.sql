-- Fix initial INSERT/UPDATE RLS policies for mobile user business registration, FREE tier sync & pending payment submission
-- Run in Supabase SQL Editor if deploying after 20261207000002_super_admin_platform.sql

drop policy if exists "businesses_owner_insert" on public.businesses;
create policy "businesses_owner_insert" on public.businesses
  for insert with check (owner_user_id = auth.uid());

drop policy if exists "subscriptions_owner_free_insert" on public.subscriptions;
create policy "subscriptions_owner_free_insert" on public.subscriptions
  for insert with check (user_id = auth.uid() and plan_code = 'FREE');

drop policy if exists "subscriptions_owner_free_update" on public.subscriptions;
create policy "subscriptions_owner_free_update" on public.subscriptions
  for update using (user_id = auth.uid())
  with check (user_id = auth.uid() and plan_code = 'FREE');

drop policy if exists "sub_payments_owner_insert" on public.subscription_payments;
create policy "sub_payments_owner_insert" on public.subscription_payments
  for insert with check (user_id = auth.uid() and verification_status = 'PENDING_WEBHOOK');
