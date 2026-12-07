-- =====================================================================
-- Metro Shoes e-commerce - Step 1: database schema
-- Run this whole file once in Supabase: Dashboard > SQL Editor > New query
-- =====================================================================

-- ---------- Settings (Annexe A values an administrator can change) ----------
create table if not exists settings (
  key         text primary key,
  value       jsonb not null,
  description text,
  updated_at  timestamptz not null default now()
);

-- ---------- Users ----------
-- Supabase Auth keeps email + password in auth.users.
-- This table keeps the extra profile data and the role.
create table if not exists profiles (
  id            uuid primary key references auth.users(id) on delete cascade,
  full_name     text not null default '',
  mobile        text,
  region        text not null default 'PK' check (region in ('PK', 'UK')),
  role          text not null default 'customer'
                check (role in ('customer', 'order_handler', 'warehouse', 'admin')),
  loyalty_tier  text not null default 'Bronze' check (loyalty_tier in ('Bronze', 'Silver', 'Gold')),
  created_at    timestamptz not null default now()
);

create table if not exists addresses (
  id          bigint generated always as identity primary key,
  customer_id uuid not null references profiles(id) on delete cascade,
  label       text default 'Home',
  line1       text not null,
  line2       text,
  city        text not null,
  province    text,            -- required for Pakistan
  postcode    text,            -- required for UK
  country     text not null check (country in ('PK', 'UK')),
  created_at  timestamptz not null default now(),
  check (country <> 'PK' or province is not null),
  check (country <> 'UK' or postcode is not null)
);

-- ---------- Catalogue ----------
create table if not exists categories (
  id        bigint generated always as identity primary key,
  name      text not null,
  slug      text not null unique,
  parent_id bigint references categories(id) on delete restrict,
  sort      int not null default 0
);

create table if not exists products (
  id             bigint generated always as identity primary key,
  category_id    bigint not null references categories(id),
  product_code   text not null unique,
  name           text not null,
  description    text,
  product_type   text not null check (product_type in ('shoe', 'handbag', 'accessory')),
  price_pkr      numeric(12,2) not null check (price_pkr > 0),
  sale_price_pkr numeric(12,2) check (sale_price_pkr is null or (sale_price_pkr > 0 and sale_price_pkr < price_pkr)),
  image_url      text,
  is_active      boolean not null default true,
  created_at     timestamptz not null default now()
);

create table if not exists variants (
  id         bigint generated always as identity primary key,
  product_id bigint not null references products(id) on delete cascade,
  sku        text not null unique,
  size       text,
  colour     text,
  material   text
);

-- One stock record per variant (shared by website and store POS)
create table if not exists stock (
  variant_id bigint primary key references variants(id) on delete cascade,
  on_hand    int not null default 0 check (on_hand >= 0),
  reserved   int not null default 0 check (reserved >= 0),
  updated_at timestamptz not null default now(),
  check (reserved <= on_hand)
);

-- Available = on hand - reserved
create or replace view stock_available as
select s.variant_id,
       s.on_hand,
       s.reserved,
       (s.on_hand - s.reserved) as available
from stock s;

create table if not exists stock_movements (
  id           bigint generated always as identity primary key,
  variant_id   bigint not null references variants(id) on delete cascade,
  change_qty   int not null,           -- + adds to on_hand, - removes
  reserved_qty int not null default 0, -- change to reserved
  reason       text not null check (reason in
               ('reserve', 'release', 'confirm', 'return', 'supplier_delivery',
                'pos_sale', 'adjustment', 'returned_to_sender')),
  note         text,
  actor_id     uuid,
  order_number text,
  created_at   timestamptz not null default now()
);

-- ---------- Customer extras ----------
create table if not exists carts (
  customer_id uuid primary key references profiles(id) on delete cascade,
  items       jsonb not null default '[]'::jsonb,   -- [{variant_id, qty}]
  updated_at  timestamptz not null default now()    -- saved 30 days
);

create table if not exists wishlists (
  customer_id uuid not null references profiles(id) on delete cascade,
  product_id  bigint not null references products(id) on delete cascade,
  added_at    timestamptz not null default now(),
  primary key (customer_id, product_id)
);

-- ---------- Promotions ----------
create table if not exists promo_codes (
  id                 bigint generated always as identity primary key,
  code               text not null unique,
  discount_type      text not null check (discount_type in ('percent', 'fixed')),
  value              numeric(12,2) not null check (value > 0),
  min_spend_pkr      numeric(12,2) not null default 0,
  starts_at          timestamptz not null default now(),
  ends_at            timestamptz,
  max_uses           int,
  max_uses_per_customer int not null default 1,
  times_used         int not null default 0,
  is_active          boolean not null default true
);

