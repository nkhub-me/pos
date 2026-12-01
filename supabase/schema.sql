-- Skema PostgreSQL / Supabase untuk POS Kasir UMKM
-- Jalankan di SQL Editor Supabase atau migrasi database.

create extension if not exists "pgcrypto";

create table if not exists public.pos_users (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  email text not null unique,
  password_hash text not null,
  role text not null check (role in ('Admin', 'Kasir')),
  active boolean not null default true,
  must_change_password boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.pos_products (
  id text primary key,
  sku text not null unique,
  name text not null,
  category text not null,
  cost_price bigint not null default 0 check (cost_price >= 0),
  sell_price bigint not null check (sell_price > 0),
  stock integer not null default 0 check (stock >= 0),
  min_stock integer not null default 5 check (min_stock >= 0),
  updated_at timestamptz not null default now()
);

create table if not exists public.pos_sales (
  id text primary key,
  sale_date date not null default current_date,
  timestamp timestamptz not null default now(),
  customer_name text not null default 'Pelanggan Umum',
  cashier_id text,
  cashier_name text,
  payment_method text not null default 'Tunai' check (payment_method in ('Tunai', 'QRIS', 'Transfer')),
  subtotal bigint not null default 0 check (subtotal >= 0),
  discount bigint not null default 0 check (discount >= 0),
  tax_rate numeric(5,2) not null default 0 check (tax_rate >= 0),
  tax_amount bigint not null default 0 check (tax_amount >= 0),
  cash_received bigint not null default 0 check (cash_received >= 0),
  change_amount bigint not null default 0 check (change_amount >= 0),
  total_amount bigint not null default 0 check (total_amount >= 0),
  total_cost bigint not null default 0 check (total_cost >= 0),
  items jsonb not null default '[]'::jsonb
);

create index if not exists idx_pos_products_category on public.pos_products (category);
create index if not exists idx_pos_products_stock on public.pos_products (stock);
create index if not exists idx_pos_sales_sale_date on public.pos_sales (sale_date desc);
create index if not exists idx_pos_sales_cashier_id on public.pos_sales (cashier_id);
create index if not exists idx_pos_sales_payment_method on public.pos_sales (payment_method);

-- Aktifkan Row Level Security (RLS)
alter table public.pos_users enable row level security;
alter table public.pos_products enable row level security;
alter table public.pos_sales enable row level security;

-- Contoh kebijakan dasar untuk pengguna terautentikasi (sesuaikan dengan claims/role proyek Anda)
create policy "Authenticated users can read products"
  on public.pos_products for select
  to authenticated
  using (true);

create policy "Authenticated users can update product stock"
  on public.pos_products for update
  to authenticated
  using (true)
  with check (true);

create policy "Authenticated users can insert sales"
  on public.pos_sales for insert
  to authenticated
  with check (true);

create policy "Authenticated users can read sales"
  on public.pos_sales for select
  to authenticated
  using (true);
