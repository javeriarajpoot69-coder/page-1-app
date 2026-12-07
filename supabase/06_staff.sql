-- =====================================================================
-- Metro Shoes - File 6: back office (Annexe A10, A11, A12, A13, A14)
-- record_contact       : Order Handler records a call/email/SMS and the outcome
-- advance_order        : staff move an order to the NEXT valid stage only
-- cancel_my_order      : customer cancels before Picking and packing
-- cancel_expired_orders: auto-cancel orders not confirmed in time
-- Every change is logged in order_status_history (who + when) and a
-- customer message is recorded in customer_notifications (email + SMS).
-- =====================================================================

-- ---------- Contact outcomes exactly as in A10 ----------
alter table contact_attempts drop constraint if exists contact_attempts_outcome_check;
alter table contact_attempts add constraint contact_attempts_outcome_check
  check (outcome in ('confirmed', 'amended', 'cancelled', 'no_response'));

-- ---------- Messages sent to customers (A10, A11) ----------
-- In this prototype the email/SMS is recorded here instead of being sent
-- through a real email/SMS provider.
create table if not exists customer_notifications (
  id          bigint generated always as identity primary key,
  customer_id uuid not null references profiles(id) on delete cascade,
  order_id    bigint references orders(id) on delete cascade,
  channel     text not null check (channel in ('email', 'sms')),
  message     text not null,
  created_at  timestamptz not null default now()
);
alter table customer_notifications enable row level security;
drop policy if exists "own notifications" on customer_notifications;
create policy "own notifications" on customer_notifications for select
  using (customer_id = auth.uid() or is_staff());

-- What the customer sees for each status (A11)
create or replace function status_text(p_status text)
returns text language sql immutable as $$
  select case p_status
    when 'awaiting_confirmation' then 'Order received – we will contact you to confirm'
    when 'confirmed'          then 'Order confirmed'
    when 'picking_packing'    then 'Being prepared'
    when 'dispatched'         then 'Dispatched'
    when 'out_for_delivery'   then 'Out for delivery'
    when 'delivered'          then 'Delivered'
    when 'not_delivered'      then 'Delivery attempt failed'
    when 'returned_to_sender' then 'Returned to sender'
    when 'cancelled'          then 'Cancelled'
    when 'return_requested'   then 'Return requested'
    when 'return_received'    then 'Return received'
    when 'refunded'           then 'Refunded'
    else p_status end
$$;

