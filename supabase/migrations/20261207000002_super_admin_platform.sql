-- IBKHABUDGET Super Admin Platform Schema, RBAC, Mandatory MFA, Support Privacy & Operations
-- Deploy after 20261206000001_ibkhabudget_schema.sql via: supabase db push

-- 1. Administrator Roles & Permissions
create table if not exists public.admin_roles (
  code text primary key,
  display_name text not null,
  description text not null default '',
  requires_mfa boolean not null default true,
  is_privileged boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.admin_role_permissions (
  id uuid primary key default gen_random_uuid(),
  role_code text not null references public.admin_roles(code) on delete cascade,
  permission_key text not null,
  unique(role_code, permission_key)
);

insert into public.admin_roles (code, display_name, description, requires_mfa, is_privileged) values
  ('SUPER_ADMIN', 'Super Admin', 'Unrestricted platform control: manages privileged admin permissions, MFA resets, platform configuration, and critical operations.', true, true),
  ('ADMIN', 'Admin', 'Manages users, registered businesses, announcements, and standard operations without critical platform settings.', true, true),
  ('FINANCE_ADMIN', 'Finance Admin', 'Manages subscription plans, Paystack/Flutterwave verification, refunds, and revenue analytics.', true, true),
  ('SUPPORT_AGENT', 'Support Agent', 'Handles support tickets and time-bounded audited customer support access grants.', false, false),
  ('TECHNICAL_ADMIN', 'Technical Admin', 'Monitors system logs, webhook health, sync diagnostics, and database backup status.', true, true),
  ('MARKETING_ADMIN', 'Marketing Admin', 'Publishes targeted notifications, platform announcements, and growth analytics.', false, false)
on conflict (code) do update set
  display_name = excluded.display_name,
  description = excluded.description,
  requires_mfa = excluded.requires_mfa,
  is_privileged = excluded.is_privileged;

insert into public.admin_role_permissions (role_code, permission_key) values
  -- SUPER_ADMIN: full permissions
  ('SUPER_ADMIN', 'overview:read'),
  ('SUPER_ADMIN', 'users:read'), ('SUPER_ADMIN', 'users:write'),
  ('SUPER_ADMIN', 'businesses:read'), ('SUPER_ADMIN', 'businesses:write'),
  ('SUPER_ADMIN', 'subscriptions:read'), ('SUPER_ADMIN', 'subscriptions:write'),
  ('SUPER_ADMIN', 'payments:read'), ('SUPER_ADMIN', 'payments:verify'), ('SUPER_ADMIN', 'payments:refund'),
  ('SUPER_ADMIN', 'revenue:read'),
  ('SUPER_ADMIN', 'tickets:read'), ('SUPER_ADMIN', 'tickets:write'),
  ('SUPER_ADMIN', 'announcements:read'), ('SUPER_ADMIN', 'announcements:write'),
  ('SUPER_ADMIN', 'admins:read'), ('SUPER_ADMIN', 'admins:manage'),
  ('SUPER_ADMIN', 'monitoring:read'),
  ('SUPER_ADMIN', 'backups:read'), ('SUPER_ADMIN', 'backups:write'),
  ('SUPER_ADMIN', 'audit:read'),
  ('SUPER_ADMIN', 'settings:read'), ('SUPER_ADMIN', 'settings:write'),
  ('SUPER_ADMIN', 'support_access:request'), ('SUPER_ADMIN', 'support_access:inspect'),

  -- ADMIN
  ('ADMIN', 'overview:read'),
  ('ADMIN', 'users:read'), ('ADMIN', 'users:write'),
  ('ADMIN', 'businesses:read'), ('ADMIN', 'businesses:write'),
  ('ADMIN', 'subscriptions:read'),
  ('ADMIN', 'payments:read'),
  ('ADMIN', 'revenue:read'),
  ('ADMIN', 'tickets:read'), ('ADMIN', 'tickets:write'),
  ('ADMIN', 'announcements:read'), ('ADMIN', 'announcements:write'),
  ('ADMIN', 'admins:read'),
  ('ADMIN', 'audit:read'),
  ('ADMIN', 'settings:read'),
  ('ADMIN', 'support_access:request'),

  -- FINANCE_ADMIN
  ('FINANCE_ADMIN', 'overview:read'),
  ('FINANCE_ADMIN', 'businesses:read'),
  ('FINANCE_ADMIN', 'subscriptions:read'), ('FINANCE_ADMIN', 'subscriptions:write'),
  ('FINANCE_ADMIN', 'payments:read'), ('FINANCE_ADMIN', 'payments:verify'), ('FINANCE_ADMIN', 'payments:refund'),
  ('FINANCE_ADMIN', 'revenue:read'),
  ('FINANCE_ADMIN', 'audit:read'),

  -- SUPPORT_AGENT
  ('SUPPORT_AGENT', 'overview:read'),
  ('SUPPORT_AGENT', 'users:read'),
  ('SUPPORT_AGENT', 'businesses:read'),
  ('SUPPORT_AGENT', 'subscriptions:read'),
  ('SUPPORT_AGENT', 'tickets:read'), ('SUPPORT_AGENT', 'tickets:write'),
  ('SUPPORT_AGENT', 'support_access:request'), ('SUPPORT_AGENT', 'support_access:inspect'),

  -- TECHNICAL_ADMIN
  ('TECHNICAL_ADMIN', 'overview:read'),
  ('TECHNICAL_ADMIN', 'businesses:read'),
  ('TECHNICAL_ADMIN', 'monitoring:read'),
  ('TECHNICAL_ADMIN', 'backups:read'), ('TECHNICAL_ADMIN', 'backups:write'),
  ('TECHNICAL_ADMIN', 'audit:read'),
  ('TECHNICAL_ADMIN', 'settings:read'),

  -- MARKETING_ADMIN
  ('MARKETING_ADMIN', 'overview:read'),
  ('MARKETING_ADMIN', 'businesses:read'),
  ('MARKETING_ADMIN', 'subscriptions:read'),
  ('MARKETING_ADMIN', 'announcements:read'), ('MARKETING_ADMIN', 'announcements:write'),
  ('MARKETING_ADMIN', 'revenue:read')
on conflict (role_code, permission_key) do nothing;

-- 2. Administrators Table (separate from SME app users, linked optionally to auth.users)
create table if not exists public.admin_users (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique,
  email text not null unique,
  full_name text not null,
  role_code text not null references public.admin_roles(code),
  password_hash text,
  mfa_enabled boolean not null default false,
  mfa_secret text,
  mfa_verified_at timestamptz,
  is_active boolean not null default true,
  last_login_at timestamptz,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_admin_users_role on public.admin_users(role_code);

-- 3. Payment table enhancements for Flutterwave, metadata & refunds
alter table public.subscription_payments
  add column if not exists refund_status text not null default 'NONE',
  add column if not exists refund_reason text default '',
  add column if not exists refunded_at timestamptz,
  add column if not exists refunded_by uuid references public.admin_users(id) on delete set null,
  add column if not exists provider_transaction_id text default '',
  add column if not exists verified_at timestamptz,
  add column if not exists metadata jsonb not null default '{}'::jsonb;

-- 4. Support Tickets & Threaded Messages
create table if not exists public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  ticket_number text not null unique,
  business_id uuid references public.businesses(id) on delete set null,
  user_id uuid references public.users(id) on delete set null,
  requester_name text not null,
  requester_email text not null,
  subject text not null,
  category text not null default 'GENERAL',
  priority text not null default 'MEDIUM',
  status text not null default 'OPEN',
  assigned_admin_id uuid references public.admin_users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index if not exists idx_support_tickets_status on public.support_tickets(status, updated_at desc);

create table if not exists public.support_ticket_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets(id) on delete cascade,
  sender_type text not null, -- 'CUSTOMER' | 'ADMIN'
  sender_id uuid,
  sender_name text not null,
  message text not null,
  is_internal_note boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists idx_ticket_messages_ticket on public.support_ticket_messages(ticket_id, created_at asc);

-- 5. Controlled, Audited Customer Data Support Access (Zero-Trust Privacy Protection)
-- Private business records (sales, customer_debts, products, stock_movements, expenses, cash_transactions)
-- are NEVER exposed automatically to administrators. Access requires an active, expiring, justified grant.
create table if not exists public.controlled_support_access_grants (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  ticket_id uuid references public.support_tickets(id) on delete set null,
  admin_user_id uuid not null references public.admin_users(id) on delete cascade,
  scope text not null default 'DIAGNOSTIC_SUMMARY', -- 'DIAGNOSTIC_SUMMARY' | 'SYNC_AND_SETTINGS'
  justification text not null,
  approved_by_owner boolean not null default false,
  approved_by_super_admin_id uuid references public.admin_users(id) on delete set null,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists idx_support_grants_business on public.controlled_support_access_grants(business_id, expires_at desc);

-- 6. Targeted Announcements & Platform Notifications
alter table public.admin_announcements
  add column if not exists target_audience text not null default 'ALL_USERS',
  add column if not exists channel text not null default 'IN_APP',
  add column if not exists severity text not null default 'INFO',
  add column if not exists expires_at timestamptz,
  add column if not exists sent_count int not null default 0;

-- 7. System Monitoring & Technical Logs
create table if not exists public.system_logs (
  id uuid primary key default gen_random_uuid(),
  level text not null default 'INFO', -- 'INFO' | 'WARN' | 'ERROR' | 'CRITICAL'
  service text not null, -- 'SYNC_BATCH' | 'PAYSTACK_WEBHOOK' | 'FLUTTERWAVE_WEBHOOK' | 'AUTH' | 'ADMIN_API' | 'DATABASE'
  message text not null,
  trace_id text default '',
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists idx_system_logs_created on public.system_logs(created_at desc);
create index if not exists idx_system_logs_level on public.system_logs(level, service);

-- 8. Database Backup Monitoring
create table if not exists public.database_backups (
  id uuid primary key default gen_random_uuid(),
  backup_type text not null default 'AUTOMATED_DAILY', -- 'AUTOMATED_DAILY' | 'MANUAL_VERIFICATION' | 'PRE_MIGRATION'
  status text not null default 'COMPLETED', -- 'IN_PROGRESS' | 'COMPLETED' | 'FAILED'
  size_bytes bigint not null default 0,
  storage_location text not null default 'supabase-managed-pitr',
  checksum_sha256 text not null default '',
  notes text default '',
  initiated_by text not null default 'system',
  started_at timestamptz not null default now(),
  completed_at timestamptz
);

-- 9. General Platform Configuration (Mutable only by SUPER_ADMIN)
create table if not exists public.platform_settings (
  key text primary key,
  platform_name text not null default 'IBKHABUDGET',
  tagline text not null default 'SMART BUSINESS. BETTER CONTROL.',
  support_email text not null default 'support@ibkhabudget.com',
  default_currency text not null default 'NGN',
  supported_currencies text[] not null default array['NGN', 'USD', 'GHS', 'KES', 'GBP', 'EUR'],
  maintenance_mode boolean not null default false,
  allow_new_registrations boolean not null default true,
  paystack_enabled boolean not null default true,
  flutterwave_enabled boolean not null default true,
  grace_period_days int not null default 5,
  backup_retention_days int not null default 30,
  fcm_notifications_enabled boolean not null default true,
  updated_by uuid references public.admin_users(id) on delete set null,
  updated_at timestamptz not null default now()
);

insert into public.platform_settings (key) values ('global')
on conflict (key) do nothing;

-- 10. Immutable Admin Audit Logs
create table if not exists public.admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  admin_user_id uuid references public.admin_users(id) on delete set null,
  admin_email text not null,
  admin_role text not null,
  action text not null,
  resource_type text not null,
  resource_id text default '',
  justification text default '',
  ip_address text default '',
  user_agent text default '',
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists idx_admin_audit_created on public.admin_audit_logs(created_at desc);
create index if not exists idx_admin_audit_admin on public.admin_audit_logs(admin_user_id);

-- Prevent modification or deletion of audit logs
create or replace function public.prevent_audit_log_mutation()
returns trigger language plpgsql as $$
begin
  raise exception 'admin_audit_logs is append-only and immutable';
end;
$$;

drop trigger if exists trg_prevent_audit_update on public.admin_audit_logs;
create trigger trg_prevent_audit_update
  before update or delete on public.admin_audit_logs
  for each row execute function public.prevent_audit_log_mutation();

-- 11. RLS Helper Functions for Supabase Auth Admin Context
create or replace function public.current_admin_user()
returns public.admin_users language sql stable security definer as $$
  select a.* from public.admin_users a
  where (a.auth_user_id = auth.uid() or lower(a.email) = lower(coalesce(auth.jwt()->>'email', '')))
    and a.is_active = true
  limit 1;
$$;

create or replace function public.has_admin_permission(required_perm text)
returns boolean language sql stable security definer as $$
  select exists (
    select 1
    from public.admin_users a
    join public.admin_role_permissions p on p.role_code = a.role_code
    where (a.auth_user_id = auth.uid() or lower(a.email) = lower(coalesce(auth.jwt()->>'email', '')))
      and a.is_active = true
      and p.permission_key = required_perm
  );
$$;

-- Controlled Audited Support Summary RPC (ONLY returns aggregate non-PII diagnostic metrics
-- when an active, unexpired grant exists, and records an immutable audit event).
create or replace function public.admin_get_business_support_summary(
  p_business_id uuid,
  p_grant_id uuid,
  p_admin_user_id uuid
)
returns jsonb language plpgsql security definer as $$
declare
  v_grant public.controlled_support_access_grants%rowtype;
  v_admin public.admin_users%rowtype;
  v_prod_count int;
  v_sales_count int;
  v_pending_sync int;
  v_failed_sync int;
  v_branch_count int;
begin
  select * into v_admin from public.admin_users where id = p_admin_user_id and is_active = true;
  if not found then
    raise exception 'Unauthorized administrator account';
  end if;

  select * into v_grant
  from public.controlled_support_access_grants
  where id = p_grant_id
    and business_id = p_business_id
    and admin_user_id = p_admin_user_id
    and revoked_at is null
    and expires_at > now()
    and (approved_by_owner = true or approved_by_super_admin_id is not null);

  if not found then
    raise exception 'No active, approved, non-expired support access grant found for this business';
  end if;

  select count(*) into v_prod_count from public.products where business_id = p_business_id and is_archived = false;
  select count(*) into v_sales_count from public.sales where business_id = p_business_id;
  select count(*) into v_pending_sync from public.sync_queue where business_id = p_business_id and status = 'PENDING';
  select count(*) into v_failed_sync from public.sync_queue where business_id = p_business_id and status = 'FAILED';
  select count(*) into v_branch_count from public.branches where business_id = p_business_id;

  insert into public.admin_audit_logs (
    admin_user_id, admin_email, admin_role, action, resource_type, resource_id, justification, metadata
  ) values (
    v_admin.id, v_admin.email, v_admin.role_code,
    'CONTROLLED_SUPPORT_INSPECT', 'BUSINESS', p_business_id::text, v_grant.justification,
    jsonb_build_object('grant_id', p_grant_id, 'scope', v_grant.scope)
  );

  return jsonb_build_object(
    'business_id', p_business_id,
    'grant_id', p_grant_id,
    'scope', v_grant.scope,
    'expires_at', v_grant.expires_at,
    'active_products_count', v_prod_count,
    'recorded_sales_count', v_sales_count,
    'branches_count', v_branch_count,
    'pending_sync_count', v_pending_sync,
    'failed_sync_count', v_failed_sync,
    'privacy_notice', 'Individual invoices, customer debt balances, expenses, and itemized ledgers remain masked.'
  );
end;
$$;

-- 12. Enable RLS on all Admin Tables
alter table public.admin_roles enable row level security;
alter table public.admin_role_permissions enable row level security;
alter table public.admin_users enable row level security;
alter table public.support_tickets enable row level security;
alter table public.support_ticket_messages enable row level security;
alter table public.controlled_support_access_grants enable row level security;
alter table public.system_logs enable row level security;
alter table public.database_backups enable row level security;
alter table public.platform_settings enable row level security;
alter table public.admin_audit_logs enable row level security;

create policy "admin_roles_read" on public.admin_roles
  for select using (public.current_admin_user() is not null);

create policy "admin_role_perms_read" on public.admin_role_permissions
  for select using (public.current_admin_user() is not null);

create policy "admin_users_read" on public.admin_users
  for select using (
    id = (select id from public.current_admin_user())
    or public.has_admin_permission('admins:read')
  );

create policy "admin_users_manage_super_only" on public.admin_users
  for all using (public.has_admin_permission('admins:manage'));

create policy "support_tickets_customer_or_agent" on public.support_tickets
  for select using (
    user_id = auth.uid()
    or public.has_admin_permission('tickets:read')
  );

create policy "support_tickets_customer_create" on public.support_tickets
  for insert with check (
    user_id = auth.uid()
    or public.has_admin_permission('tickets:write')
  );

create policy "support_tickets_agent_update" on public.support_tickets
  for update using (public.has_admin_permission('tickets:write'));

create policy "support_ticket_msgs_read" on public.support_ticket_messages
  for select using (
    (not is_internal_note and exists (
      select 1 from public.support_tickets t where t.id = ticket_id and t.user_id = auth.uid()
    ))
    or public.has_admin_permission('tickets:read')
  );

create policy "support_ticket_msgs_write" on public.support_ticket_messages
  for insert with check (
    (not is_internal_note and exists (
      select 1 from public.support_tickets t where t.id = ticket_id and t.user_id = auth.uid()
    ))
    or public.has_admin_permission('tickets:write')
  );

create policy "support_grants_owner_or_admin" on public.controlled_support_access_grants
  for select using (
    public.is_business_member(business_id)
    or public.has_admin_permission('support_access:request')
  );

create policy "support_grants_insert" on public.controlled_support_access_grants
  for insert with check (public.has_admin_permission('support_access:request'));

create policy "support_grants_owner_approve" on public.controlled_support_access_grants
  for update using (
    public.is_business_member(business_id)
    or public.has_admin_permission('admins:manage')
  );

create policy "system_logs_tech_read" on public.system_logs
  for select using (public.has_admin_permission('monitoring:read'));

create policy "database_backups_tech_read" on public.database_backups
  for select using (public.has_admin_permission('backups:read'));

create policy "database_backups_tech_write" on public.database_backups
  for insert with check (public.has_admin_permission('backups:write'));

create policy "platform_settings_admin_read" on public.platform_settings
  for select using (public.has_admin_permission('settings:read'));

create policy "platform_settings_super_write" on public.platform_settings
  for update using (public.has_admin_permission('settings:write'));

create policy "admin_audit_logs_read" on public.admin_audit_logs
  for select using (public.has_admin_permission('audit:read'));

create policy "admin_audit_logs_insert" on public.admin_audit_logs
  for insert with check (public.current_admin_user() is not null);
