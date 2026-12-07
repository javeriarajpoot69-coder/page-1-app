-- =====================================================================
-- Metro Shoes e-commerce - Step 1: starter data
-- Run AFTER 01_schema.sql and 02_functions.sql
-- =====================================================================

-- ---------- Settings (Annexe A values, editable by admin) ----------
insert into settings (key, value, description) values
 ('conversion_margin',        '1.02',   'GBP price = (PKR / rate) x this'),
 ('rate_max_age_hours',       '72',     'Older rate disables UK checkout'),
 ('rate_lock_minutes',        '30',     'Rate locked when checkout starts'),
 ('tax_rate_pk',              '18',     'Pakistan sales tax %, included in price'),
 ('tax_rate_uk',              '20',     'UK VAT %, included in price'),
 ('discount_cap_percent',     '30',     'Max combined bundle + loyalty + promo'),
 ('bundle_discount_percent',  '10',     'Cheapest full-price handbag with full-price shoes'),
 ('loyalty_silver_percent',   '5',      'Silver tier discount'),
 ('loyalty_gold_percent',     '10',     'Gold tier discount'),
 ('max_units_per_variant',    '5',      'Per order'),
 ('order_min_pkr',            '1500',   'Pakistan minimum goods total'),
 ('order_max_pkr',            '500000', 'Pakistan maximum goods total'),
 ('order_min_gbp',            '10',     'UK minimum goods total'),
 ('order_max_gbp',            '2000',   'UK maximum goods total'),
 ('cod_max_pkr',              '50000',  'Cash on delivery limit'),
 ('cod_fee_pkr',              '100',    'Cash on delivery fee'),
 ('confirm_hours',            '24',     'Auto-cancel if not confirmed'),
 ('confirm_hours_bank',       '48',     'Bank transfer payment window'),
 ('low_stock_threshold',      '5',      'Low-stock alert level'),
 ('return_days',              '14',     'Return window after delivery'),
 ('cart_save_days',           '30',     'Logged-in cart kept for')
on conflict (key) do nothing;

insert into exchange_rates (pkr_per_gbp, source) values (375.0000, 'manual seed');

-- ---------- Categories ----------
insert into categories (name, slug, sort) values
 ('Shoes', 'shoes', 1), ('Handbags', 'handbags', 2), ('Accessories', 'accessories', 3);

insert into categories (name, slug, parent_id, sort)
select v.name, v.slug, c.id, v.sort
from (values
  ('Heels','heels','shoes',1), ('Flats','flats','shoes',2), ('Sandals','sandals','shoes',3),
  ('Sneakers','sneakers','shoes',4), ('Boots','boots','shoes',5), ('Bridal & Formal','bridal-formal','shoes',6),
  ('Totes','totes','handbags',1), ('Clutches','clutches','handbags',2), ('Shoulder Bags','shoulder-bags','handbags',3),
  ('Crossbody Bags','crossbody-bags','handbags',4), ('Backpacks','backpacks','handbags',5),
  ('Wallets','wallets','accessories',1), ('Belts','belts','accessories',2), ('Sunglasses','sunglasses','accessories',3),
  ('Scarves','scarves','accessories',4), ('Jewellery','jewellery','accessories',5), ('Shoe Care','shoe-care','accessories',6)
) as v(name, slug, parent_slug, sort)
join categories c on c.slug = v.parent_slug;

-- ---------- Sample products ----------
insert into products (category_id, product_code, name, description, product_type, price_pkr, sale_price_pkr)
select c.id, v.code, v.name, v.descr, v.ptype, v.price, v.sale
from (values
  ('heels',        'MS-HL-001', 'Classic Block Heels',  'Comfortable 3-inch block heels for everyday wear.', 'shoe',      8500.00,  null),
  ('flats',        'MS-FL-001', 'Embroidered Khussa Flats', 'Hand-embroidered flats with cushioned sole.',  'shoe',      4500.00,  3600.00),
  ('boots',        'MS-BT-001', 'Ankle Boots',          'Faux-leather ankle boots with side zip.',          'shoe',      15000.00, null),
  ('sneakers',     'MS-SN-001', 'Everyday Sneakers',    'Lightweight white sneakers.',                      'shoe',      7000.00,  null),
  ('totes',        'MS-TT-001', 'Leather Tote',         'Spacious tote with inner zip pocket.',             'handbag',   12000.00, null),
  ('clutches',     'MS-CL-001', 'Evening Clutch',       'Beaded clutch with chain strap.',                  'handbag',   9000.00,  null),
  ('scarves',      'MS-SC-001', 'Printed Silk Scarf',   'Soft printed scarf.',                              'accessory', 1500.00,  1200.00),
  ('jewellery',    'MS-JW-001', 'Pearl Stud Earrings',  'Pierced earrings - not returnable.',               'accessory', 2500.00,  null)
) as v(cat, code, name, descr, ptype, price, sale)
join categories c on c.slug = v.cat;

-- ---------- Variants + stock ----------
-- Shoes: sizes 36-40 in two colours; bags/accessories: one size, colours
insert into variants (product_id, sku, size, colour, material)
select p.id, p.product_code || '-' || s.size || '-' || left(upper(col.colour), 3), s.size, col.colour, 'Synthetic'
from products p
cross join (values ('36'),('37'),('38'),('39'),('40')) as s(size)
cross join (values ('Black'),('Beige')) as col(colour)
where p.product_type = 'shoe';

insert into variants (product_id, sku, size, colour, material)
select p.id, p.product_code || '-' || left(upper(col.colour), 3), null, col.colour, 'Mixed'
from products p
cross join (values ('Black'),('Tan')) as col(colour)
where p.product_type <> 'shoe';

-- Random-looking but repeatable stock: some variants low, one out of stock
insert into stock (variant_id, on_hand, reserved)
select v.id,
       case when v.id % 9 = 0 then 0 when v.id % 4 = 0 then 3 else 12 end,
       0
from variants v;

-- ---------- Promo codes ----------
insert into promo_codes (code, discount_type, value, min_spend_pkr, ends_at, max_uses) values
 ('WELCOME10', 'percent', 10, 3000, now() + interval '1 year', 500),
 ('FLAT500',   'fixed',  500, 5000, now() + interval '1 year', 200),
 ('EXPIRED5',  'percent',  5,    0, now() - interval '1 day',  100);