-- ---------- One place that changes status, logs it and tells the customer ----------
create or replace function set_order_status(p_order bigint, p_new text, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  o orders%rowtype;
  v_text text;
begin
  select * into o from orders where id = p_order;
  update orders set status = p_new where id = p_order;
  insert into order_status_history (order_id, old_status, new_status, staff_id, note)
  values (p_order, o.status, p_new, auth.uid(), p_note);

  v_text := 'Metro Shoes order ' || o.order_number || ': ' || status_text(p_new)
            || case when p_new = 'dispatched' then ' with ' || coalesce((select courier from orders where id = p_order), '')
                    || ', tracking ' || coalesce((select tracking_number from orders where id = p_order), '') else '' end;
  insert into customer_notifications (customer_id, order_id, channel, message)
  values (o.customer_id, p_order, 'email', v_text), (o.customer_id, p_order, 'sms', v_text);
end $$;

-- ---------- Put stock back for an order ----------
-- before confirmation: release the reservation; after: add back to on hand (A12)
create or replace function restore_order_stock(p_order bigint, p_was_confirmed boolean, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare
  i record;
  v_number text := (select order_number from orders where id = p_order);
begin
  for i in select variant_id, quantity from order_items where order_id = p_order order by variant_id loop
    if p_was_confirmed then
      update stock set on_hand = on_hand + i.quantity, updated_at = now() where variant_id = i.variant_id;
      insert into stock_movements (variant_id, change_qty, reason, note, actor_id, order_number)
      values (i.variant_id, i.quantity, p_reason, 'Order ' || v_number, auth.uid(), v_number);
    else
      perform release_stock(i.variant_id, i.quantity, v_number);
    end if;
  end loop;
end $$;

-- ---------- A10: Order Handler records each contact attempt ----------
create or replace function record_contact(p_order bigint, p_method text, p_outcome text, p_notes text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  o orders%rowtype;
  v_attempts int;
  i record;
begin
  if coalesce(current_role_name(), '') not in ('order_handler', 'admin') then
    raise exception 'Only an Order Handler or Administrator can record contact with customers.';
  end if;
  select * into o from orders where id = p_order for update;
  if not found then raise exception 'Order not found.'; end if;
  if o.status <> 'awaiting_confirmation' then
    raise exception 'This order is not awaiting confirmation.';
  end if;
  if p_method not in ('phone', 'email', 'sms') then raise exception 'Please choose phone, email or SMS.'; end if;
  if p_outcome not in ('confirmed', 'amended', 'cancelled', 'no_response') then raise exception 'Please choose an outcome.'; end if;
  if p_outcome = 'confirmed' and o.payment_method in ('cod', 'bank_transfer') and p_method <> 'phone' then
    raise exception 'Cash-on-delivery and bank-transfer orders must be confirmed by phone.';
  end if;

  select count(*) into v_attempts from contact_attempts where order_id = p_order;
  if v_attempts >= 3 then
    raise exception 'The maximum of 3 contact attempts has been reached.';
  end if;

  insert into contact_attempts (order_id, method, outcome, notes, staff_id)
  values (p_order, p_method, p_outcome, nullif(trim(p_notes), ''), auth.uid());

  if p_outcome = 'confirmed' then
    -- stock is now deducted permanently
    for i in select variant_id, quantity from order_items where order_id = p_order order by variant_id loop
      perform commit_stock(i.variant_id, i.quantity, o.order_number);
    end loop;
    perform set_order_status(p_order, 'confirmed', 'Confirmed by ' || p_method);
  elsif p_outcome = 'cancelled' then
    perform restore_order_stock(p_order, false, 'release');
    if o.payment_status = 'paid' then update orders set payment_status = 'refunded' where id = p_order; end if;
    perform set_order_status(p_order, 'cancelled', 'Cancelled by customer during confirmation call');
  end if;

  return jsonb_build_object('attempts', v_attempts + 1);
end $$;

-- ---------- A11: move an order to the next stage ----------
create or replace function advance_order(p_order bigint, p_new text, p_courier text default null,
                                         p_tracking text default null, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  o orders%rowtype;
  v_role text := coalesce(current_role_name(), '');
begin
  if v_role not in ('warehouse', 'admin') then
    raise exception 'Only Warehouse/Dispatch staff or an Administrator can update this order.';
  end if;
  select * into o from orders where id = p_order for update;
  if not found then raise exception 'Order not found.'; end if;

  -- the only allowed moves
  if not ((o.status = 'confirmed'        and p_new = 'picking_packing')
       or (o.status = 'picking_packing'  and p_new = 'dispatched')
       or (o.status = 'dispatched'       and p_new = 'out_for_delivery')
       or (o.status = 'out_for_delivery' and p_new in ('delivered', 'not_delivered'))
       or (o.status = 'not_delivered'    and p_new in ('out_for_delivery', 'returned_to_sender'))) then
    raise exception 'An order cannot go from "%" to "%".', status_text(o.status), status_text(p_new);
  end if;

  if p_new = 'dispatched' then
    if coalesce(trim(p_courier), '') = '' or coalesce(trim(p_tracking), '') = '' then
      raise exception 'Please enter the courier name and tracking number.';
    end if;
    update orders set courier = trim(p_courier), tracking_number = trim(p_tracking) where id = p_order;
  end if;

  if p_new = 'not_delivered' then
    if coalesce(trim(p_note), '') = '' then raise exception 'Please give the reason the delivery failed.'; end if;
    update orders set delivery_attempts = delivery_attempts + 1 where id = p_order;
  end if;

  if p_new = 'out_for_delivery' and o.status = 'not_delivered' and o.delivery_attempts >= 3 then
    raise exception 'Three delivery attempts have failed. Mark the order as returned to sender.';
  end if;

  if p_new = 'delivered' then
    update orders set delivered_at = now(),
      payment_status = case when payment_method = 'cod' then 'cash_collected' else payment_status end
    where id = p_order;
  end if;

  if p_new = 'returned_to_sender' then
    perform restore_order_stock(p_order, true, 'returned_to_sender');
    if o.payment_status = 'paid' then update orders set payment_status = 'refunded' where id = p_order; end if;
  end if;

  perform set_order_status(p_order, p_new, nullif(trim(p_note), ''));
end $$;

-- ---------- A13: customer cancels before Picking and packing ----------
create or replace function cancel_my_order(p_order_number text)
returns void language plpgsql security definer set search_path = public as $$
declare
  o orders%rowtype;
begin
  select * into o from orders where order_number = p_order_number and customer_id = auth.uid() for update;
  if not found then raise exception 'Order not found.'; end if;
  if o.status not in ('awaiting_confirmation', 'confirmed') then
    raise exception 'This order is already being prepared. Please contact Metro Shoes to cancel it.';
  end if;
  perform restore_order_stock(o.id, o.status = 'confirmed', 'adjustment');
  if o.payment_status = 'paid' then update orders set payment_status = 'refunded' where id = o.id; end if;
  perform set_order_status(o.id, 'cancelled', 'Cancelled by customer online');
end $$;

-- ---------- A10: cancel orders not confirmed within 24 h (48 h bank transfer) ----------
create or replace function cancel_expired_orders()
returns int language plpgsql security definer set search_path = public as $$
declare
  o record;
  n int := 0;
begin
  for o in select id, payment_status from orders
           where status = 'awaiting_confirmation' and confirm_deadline < now()
           for update skip locked loop
    perform restore_order_stock(o.id, false, 'release');
    if o.payment_status = 'paid' then update orders set payment_status = 'refunded' where id = o.id; end if;
    perform set_order_status(o.id, 'cancelled', 'Cancelled automatically: not confirmed in time');
    n := n + 1;
  end loop;
  return n;
end $$;

-- ---------- Who may call what ----------
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke execute on function set_order_status(bigint, text, text) from public, anon, authenticated;
    revoke execute on function restore_order_stock(bigint, boolean, text) from public, anon, authenticated;
    revoke execute on function record_contact(bigint, text, text, text) from public, anon;
    revoke execute on function advance_order(bigint, text, text, text, text) from public, anon;
    revoke execute on function cancel_my_order(text) from public, anon;
    revoke execute on function cancel_expired_orders() from public, anon;
    grant execute on function record_contact(bigint, text, text, text) to authenticated;
    grant execute on function advance_order(bigint, text, text, text, text) to authenticated;
    grant execute on function cancel_my_order(text) to authenticated;
    grant execute on function cancel_expired_orders() to authenticated;
    grant select on customer_notifications to authenticated;
  end if;
end $$;
