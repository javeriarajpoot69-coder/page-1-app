-- Metro Shoes - File 4: promo code check (Annexe A6)
-- Customers cannot read the promo_codes table directly (security policy),
-- so the cart asks this function instead. It only says whether a code is
-- valid and how much it is worth.

create or replace function validate_promo(p_code text, p_full_price_total_pkr numeric)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v promo_codes%rowtype;
  v_cap numeric := coalesce(get_setting_num('discount_cap_percent'), 30);
  v_discount numeric;
begin
  select * into v from promo_codes where upper(code) = upper(trim(p_code));

  if not found or not v.is_active then
    return jsonb_build_object('ok', false, 'message', 'This promo code does not exist.');
  end if;
  if v.starts_at > now() then
    return jsonb_build_object('ok', false, 'message', 'This promo code is not active yet.');
  end if;
  if v.ends_at is not null and v.ends_at < now() then
    return jsonb_build_object('ok', false, 'message', 'This promo code has expired.');
  end if;
  if v.max_uses is not null and v.times_used >= v.max_uses then
    return jsonb_build_object('ok', false, 'message', 'This promo code has been fully used.');
  end if;
  if coalesce(p_full_price_total_pkr, 0) <= 0 then
    return jsonb_build_object('ok', false, 'message', 'Promo codes cannot be used on sale items.');
  end if;
  if p_full_price_total_pkr < v.min_spend_pkr then
    return jsonb_build_object('ok', false, 'message',
      'Spend at least Rs ' || to_char(v.min_spend_pkr, 'FM999,999,990.00') || ' on full-price items to use this code.');
  end if;

  if v.discount_type = 'percent' then
    v_discount := round(p_full_price_total_pkr * v.value / 100, 2);
  else
    v_discount := least(v.value, p_full_price_total_pkr);
  end if;
  -- never more than the overall discount cap
  v_discount := least(v_discount, round(p_full_price_total_pkr * v_cap / 100, 2));

  return jsonb_build_object(
    'ok', true,
    'code', v.code,
    'discount_pkr', v_discount,
    'message', 'Promo code ' || v.code || ' applied.'
  );
end $$;

grant execute on function validate_promo(text, numeric) to anon, authenticated;
