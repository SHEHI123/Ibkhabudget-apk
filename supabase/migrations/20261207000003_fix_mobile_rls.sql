-- Fix initial INSERT RLS policies for mobile user business registration & FREE tier sync
-- Run in Supabase SQL Editor if deploying after 20261207000002_super_admin_platform.sql

drop policy if exists "businesses_owner_insert" on public.businesses;
create policy "businesses_owner_insert" on public.businesses
  for insert with check (owner_user_id = auth.uid());

drop policy if exists "subscriptions_owner_free_insert" on public.subscriptions;
create policy "subscriptions_owner_free_insert" on public.subscriptions
  for insert with check (user_id = auth.uid() and plan_code = 'FREE');
