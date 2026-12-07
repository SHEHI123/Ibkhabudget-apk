-- IBKHABUDGET Complete PostgreSQL & Supabase Migration (30 Relational Tables + RLS)
-- Deploy via: supabase db push

create extension if not exists "pgcrypto";

-- 1. users
create table if not exists public.users (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  email text not null unique,
  phone text default '',
  avatar_uri text,
  email_verified boolean default false,
  is_suspended boolean default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. businesses
create table if not exists public.businesses (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references public.users(id) on delete cascade,
  name text not null,
  category text not null,
  logo_uri text,
  owner_name text not null,
  phone text default '',
  email text default '',
  address text default '',
  country text not null default 'Nigeria',
  currency_code text not null default 'NGN',
  opening_date timestamptz not null default now(),
  tax_rate_percent numeric(5,2) not null default 0,
  tax_enabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_businesses_owner on public.businesses(owner_user_id);

-- 4. roles & 5. permissions
create table if not exists public.roles (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  display_name text not null,
  description text default ''
);

create table if not exists public.permissions (
  id uuid primary key default gen_random_uuid(),
  role_id uuid not null references public.roles(id) on delete cascade,
  permission_key text not null
);

-- 6. branches
create table if not exists public.branches (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null,
  address text default '',
  phone text default '',
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_branches_business on public.branches(business_id);

-- 3. business_members
create table if not exists public.business_members (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  user_id uuid references public.users(id) on delete set null,
  staff_name text not null,
  staff_email text default '',
  staff_phone text default '',
  role_code text not null,
  branch_id uuid references public.branches(id) on delete set null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_members_business on public.business_members(business_id);

-- 30. business_settings
create table if not exists public.business_settings (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null unique references public.businesses(id) on delete cascade,
  low_stock_alert_enabled boolean not null default true,
  expiry_alert_days int not null default 30,
  overdue_debt_alert_enabled boolean not null default true,
  receipt_footer text default 'Thank you for your patronage!',
  enable_wholesale_pricing boolean not null default true,
  allow_negative_stock boolean not null default false,
  updated_at timestamptz not null default now()
);

-- 7. categories
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null,
  description text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 8. products
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete cascade,
  category_id uuid references public.categories(id) on delete set null,
  category_name text not null default 'General',
  name text not null,
  sku text not null,
  barcode text default '',
  image_uri text,
  purchase_price_minor bigint not null check (purchase_price_minor >= 0),
  selling_price_minor bigint not null check (selling_price_minor >= 0),
  wholesale_price_minor bigint not null default 0,
  quantity numeric(14,3) not null default 0,
  min_stock_level numeric(14,3) not null default 5,
  unit text not null default 'pcs',
  expiry_date timestamptz,
  is_archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(business_id, sku)
);
create index if not exists idx_products_business on public.products(business_id);

-- 9. stock_movements
create table if not exists public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  product_name text not null,
  movement_type text not null,
  quantity_delta numeric(14,3) not null,
  quantity_after numeric(14,3) not null,
  unit_cost_minor bigint not null default 0,
  reason text not null,
  reference_id uuid,
  performed_by text not null,
  created_at timestamptz not null default now()
);
create index if not exists idx_stock_movements_business on public.stock_movements(business_id);

-- 15. customers
create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  full_name text not null,
  phone text default '',
  address text default '',
  email text default '',
  notes text default '',
  registered_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 10. sales, 11. sale_items, 12. sale_payments
create table if not exists public.sales (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete cascade,
  invoice_number text not null,
  customer_id uuid references public.customers(id) on delete set null,
  customer_name text not null default 'Walk-in Customer',
  subtotal_minor bigint not null,
  discount_minor bigint not null default 0,
  tax_minor bigint not null default 0,
  total_minor bigint not null,
  total_cost_minor bigint not null,
  amount_paid_minor bigint not null,
  balance_due_minor bigint not null,
  payment_method text not null,
  status text not null default 'COMPLETED',
  notes text default '',
  cashier_name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(business_id, invoice_number)
);
create index if not exists idx_sales_business_created on public.sales(business_id, created_at desc);

create table if not exists public.sale_items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  sale_id uuid not null references public.sales(id) on delete cascade,
  product_id uuid not null references public.products(id),
  product_name text not null,
  quantity numeric(14,3) not null,
  unit_selling_price_minor bigint not null,
  unit_purchase_cost_minor bigint not null,
  line_total_minor bigint not null,
  line_cost_minor bigint not null,
  created_at timestamptz not null default now()
);

create table if not exists public.sale_payments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  sale_id uuid not null references public.sales(id) on delete cascade,
  payment_method text not null,
  amount_minor bigint not null,
  reference text default '',
  received_by text not null,
  created_at timestamptz not null default now()
);

