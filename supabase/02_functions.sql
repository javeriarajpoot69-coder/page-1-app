-- =====================================================================
-- Metro Shoes e-commerce - Step 1: functions, triggers and security
-- Run AFTER 01_schema.sql
-- =====================================================================

-- ---------- Helper: read a numeric setting ----------
create or replace function get_setting_num(p_key text)
returns numeric language sql stable as $$
  select (value #>> '{}')::numeric from settings where key = p_key
$$;

-- ---------- Helper: current user's role ----------
create or replace function current_role_name()
returns text language sql stable security definer set search_path = public as $$
  select role from profiles where id = auth.uid()
$$;

create or replace function is_staff()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(current_role_name() in ('order_handler', 'warehouse', 'admin'), false)
$$;

create or replace function is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(current_role_name() = 'admin', false)
$$;

-- ---------- Create a profile automatically when someone signs up ----------
create or replace function handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, full_name, mobile, region)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    new.raw_user_meta_data ->> 'mobile',
    coalesce(new.raw_user_meta_data ->> 'region', 'PK')
  );
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function handle_new_user();

-- ---------- Order number: MS-YYYYMMDD-NNNN (restarts every day) ----------
create table if not exists order_counters (
  day  date primary key,
  last int not null
);

create or replace function next_order_number()
returns text language plpgsql as $$
declare
  v_day date := (now() at time zone 'Asia/Karachi')::date;
  v_n   int;
begin
  insert into order_counters (day, last) values (v_day, 1)
  on conflict (day) do update set last = order_counters.last + 1
  returning last into v_n;
  return 'MS-' || to_char(v_day, 'YYYYMMDD') || '-' || lpad(v_n::text, 4, '0');
end $$;

-- ---------- Stock operations (all atomic, all logged) ----------

-- Reserve stock when an order is placed. Locks the row so two customers
-- cannot take the last unit at the same time. Raises an error if not enough.
create or replace function reserve_stock(p_variant_id bigint, p_qty int, p_order_number text)
returns void language plpgsql as $$
declare
  v_available int;
begin
  select on_hand - reserved into v_available
  from stock where variant_id = p_variant_id
  for update;

  if v_available is null then
    raise exception 'NO_STOCK_RECORD: variant %', p_variant_id;
  end if;
  if v_available < p_qty then
    raise exception 'INSUFFICIENT_STOCK: variant % has % available, % requested',
      p_variant_id, v_available, p_qty;
  end if;

  update stock set reserved = reserved + p_qty, updated_at = now()
  where variant_id = p_variant_id;

  insert into stock_movements (variant_id, change_qty, reserved_qty, reason, order_number, actor_id)
  values (p_variant_id, 0, p_qty, 'reserve', p_order_number, auth.uid());
end $$;

-- Release reserved stock (customer cancels / no confirmation in time)
create or replace function release_stock(p_variant_id bigint, p_qty int, p_order_number text)
returns void language plpgsql as $$
begin
  update stock set reserved = greatest(reserved - p_qty, 0), updated_at = now()
  where variant_id = p_variant_id;

  insert into stock_movements (variant_id, change_qty, reserved_qty, reason, order_number, actor_id)
  values (p_variant_id, 0, -p_qty, 'release', p_order_number, auth.uid());
end $$;

-- Order confirmed: remove from both on_hand and reserved
create or replace function commit_stock(p_variant_id bigint, p_qty int, p_order_number text)
returns void language plpgsql as $$
begin
  update stock
  set on_hand = on_hand - p_qty, reserved = reserved - p_qty, updated_at = now()
  where variant_id = p_variant_id;

  insert into stock_movements (variant_id, change_qty, reserved_qty, reason, order_number, actor_id)
  values (p_variant_id, -p_qty, -p_qty, 'confirm', p_order_number, auth.uid());
end $$;

-- Any other movement: supplier delivery, POS sale, resellable return, manual adjustment
create or replace function adjust_stock(p_variant_id bigint, p_change int, p_reason text, p_note text default null)
returns void language plpgsql as $$
begin
  if p_reason = 'adjustment' and (p_note is null or length(trim(p_note)) = 0) then
    raise exception 'REASON_REQUIRED: manual adjustments need a note';
  end if;

  update stock set on_hand = on_hand + p_change, updated_at = now()
  where variant_id = p_variant_id;

  insert into stock_movements (variant_id, change_qty, reason, note, actor_id)
  values (p_variant_id, p_change, p_reason, p_note, auth.uid());
end $$;

-- ---------- Low-stock alert (A12): available stock 5 or fewer ----------
create or replace function check_low_stock()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_limit int := coalesce(get_setting_num('low_stock_threshold'), 5);
  v_sku text;
begin
  if (new.on_hand - new.reserved) <= v_limit
     and (old.on_hand - old.reserved) > v_limit then
    select sku into v_sku from variants where id = new.variant_id;
    insert into staff_notifications (type, message, variant_id)
    values ('low_stock', 'Low stock: ' || v_sku || ' has ' || (new.on_hand - new.reserved) || ' available',
            new.variant_id);
  end if;
  return new;
