-- =====================================================================
-- Metro Shoes - File 5: checkout (Annexe A4-A10, A12)
-- quote_order  : works out every price, discount, delivery charge and tax
--                for the checkout page (nothing is saved)
-- place_order  : checks everything again, reserves the stock and creates
--                the order in ONE transaction (all or nothing)
-- All money is worked out here, on the server, so a customer cannot
-- change a price in the browser.
-- =====================================================================

create or replace function calc_order(
  p_customer uuid,
  p_items    jsonb,          -- [{"variant_id": 1, "qty": 2}, ...]
  p_country  text,           -- 'PK' or 'UK'
  p_promo    text,
  p_payment  text            -- 'card', 'cod', 'bank_transfer' (or null)
) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_currency  text := case when p_country = 'UK' then 'GBP' else 'PKR' end;
  v_rate      numeric;
  v_rate_time timestamptz;
  v_margin    numeric := coalesce(get_setting_num('conversion_margin'), 1.02);
  v_max_qty   int     := coalesce(get_setting_num('max_units_per_variant'), 5);
  v_errors    text[]  := '{}';
  v_lines     jsonb   := '[]';
  r           record;
  v_unit      numeric;
  v_full      numeric := 0;   -- full-price goods (order currency)
  v_full_pkr  numeric := 0;   -- full-price goods in PKR (for promo minimum spend)
  v_sale      numeric := 0;   -- sale goods
  v_bundle    numeric := 0;
  v_bundle_variant bigint;
  v_tier      text := 'Bronze';
  v_loyal_pct numeric := 0;
  v_loyalty   numeric := 0;
  v_promo     promo_codes%rowtype;
  v_promo_amt numeric := 0;
  v_promo_err text;
  v_promo_code text;
  v_used      int;
  v_cap       numeric;
  v_goods     numeric;
  v_delivery  numeric;
  v_cod_fee   numeric := 0;
  v_total     numeric;
  v_tax_rate  numeric;
  v_tax       numeric;
  v_min numeric; v_max numeric;