-- 18. suppliers, 13. purchases, 14. purchase_items, 19. supplier_payments
create table if not exists public.suppliers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null,
  contact_person text default '',
  phone text default '',
  email text default '',
  address text default '',
  notes text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.purchases (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete cascade,
  supplier_id uuid references public.suppliers(id) on delete set null,
  supplier_name text not null,
  invoice_number text not null,
  subtotal_minor bigint not null,
  discount_minor bigint not null default 0,
  tax_minor bigint not null default 0,
  total_minor bigint not null,
  amount_paid_minor bigint not null,
  balance_due_minor bigint not null,
  status text not null default 'CONFIRMED',
  notes text default '',
  recorded_by text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.purchase_items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  purchase_id uuid not null references public.purchases(id) on delete cascade,
  product_id uuid not null references public.products(id),
  product_name text not null,
  quantity numeric(14,3) not null,
  unit_purchase_price_minor bigint not null,
  line_total_minor bigint not null,
  created_at timestamptz not null default now()
);

create table if not exists public.supplier_payments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  supplier_id uuid not null references public.suppliers(id) on delete cascade,
  purchase_id uuid references public.purchases(id) on delete set null,
  amount_minor bigint not null check (amount_minor > 0),
  payment_method text not null,
  reference text default '',
  notes text default '',
  recorded_by text not null,
  created_at timestamptz not null default now()
);

-- 16. customer_debts, 17. debt_payments
create table if not exists public.customer_debts (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  customer_id uuid not null references public.customers(id) on delete cascade,
  customer_name text not null,
  sale_id uuid references public.sales(id) on delete set null,
  invoice_number text default '',
  original_amount_minor bigint not null check (original_amount_minor >= 0),
  adjustments_minor bigint not null default 0,
  due_date timestamptz,
  notes text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.debt_payments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  debt_id uuid not null references public.customer_debts(id) on delete cascade,
  customer_id uuid not null references public.customers(id) on delete cascade,
  amount_minor bigint not null check (amount_minor > 0),
  payment_method text not null,
  receipt_number text not null,
  notes text default '',
  recorded_by text not null,
  created_at timestamptz not null default now()
);

-- 21. expense_categories, 20. expenses, 22. cash_transactions, 29. returns
create table if not exists public.expense_categories (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null,
  icon_key text default 'receipt'
);

create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete cascade,
  title text not null,
  category_name text not null,
  amount_minor bigint not null check (amount_minor > 0),
  description text default '',
  payment_method text not null,
  transaction_date timestamptz not null default now(),
  receipt_image_uri text,
  recorded_by text not null,
  edit_history jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.cash_transactions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete cascade,
  direction text not null,
  source_type text not null,
  reference_id uuid not null,
  payment_method text not null,
  amount_minor bigint not null check (amount_minor > 0),
  description text default '',
  created_at timestamptz not null default now()
);

create table if not exists public.returns (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  sale_id uuid references public.sales(id) on delete set null,
  purchase_id uuid references public.purchases(id) on delete set null,
  return_type text not null,
  total_amount_minor bigint not null,
  reason text not null,
  authorized_by text not null,
  created_at timestamptz not null default now()
);

-- 24. subscription_plans, 23. subscriptions, 25. subscription_payments
create table if not exists public.subscription_plans (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  monthly_price_minor bigint not null,
  annual_price_minor bigint not null,
  max_products int not null,
  max_businesses int not null,
  features_summary text default ''
);

create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.users(id) on delete cascade,
  plan_code text not null references public.subscription_plans(code),
  billing_cycle text not null default 'MONTHLY',
  status text not null default 'ACTIVE',
  started_at timestamptz not null default now(),
  renews_at timestamptz not null,
  grace_ends_at timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists public.subscription_payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  subscription_id uuid not null references public.subscriptions(id) on delete cascade,
  plan_code text not null,
  billing_cycle text not null,
  amount_minor bigint not null,
  provider text not null,
  reference text not null unique,
  verification_status text not null default 'PENDING_WEBHOOK',
  created_at timestamptz not null default now()
);

-- 26. notifications, 27. audit_logs, 28. sync_queue, 31. admin_announcements
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  type text not null,
  title text not null,
  message text not null,
  reference_id uuid,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  actor_name text not null,
  actor_role text not null,
  action text not null,
  entity_type text not null,
  entity_id uuid not null,
  details text default '',
  created_at timestamptz not null default now()
);

create table if not exists public.sync_queue (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  table_name text not null,
  record_id uuid not null,
  operation text not null,
  payload jsonb not null,
  status text not null default 'SYNCED',
  created_at timestamptz not null default now()
);

create table if not exists public.admin_announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null default 'Platform Update',
  message text not null,
  is_active boolean not null default true,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now()
);

-- Seed reference roles & subscription plans required for foreign keys and billing
insert into public.roles (code, display_name, description) values
  ('OWNER', 'Owner', 'Full business, financial, staff, and billing control'),
  ('ADMIN', 'Administrator', 'Manage operations, staff, inventory, and reports'),
  ('MANAGER', 'Manager', 'Manage sales, inventory, purchases, and expenses'),
  ('CASHIER', 'Cashier', 'POS checkout, customer lookup, and receipts'),
  ('INVENTORY_MANAGER', 'Inventory Manager', 'Products, stock adjustments, and purchases'),
  ('ACCOUNTANT', 'Accountant', 'Financial reports, expenses, debts, and exports')
on conflict (code) do nothing;

