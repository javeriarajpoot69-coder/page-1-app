-- =====================================================================
-- Metro Shoes - File 7: returns and bank-transfer payments (Annexe A9, A13)
-- request_return : customer asks to return an item within 14 days of delivery
-- receive_return : Warehouse staff record the condition and the decision
-- mark_bank_paid : staff record that a bank transfer has arrived
-- =====================================================================

alter table returns add column if not exists customer_id   uuid references profiles(id);
alter table returns add column if not exists status        text not null default 'requested';
alter table returns add column if not exists refund_amount numeric(12,2);
alter table returns add column if not exists received_at   timestamptz;
alter table returns drop constraint if exists returns_status_check;
alter table returns add constraint returns_status_check check (status in ('requested', 'received'));

drop policy if exists "own returns" on returns;
create policy "own returns" on returns for select using (customer_id = auth.uid() or is_staff());

-- ---------- A13: customer asks for a return ----------
create or replace function request_return(p_order_item bigint, p_qty int, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare
  o   orders%rowtype;
  i   order_items%rowtype;
  v_cat text;
  v_already int;
  v_days int := coalesce(get_setting_num('return_days'), 14)::int;
begin
  select * into i from order_items where id = p_order_item;
  select * into o from orders where id = i.order_id and customer_id = auth.uid() for update;
  if not found then raise exception 'Order not found.'; end if;
  if o.delivered_at is null or o.status not in ('delivered', 'return_requested', 'return_received') then
    raise exception 'Only delivered orders can be returned.';
  end if;
  if o.delivered_at < now() - make_interval(days => v_days) then
    raise exception 'The 14-day return period for this order has ended.';
  end if;

  select c.slug into v_cat from variants v join products p on p.id = v.product_id
  join categories c on c.id = p.category_id where v.id = i.variant_id;
  if v_cat = 'jewellery' then
    raise exception 'Earrings and other pierced jewellery cannot be returned for hygiene reasons.';
  end if;

  if coalesce(trim(p_reason), '') = '' then raise exception 'Please tell us why you are returning the item.'; end if;
  select coalesce(sum(quantity), 0) into v_already from returns where order_item_id = p_order_item;
  if p_qty < 1 or p_qty + v_already > i.quantity then
    raise exception 'You can return up to % of this item.', i.quantity - v_already;
  end if;

  insert into returns (order_item_id, quantity, reason, customer_id) values (p_order_item, p_qty, trim(p_reason), auth.uid());
  if o.status <> 'return_requested' then
    perform set_order_status(o.id, 'return_requested', 'Customer requested a return: ' || trim(p_reason));
  end if;
  insert into staff_notifications (type, message, order_id)
  values ('return', 'Return requested for order ' || o.order_number, o.id);
end $$;

-- ---------- A13: staff receive the parcel back ----------
create or replace function receive_return(p_return bigint, p_condition text, p_decision text)
returns void language plpgsql security definer set search_path = public as $$
declare
  r  returns%rowtype;
  i  order_items%rowtype;
  o  orders%rowtype;
  v_refund numeric;
  v_open int;
begin
  if coalesce(current_role_name(), '') not in ('warehouse', 'admin') then
    raise exception 'Only Warehouse staff or an Administrator can receive returns.';
  end if;
  select * into r from returns where id = p_return for update;
  if not found or r.status <> 'requested' then raise exception 'This return has already been received.'; end if;
  select * into i from order_items where id = r.order_item_id;
  select * into o from orders where id = i.order_id for update;

  if p_condition not in ('resellable', 'damaged', 'faulty') then raise exception 'Please choose the condition.'; end if;
  if p_decision not in ('refund', 'store_credit', 'exchange', 'rejected') then raise exception 'Please choose a decision.'; end if;
  -- sale items: exchange or store credit only
  if i.is_sale_item and p_decision = 'refund' then
    raise exception 'Sale items can only be exchanged or refunded as store credit.';
  end if;

  -- refund value of the returned units (after their own discount);
  -- delivery is refunded only if the item is faulty
  v_refund := case when p_decision in ('refund', 'store_credit')
                   then round(i.unit_price * r.quantity - i.line_discount * r.quantity / i.quantity, 2)
                        + case when p_condition = 'faulty' then o.delivery_charge else 0 end
                   else 0 end;

  update returns set status = 'received', condition = p_condition, decision = p_decision,
                     refund_amount = v_refund, received_at = now()
  where id = p_return;

  -- only resellable items go back into stock (A12)
  if p_condition = 'resellable' then
    update stock set on_hand = on_hand + r.quantity, updated_at = now() where variant_id = i.variant_id;
    insert into stock_movements (variant_id, change_qty, reason, note, actor_id, order_number)
    values (i.variant_id, r.quantity, 'return', 'Return received in resellable condition', auth.uid(), o.order_number);
  end if;

  select count(*) into v_open from returns x join order_items y on y.id = x.order_item_id
  where y.order_id = o.id and x.status = 'requested';
  if v_open = 0 then
    if p_decision = 'refund' then
      update orders set payment_status = 'refunded' where id = o.id;
      perform set_order_status(o.id, 'refunded',
        'Refund of ' || to_char(v_refund, 'FM999,999,990.00') || ' ' || o.currency || ' to the original payment method');
    else
      perform set_order_status(o.id, 'return_received', 'Return received: ' || replace(p_decision, '_', ' '));
    end if;
  end if;
end $$;

-- ---------- A9: bank transfer received ----------
create or replace function mark_bank_paid(p_order bigint)
returns void language plpgsql security definer set search_path = public as $$
begin
  if coalesce(current_role_name(), '') not in ('order_handler', 'admin') then
    raise exception 'Only an Order Handler or Administrator can record payments.';
  end if;
  update orders set payment_status = 'paid'
  where id = p_order and payment_method = 'bank_transfer' and payment_status = 'pending';
  if not found then raise exception 'This order is not waiting for a bank transfer.'; end if;
  insert into order_status_history (order_id, old_status, new_status, staff_id, note)
  select id, status, status, auth.uid(), 'Bank transfer received' from orders where id = p_order;
end $$;

do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke execute on function request_return(bigint, int, text) from public, anon;
    revoke execute on function receive_return(bigint, text, text) from public, anon;
    revoke execute on function mark_bank_paid(bigint) from public, anon;
    grant execute on function request_return(bigint, int, text) to authenticated;
    grant execute on function receive_return(bigint, text, text) to authenticated;
    grant execute on function mark_bank_paid(bigint) to authenticated;
    grant select on returns to authenticated;
  end if;
end $$;