begin
  if p_country not in ('PK', 'UK') then
    return jsonb_build_object('ok', false, 'errors', jsonb_build_array('Please choose Pakistan or the United Kingdom.'));
  end if;

  -- ---------- A4: exchange rate for UK orders ----------
  if p_country = 'UK' then
    select pkr_per_gbp, fetched_at into v_rate, v_rate_time
    from exchange_rates order by fetched_at desc limit 1;
    if v_rate is null or v_rate_time < now() - make_interval(hours => coalesce(get_setting_num('rate_max_age_hours'), 72)::int) then
      return jsonb_build_object('ok', false, 'errors', jsonb_build_array(
        'UK checkout is unavailable at the moment because no up-to-date exchange rate is available.'));
    end if;
  end if;

  if p_items is null or jsonb_array_length(p_items) = 0 then
    return jsonb_build_object('ok', false, 'errors', jsonb_build_array('Your cart is empty.'));
  end if;

  -- ---------- Lines (duplicates of the same variant are added together) ----------
  for r in
    select i.variant_id, i.qty, v.size, v.colour, v.sku,
           p.name, p.product_code, p.product_type, p.image_url, p.is_active,
           p.price_pkr, p.sale_price_pkr,
           coalesce(s.on_hand - s.reserved, 0) as available
    from (select (e->>'variant_id')::bigint as variant_id, sum((e->>'qty')::int) as qty
          from jsonb_array_elements(p_items) e group by 1) i
    left join variants v on v.id = i.variant_id
    left join products p on p.id = v.product_id
    left join stock s on s.variant_id = v.id
    order by i.variant_id
  loop
    if r.name is null or not r.is_active then
      v_errors := v_errors || 'An item in your cart is no longer sold.';
      continue;
    end if;
    if r.qty < 1 or r.qty > v_max_qty then
      v_errors := v_errors || format('You can order 1 to %s of %s (size %s) per order.', v_max_qty, r.name, coalesce(r.size, '-'));
    end if;
    if r.available < r.qty then
      v_errors := v_errors || format('Sorry, only %s of %s (%s) left in stock.', greatest(r.available, 0), r.name,
                                     concat_ws(', ', 'size ' || r.size, r.colour));
    end if;

    -- price in the order currency, rounded half-up to 2 places
    v_unit := coalesce(r.sale_price_pkr, r.price_pkr);
    if p_country = 'UK' then
      v_unit := round(v_unit / v_rate * v_margin, 2);
    end if;

    if r.sale_price_pkr is null then
      v_full := v_full + v_unit * r.qty;
      v_full_pkr := v_full_pkr + r.price_pkr * r.qty;
    else
      v_sale := v_sale + v_unit * r.qty;
    end if;

    v_lines := v_lines || jsonb_build_object(
      'variant_id', r.variant_id, 'name', r.name, 'product_code', r.product_code,
      'size', r.size, 'colour', r.colour, 'image', r.image_url, 'product_type', r.product_type,
      'qty', r.qty, 'unit_price', v_unit, 'line_total', v_unit * r.qty,
      'is_sale_item', r.sale_price_pkr is not null, 'line_discount', 0);
  end loop;

  -- ---------- A6 step 2: bundle (full-price shoes + full-price handbag) ----------
  if exists (select 1 from jsonb_array_elements(v_lines) l
             where l->>'product_type' = 'shoe' and not (l->>'is_sale_item')::boolean)
  then
    select (l->>'variant_id')::bigint, round((l->>'unit_price')::numeric * coalesce(get_setting_num('bundle_discount_percent'), 10) / 100, 2)
    into v_bundle_variant, v_bundle
    from jsonb_array_elements(v_lines) l
    where l->>'product_type' = 'handbag' and not (l->>'is_sale_item')::boolean
    order by (l->>'unit_price')::numeric asc
    limit 1;
    v_bundle := coalesce(v_bundle, 0);
  end if;

  -- ---------- A6 step 3: loyalty discount on the remaining full-price goods ----------
  if p_customer is not null then
    select coalesce(loyalty_tier, 'Bronze') into v_tier from profiles where id = p_customer;
  end if;
  v_tier := coalesce(v_tier, 'Bronze');
  v_loyal_pct := case v_tier
                   when 'Gold'   then coalesce(get_setting_num('loyalty_gold_percent'), 10)
                   when 'Silver' then coalesce(get_setting_num('loyalty_silver_percent'), 5)
                   else 0 end;
  v_loyalty := round((v_full - v_bundle) * v_loyal_pct / 100, 2);

  -- ---------- A6 step 4: promo code ----------
  if coalesce(trim(p_promo), '') <> '' then
    select * into v_promo from promo_codes where upper(code) = upper(trim(p_promo));
    if not found or not v_promo.is_active then
      v_promo_err := 'This promo code does not exist.';
    elsif v_promo.starts_at > now() then
      v_promo_err := 'This promo code is not active yet.';
    elsif v_promo.ends_at is not null and v_promo.ends_at < now() then
      v_promo_err := 'This promo code has expired.';
    elsif v_promo.max_uses is not null and v_promo.times_used >= v_promo.max_uses then
      v_promo_err := 'This promo code has been fully used.';
    elsif v_full <= 0 then
      v_promo_err := 'Promo codes cannot be used on sale items.';
    elsif v_full_pkr < v_promo.min_spend_pkr then
      v_promo_err := 'Spend at least Rs ' || to_char(v_promo.min_spend_pkr, 'FM999,999,990.00') || ' on full-price items to use this code.';
    else
      select count(*) into v_used from orders
      where customer_id = p_customer and upper(promo_code) = upper(v_promo.code) and status <> 'cancelled';
      if p_customer is not null and v_used >= v_promo.max_uses_per_customer then
        v_promo_err := 'You have already used this promo code.';
      end if;
    end if;

    if v_promo_err is null then
      v_promo_code := v_promo.code;
      if v_promo.discount_type = 'percent' then
        v_promo_amt := round((v_full - v_bundle - v_loyalty) * v_promo.value / 100, 2);
      elsif p_country = 'UK' then
        v_promo_amt := round(v_promo.value / v_rate, 2);   -- fixed PKR amount converted to GBP
      else
        v_promo_amt := v_promo.value;
      end if;
      v_promo_amt := least(v_promo_amt, v_full - v_bundle - v_loyalty);
    end if;
  end if;

  -- ---------- A6: steps 2-4 together are capped at 30% of full-price goods ----------
  v_cap := round(v_full * coalesce(get_setting_num('discount_cap_percent'), 30) / 100, 2);
  if v_bundle + v_loyalty + v_promo_amt > v_cap then
    v_promo_amt := greatest(v_cap - v_bundle - v_loyalty, 0);
    if v_bundle + v_loyalty > v_cap then
      v_loyalty := greatest(v_cap - v_bundle, 0);
    end if;
  end if;

  v_goods := v_full + v_sale - v_bundle - v_loyalty - v_promo_amt;

  -- ---------- A5: order limits ----------
  if p_country = 'UK' then
    v_min := coalesce(get_setting_num('order_min_gbp'), 10);   v_max := coalesce(get_setting_num('order_max_gbp'), 2000);
  else
    v_min := coalesce(get_setting_num('order_min_pkr'), 1500); v_max := coalesce(get_setting_num('order_max_pkr'), 500000);
  end if;
  if v_goods < v_min then
    v_errors := v_errors || format('The minimum order is %s after discounts.',
      case when p_country = 'UK' then '£' || to_char(v_min, 'FM999,990.00') else 'Rs ' || to_char(v_min, 'FM999,999,990.00') end);
  end if;
  if v_goods > v_max then
    v_errors := v_errors || format('The maximum order is %s after discounts.',
      case when p_country = 'UK' then '£' || to_char(v_max, 'FM999,990.00') else 'Rs ' || to_char(v_max, 'FM999,999,990.00') end);
  end if;

  -- ---------- A7: delivery ----------
  if p_country = 'UK' then
    v_delivery := case when v_goods >= 100 then 0 when v_goods >= 50 then 2.99 else 4.99 end;
  else
    v_delivery := case when v_goods >= 10000 then 0 when v_goods >= 5000 then 150 else 250 end;
  end if;

  -- ---------- A9: payment rules ----------
  if p_payment is not null then
    if p_payment not in ('card', 'cod', 'bank_transfer') then
      v_errors := v_errors || 'Please choose a payment method.'::text;
    elsif p_payment in ('cod', 'bank_transfer') and p_country = 'UK' then
      v_errors := v_errors || 'Cash on delivery and bank transfer are only available in Pakistan.'::text;
    elsif p_payment = 'cod' then
      v_cod_fee := coalesce(get_setting_num('cod_fee_pkr'), 100);
      if v_goods + v_delivery > coalesce(get_setting_num('cod_max_pkr'), 50000) then
        v_errors := v_errors || 'Cash on delivery is only available for orders up to Rs 50,000.00.'::text;
      end if;
    end if;
  end if;

  -- ---------- A8: tax included in the total ----------
  v_total := v_goods + v_delivery + v_cod_fee;
  v_tax_rate := case when p_country = 'UK' then coalesce(get_setting_num('tax_rate_uk'), 20)
                     else coalesce(get_setting_num('tax_rate_pk'), 18) end;
  v_tax := round(v_total * v_tax_rate / (100 + v_tax_rate), 2);

  -- remember which line got the bundle discount
  if v_bundle > 0 then
    select jsonb_agg(case when (l->>'variant_id')::bigint = v_bundle_variant
                          then jsonb_set(l, '{line_discount}', to_jsonb(v_bundle)) else l end)
    into v_lines from jsonb_array_elements(v_lines) l;
  end if;

  return jsonb_build_object(
    'ok', cardinality(v_errors) = 0,
    'errors', to_jsonb(v_errors),
    'country', p_country,
    'currency', v_currency,
    'rate', v_rate,
    'lines', v_lines,
    'full_price_total', v_full,
    'sale_total', v_sale,
    'bundle_discount', v_bundle,
    'loyalty_tier', v_tier,
    'loyalty_percent', v_loyal_pct,
    'loyalty_discount', v_loyalty,
    'promo_code', v_promo_code,
    'promo_discount', v_promo_amt,
    'promo_error', v_promo_err,
    'discount_cap', v_cap,
    'discount_total', v_bundle + v_loyalty + v_promo_amt,
    'goods_total', v_goods,
    'delivery_charge', v_delivery,
    'cod_fee', v_cod_fee,
    'order_total', v_total,
    'tax_rate', v_tax_rate,
    'tax_included', v_tax
  );