end $$;

drop trigger if exists trg_low_stock on stock;
create trigger trg_low_stock
  after update on stock
  for each row execute function check_low_stock();

-- ---------- New-order alert for staff ----------
create or replace function notify_new_order()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into staff_notifications (type, message, order_id)
  values ('new_order', 'New order ' || new.order_number || ' is awaiting confirmation', new.id);
  insert into order_status_history (order_id, old_status, new_status, note)
  values (new.id, null, new.status, 'Order placed');
  return new;
end $$;

drop trigger if exists trg_new_order on orders;
create trigger trg_new_order
  after insert on orders
  for each row execute function notify_new_order();

-- =====================================================================
-- Row Level Security: who can read and change what
-- =====================================================================
alter table settings             enable row level security;
alter table profiles             enable row level security;
alter table addresses            enable row level security;
alter table categories           enable row level security;
alter table products             enable row level security;
alter table variants             enable row level security;
alter table stock                enable row level security;
alter table stock_movements      enable row level security;
alter table carts                enable row level security;
alter table wishlists            enable row level security;
alter table promo_codes          enable row level security;
alter table exchange_rates       enable row level security;
alter table orders               enable row level security;
alter table order_items          enable row level security;
alter table order_status_history enable row level security;
alter table contact_attempts     enable row level security;
alter table returns              enable row level security;
alter table staff_notifications  enable row level security;
alter table error_logs           enable row level security;
alter table order_counters       enable row level security;

-- Catalogue: everyone (including guests) can read; only admin can change
create policy "catalogue read" on categories for select using (true);
create policy "catalogue read" on products   for select using (is_active or is_staff());
create policy "catalogue read" on variants   for select using (true);
create policy "stock read"     on stock      for select using (true);
create policy "settings read"  on settings   for select using (true);
create policy "rates read"     on exchange_rates for select using (true);

create policy "admin write" on categories     for all using (is_admin()) with check (is_admin());
create policy "admin write" on products       for all using (is_admin()) with check (is_admin());
create policy "admin write" on variants       for all using (is_admin()) with check (is_admin());
create policy "admin write" on settings       for all using (is_admin()) with check (is_admin());
create policy "admin write" on promo_codes    for all using (is_admin()) with check (is_admin());
create policy "admin write" on exchange_rates for all using (is_admin()) with check (is_admin());
create policy "staff read"  on promo_codes    for select using (is_staff());
create policy "staff read"  on stock_movements for select using (is_staff());

-- Profiles: own row, staff can read all; only admin can change roles
create policy "own profile read"   on profiles for select using (id = auth.uid() or is_staff());
create policy "own profile update" on profiles for update using (id = auth.uid())
  with check (id = auth.uid() and role = (select role from profiles where id = auth.uid()));
create policy "admin profiles"     on profiles for all using (is_admin()) with check (is_admin());

-- Customer's own data
create policy "own addresses" on addresses for all using (customer_id = auth.uid()) with check (customer_id = auth.uid());
create policy "own cart"      on carts     for all using (customer_id = auth.uid()) with check (customer_id = auth.uid());
create policy "own wishlist"  on wishlists for all using (customer_id = auth.uid()) with check (customer_id = auth.uid());
create policy "staff addresses" on addresses for select using (is_staff());

-- Orders: customer sees own; staff see and update all.
-- Customers never insert directly: orders are created by the place_order function (Step 3).
create policy "own orders"   on orders for select using (customer_id = auth.uid() or is_staff());
create policy "staff orders" on orders for update using (is_staff()) with check (is_staff());
create policy "own items"    on order_items for select
  using (is_staff() or exists (select 1 from orders o where o.id = order_id and o.customer_id = auth.uid()));
create policy "own history"  on order_status_history for select
  using (is_staff() or exists (select 1 from orders o where o.id = order_id and o.customer_id = auth.uid()));
create policy "staff history write" on order_status_history for insert with check (is_staff());
create policy "staff contacts" on contact_attempts for all using (is_staff()) with check (is_staff());
create policy "staff returns"  on returns for all using (is_staff()) with check (is_staff());
create policy "staff notifications" on staff_notifications for all using (is_staff()) with check (is_staff());

-- Error logs: anyone may write a log line, only staff can read them
create policy "write logs" on error_logs for insert with check (true);
create policy "staff read logs" on error_logs for select using (is_staff());

-- ---------- Stock functions must not be called directly from the browser ----------
-- (they will be called inside the secure place_order / staff functions in later steps)
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke execute on function reserve_stock(bigint, int, text) from public, anon, authenticated;
    revoke execute on function release_stock(bigint, int, text) from public, anon, authenticated;
    revoke execute on function commit_stock(bigint, int, text)  from public, anon, authenticated;
    revoke execute on function adjust_stock(bigint, int, text, text) from public, anon, authenticated;
    revoke execute on function next_order_number() from public, anon, authenticated;
  end if;
end $$;