insert into public.subscription_plans (code, name, monthly_price_minor, annual_price_minor, max_products, max_businesses, features_summary) values
  ('FREE', 'Free Plan', 0, 0, 30, 1, 'Up to 30 products, basic dashboard, POS sales, and expenses'),
  ('STARTER', 'Starter Plan', 200000, 2000000, 500, 1, 'Up to 500 products, debt management, PDF reports, cloud sync'),
  ('PROFESSIONAL', 'Professional Plan', 500000, 5000000, -1, 3, 'Unlimited products, barcode scanner, staff roles, supplier ledger, advanced analytics'),
  ('BUSINESS_PLUS', 'Business Plus', 1000000, 10000000, -1, 10, 'Multi-branch transfers, advanced permissions, business-wide reports, priority support')
on conflict (code) do nothing;

-- Helper function for Row Level Security business isolation
create or replace function public.is_business_member(target_business_id uuid)
returns boolean language sql stable security definer as $$
  select exists (
    select 1 from public.businesses b
    where b.id = target_business_id and b.owner_user_id = auth.uid()
  ) or exists (
    select 1 from public.business_members m
    where m.business_id = target_business_id and m.user_id = auth.uid() and m.is_active = true
  );
$$;

-- Enable RLS across all tables
alter table public.users enable row level security;
alter table public.businesses enable row level security;
alter table public.roles enable row level security;
alter table public.permissions enable row level security;
alter table public.branches enable row level security;
alter table public.business_members enable row level security;
alter table public.business_settings enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.stock_movements enable row level security;
alter table public.customers enable row level security;
alter table public.sales enable row level security;
alter table public.sale_items enable row level security;
alter table public.sale_payments enable row level security;
alter table public.suppliers enable row level security;
alter table public.purchases enable row level security;
alter table public.purchase_items enable row level security;
alter table public.supplier_payments enable row level security;
alter table public.customer_debts enable row level security;
alter table public.debt_payments enable row level security;
alter table public.expense_categories enable row level security;
alter table public.expenses enable row level security;
alter table public.cash_transactions enable row level security;
alter table public.returns enable row level security;
alter table public.subscription_plans enable row level security;
alter table public.notifications enable row level security;
alter table public.audit_logs enable row level security;
alter table public.sync_queue enable row level security;
alter table public.subscriptions enable row level security;
alter table public.subscription_payments enable row level security;
alter table public.admin_announcements enable row level security;

create policy "users_self" on public.users for all using (id = auth.uid());
create policy "roles_public_read" on public.roles for select using (true);
create policy "permissions_public_read" on public.permissions for select using (true);
create policy "plans_public_read" on public.subscription_plans for select using (true);
create policy "announcements_read" on public.admin_announcements for select using (is_active = true);
create policy "businesses_owner_or_member" on public.businesses for all using (public.is_business_member(id));
create policy "branches_isolation" on public.branches for all using (public.is_business_member(business_id));
create policy "members_isolation" on public.business_members for all using (public.is_business_member(business_id));
create policy "settings_isolation" on public.business_settings for all using (public.is_business_member(business_id));
create policy "categories_isolation" on public.categories for all using (public.is_business_member(business_id));
create policy "products_isolation" on public.products for all using (public.is_business_member(business_id));
create policy "stock_movements_isolation" on public.stock_movements for all using (public.is_business_member(business_id));
create policy "customers_isolation" on public.customers for all using (public.is_business_member(business_id));
create policy "sales_isolation" on public.sales for all using (public.is_business_member(business_id));
create policy "sale_items_isolation" on public.sale_items for all using (public.is_business_member(business_id));
create policy "sale_payments_isolation" on public.sale_payments for all using (public.is_business_member(business_id));
create policy "suppliers_isolation" on public.suppliers for all using (public.is_business_member(business_id));
create policy "purchases_isolation" on public.purchases for all using (public.is_business_member(business_id));
create policy "purchase_items_isolation" on public.purchase_items for all using (public.is_business_member(business_id));
create policy "supplier_payments_isolation" on public.supplier_payments for all using (public.is_business_member(business_id));
create policy "debts_isolation" on public.customer_debts for all using (public.is_business_member(business_id));
create policy "debt_payments_isolation" on public.debt_payments for all using (public.is_business_member(business_id));
create policy "expense_cats_isolation" on public.expense_categories for all using (public.is_business_member(business_id));
create policy "expenses_isolation" on public.expenses for all using (public.is_business_member(business_id));
create policy "cash_tx_isolation" on public.cash_transactions for all using (public.is_business_member(business_id));
create policy "returns_isolation" on public.returns for all using (public.is_business_member(business_id));
create policy "notifications_isolation" on public.notifications for all using (public.is_business_member(business_id));
create policy "audit_logs_isolation" on public.audit_logs for all using (public.is_business_member(business_id));
create policy "sync_queue_isolation" on public.sync_queue for all using (public.is_business_member(business_id));
create policy "subscriptions_owner" on public.subscriptions for select using (user_id = auth.uid());
create policy "sub_payments_owner" on public.subscription_payments for select using (user_id = auth.uid());