-- ---------- Exchange rates ----------
create table if not exists exchange_rates (
  id               bigint generated always as identity primary key,
  pkr_per_gbp      numeric(12,4) not null check (pkr_per_gbp > 0),
  source           text not null default 'manual',
  fetched_at       timestamptz not null default now()
);

-- ---------- Orders ----------
create sequence if not exists order_daily_seq;

create table if not exists orders (
  id               bigint generated always as identity primary key,
  order_number     text not null unique,
  customer_id      uuid not null references profiles(id),
  country          text not null check (country in ('PK', 'UK')),
  currency         text not null check (currency in ('PKR', 'GBP')),
  rate_pkr_per_gbp numeric(12,4),          -- locked rate (UK only)
  delivery_address jsonb not null,
  goods_total      numeric(12,2) not null,  -- after discounts
  discount_total   numeric(12,2) not null default 0,
  delivery_charge  numeric(12,2) not null default 0,
  cod_fee          numeric(12,2) not null default 0,
  tax_included     numeric(12,2) not null default 0,
  order_total      numeric(12,2) not null,
  promo_code       text,
  payment_method   text not null check (payment_method in ('card', 'cod', 'bank_transfer')),
  payment_status   text not null default 'pending'
                   check (payment_status in ('pending', 'paid', 'refunded', 'cash_collected')),
  gateway_token    text,      -- never the card number
  card_last4       text check (card_last4 is null or card_last4 ~ '^[0-9]{4}$'),
  status           text not null default 'awaiting_confirmation' check (status in
                   ('awaiting_confirmation', 'confirmed', 'picking_packing', 'dispatched',
                    'out_for_delivery', 'delivered', 'not_delivered', 'returned_to_sender',
                    'cancelled', 'return_requested', 'return_received', 'refunded')),
  confirm_deadline timestamptz not null,
  courier          text,
  tracking_number  text,
  delivery_attempts int not null default 0,
  delivered_at     timestamptz,
  created_at       timestamptz not null default now()
);

create table if not exists order_items (
  id             bigint generated always as identity primary key,
  order_id       bigint not null references orders(id) on delete cascade,
  variant_id     bigint not null references variants(id),
  quantity       int not null check (quantity between 1 and 5),
  unit_price     numeric(12,2) not null,   -- in order currency
  line_discount  numeric(12,2) not null default 0,
  is_sale_item   boolean not null default false
);

create table if not exists order_status_history (
  id          bigint generated always as identity primary key,
  order_id    bigint not null references orders(id) on delete cascade,
  old_status  text,
  new_status  text not null,
  staff_id    uuid,
  note        text,
  created_at  timestamptz not null default now()
);

create table if not exists contact_attempts (
  id          bigint generated always as identity primary key,
  order_id    bigint not null references orders(id) on delete cascade,
  method      text not null check (method in ('phone', 'email', 'sms')),
  outcome     text not null check (outcome in ('confirmed', 'cancelled', 'no_answer', 'callback_requested')),
  notes       text,
  staff_id    uuid,
  created_at  timestamptz not null default now()
);

create table if not exists returns (
  id            bigint generated always as identity primary key,
  order_item_id bigint not null references order_items(id),
  quantity      int not null check (quantity > 0),
  reason        text not null,
  condition     text check (condition in ('resellable', 'damaged', 'faulty')),
  decision      text check (decision in ('refund', 'store_credit', 'exchange', 'rejected')),
  created_at    timestamptz not null default now()
);

-- ---------- Notifications for staff dashboard ----------
create table if not exists staff_notifications (
  id         bigint generated always as identity primary key,
  type       text not null,           -- new_order, low_stock, ...
  message    text not null,
  order_id   bigint references orders(id) on delete cascade,
  variant_id bigint references variants(id) on delete cascade,
  is_read    boolean not null default false,
  created_at timestamptz not null default now()
);

-- ---------- Error logging (NFR10) ----------
create table if not exists error_logs (
  id         bigint generated always as identity primary key,
  level      text not null default 'error' check (level in ('info', 'warn', 'error')),
  message    text not null,
  stack      text,
  context    jsonb,          -- route, user id, request data
  source     text not null default 'server' check (source in ('server', 'client', 'local_file_sync')),
  created_at timestamptz not null default now()
);

-- ---------- Useful indexes ----------
create index if not exists idx_products_category on products(category_id);
create index if not exists idx_variants_product  on variants(product_id);
create index if not exists idx_orders_customer   on orders(customer_id);
create index if not exists idx_orders_status     on orders(status);
create index if not exists idx_movements_variant on stock_movements(variant_id);