end $$;

revoke execute on function calc_order(uuid, jsonb, text, text, text) from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke execute on function calc_order(uuid, jsonb, text, text, text) from anon, authenticated;
  end if;
end $$;

-- ---------- For the checkout page: show the customer the full breakdown ----------
create or replace function quote_order(p_items jsonb, p_country text, p_promo text default null, p_payment text default null)
returns jsonb language sql stable security definer set search_path = public as $$
  select calc_order(auth.uid(), p_items, p_country, p_promo, p_payment)
$$;

-- ---------- Place the order (A10 step 1) ----------
create or replace function place_order(
  p_items        jsonb,
  p_country      text,
  p_address      jsonb,       -- {full_name, phone, line1, line2, city, province, postcode}
  p_payment      text,
  p_promo        text default null,
  p_card_token   text default null,
  p_card_last4   text default null,
  p_save_address boolean default false
) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_user   uuid := auth.uid();
  q        jsonb;
  l        jsonb;
  v_number text;
  v_order  bigint;
  v_avail  int;
  v_addr   jsonb;
  v_hours  int;
begin
  if v_user is null then
    raise exception 'Please log in to place an order.';
  end if;
  if not exists (select 1 from auth.users where id = v_user and email_confirmed_at is not null) then
    raise exception 'Please verify your email address before placing your first order.';
  end if;

  -- ---------- Address (A2) ----------
  v_addr := jsonb_build_object(
    'full_name', trim(coalesce(p_address->>'full_name', '')),
    'phone',     trim(coalesce(p_address->>'phone', '')),
    'line1',     trim(coalesce(p_address->>'line1', '')),
    'line2',     trim(coalesce(p_address->>'line2', '')),
    'city',      trim(coalesce(p_address->>'city', '')),
    'province',  trim(coalesce(p_address->>'province', '')),
    'postcode',  upper(trim(coalesce(p_address->>'postcode', ''))),
    'country',   p_country);
  if v_addr->>'full_name' = '' or v_addr->>'line1' = '' or v_addr->>'city' = '' then
    raise exception 'Please enter the name, address and city for delivery.';
  end if;
  if p_country = 'PK' and v_addr->>'province' = '' then
    raise exception 'Please choose a province for delivery in Pakistan.';
  end if;
  if p_country = 'UK' and v_addr->>'postcode' !~ '^[A-Z]{1,2}[0-9][A-Z0-9]? ?[0-9][A-Z]{2}$' then
    raise exception 'Please enter a valid UK postcode, for example SW1A 1AA.';
  end if;
  if p_country = 'PK' and v_addr->>'phone' !~ '^\+923[0-9]{9}$' then
    raise exception 'Please enter a Pakistan mobile number like +923001234567.';
  end if;
  if p_country = 'UK' and v_addr->>'phone' !~ '^\+447[0-9]{9}$' then
    raise exception 'Please enter a UK mobile number like +447123456789.';
  end if;

  -- ---------- Card (A9): only a token and the last 4 digits ever reach the database ----------
  if p_payment = 'card' and (coalesce(p_card_token, '') = '' or coalesce(p_card_last4, '') !~ '^[0-9]{4}$') then
    raise exception 'The card payment was not completed. Please try again.';
  end if;

  -- ---------- Prices, discounts, limits (worked out again on the server) ----------
  q := calc_order(v_user, p_items, p_country, p_promo, p_payment);
  if q->>'promo_error' is not null then
    raise exception '%', q->>'promo_error';
  end if;
  if not (q->>'ok')::boolean then
    raise exception '%', q->'errors'->>0;
  end if;

  v_number := next_order_number();
  v_hours := case when p_payment = 'bank_transfer'
                  then coalesce(get_setting_num('confirm_hours_bank'), 48)
                  else coalesce(get_setting_num('confirm_hours'), 24) end;

  insert into orders (order_number, customer_id, country, currency, rate_pkr_per_gbp, delivery_address,
                      goods_total, discount_total, delivery_charge, cod_fee, tax_included, order_total,
                      promo_code, payment_method, payment_status, gateway_token, card_last4, confirm_deadline)
  values (v_number, v_user, p_country, q->>'currency', (q->>'rate')::numeric, v_addr,
          (q->>'goods_total')::numeric, (q->>'discount_total')::numeric, (q->>'delivery_charge')::numeric,
          (q->>'cod_fee')::numeric, (q->>'tax_included')::numeric, (q->>'order_total')::numeric,
          q->>'promo_code', p_payment,
          case when p_payment = 'card' then 'paid' else 'pending' end,
          case when p_payment = 'card' then p_card_token end,
          case when p_payment = 'card' then p_card_last4 end,
          now() + make_interval(hours => v_hours))
  returning id into v_order;

  -- ---------- A12: reserve stock. Rows are locked, so if two customers want the
  -- last unit, the first order gets it and the second gets a clear message. ----------
  for l in select * from jsonb_array_elements(q->'lines') order by (value->>'variant_id')::bigint loop
    select on_hand - reserved into v_avail from stock
    where variant_id = (l->>'variant_id')::bigint for update;
    if coalesce(v_avail, 0) < (l->>'qty')::int then
      raise exception 'Sorry, % (%) is no longer available in that quantity. Please update your cart.',
        l->>'name', concat_ws(', ', 'size ' || (l->>'size'), l->>'colour');
    end if;
    perform reserve_stock((l->>'variant_id')::bigint, (l->>'qty')::int, v_number);

    insert into order_items (order_id, variant_id, quantity, unit_price, line_discount, is_sale_item)
    values (v_order, (l->>'variant_id')::bigint, (l->>'qty')::int, (l->>'unit_price')::numeric,
            (l->>'line_discount')::numeric, (l->>'is_sale_item')::boolean);
  end loop;

  if q->>'promo_code' is not null then
    update promo_codes set times_used = times_used + 1 where code = q->>'promo_code';
  end if;

  -- A2: keep up to 5 saved addresses
  if p_save_address and (select count(*) from addresses where customer_id = v_user) < 5 then
    insert into addresses (customer_id, line1, line2, city, province, postcode, country)
    values (v_user, v_addr->>'line1', nullif(v_addr->>'line2', ''), v_addr->>'city',
            nullif(v_addr->>'province', ''), nullif(v_addr->>'postcode', ''), p_country);
  end if;

  return jsonb_build_object('order_number', v_number, 'order_total', q->'order_total', 'currency', q->>'currency');
end $$;

do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke execute on function quote_order(jsonb, text, text, text) from public, anon;
    revoke execute on function place_order(jsonb, text, jsonb, text, text, text, text, boolean) from public, anon;
    grant execute on function quote_order(jsonb, text, text, text) to authenticated;
    grant execute on function place_order(jsonb, text, jsonb, text, text, text, text, boolean) to authenticated;
  end if;
end $$;
