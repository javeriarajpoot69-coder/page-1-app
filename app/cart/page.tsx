'use client';

// Cart page (Annexe A3, A4, A6):
// - shows each item with size, colour and price in PKR or GBP
// - re-checks live stock every time the cart is viewed and fixes quantities
// - lets the customer change quantity or remove an item
// - checks a promo code through the secure validate_promo database function
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/app/lib/supabase/client';
import { formatMoney, type Currency } from '@/app/lib/format';
import { pkrToGbp } from '@/app/lib/pricing';
import { useRegion } from '@/app/lib/region';

type CartLine = { variant_id: number; qty: number };
type StockRow = { on_hand: number; reserved: number };
type ProductRow = { name: string; product_code: string; price_pkr: number; sale_price_pkr: number | null; image_url: string | null };
type VariantRow = {
  id: number;
  sku: string;
  size: string | null;
  colour: string | null;
  products: ProductRow | ProductRow[] | null;
  stock: StockRow | StockRow[] | null;
};
type Line = {
  variantId: number;
  name: string;
  productCode: string;
  image: string | null;
  size: string | null;
  colour: string | null;
  unitPkr: number;
  onSale: boolean;
  available: number;
  qty: number;
};
type Promo = { code: string; discountPkr: number };

const CART_KEY = 'metro_cart';
const MAX_PER_ORDER = 5;
const RATE_MAX_AGE_HOURS = 72;

function one<T>(x: T | T[] | null): T | null {
  return Array.isArray(x) ? x[0] ?? null : x;
}

function readCart(): CartLine[] {
  try {
    return JSON.parse(localStorage.getItem(CART_KEY) || '[]');
  } catch {
    return [];
  }
}

function saveCart(lines: Line[]) {
  try {
    localStorage.setItem(
      CART_KEY,
      JSON.stringify(lines.map((l) => ({ variant_id: l.variantId, qty: l.qty })))
    );
  } catch {
    // storage full or blocked: the cart still works for this visit
  }
}

export default function CartPage() {
  const supabase = useMemo(() => createClient(), []);
  const [lines, setLines] = useState<Line[]>([]);
  const [loading, setLoading] = useState(true);
  const [notices, setNotices] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [country, setCountry] = useRegion(); // same choice as the header dropdown
  const [rate, setRate] = useState<{ value: number; ageHours: number } | null>(null);
  const [margin, setMargin] = useState(1.02);
  const [promoInput, setPromoInput] = useState('');
  const [promo, setPromo] = useState<Promo | null>(null);
  const [promoMessage, setPromoMessage] = useState('');

  // Load the cart and re-check stock every time the page opens
  useEffect(() => {
    async function load() {
      const cart = readCart();
      if (cart.length === 0) {
        setLoading(false);
        return;
      }

      const ids = cart.map((c) => c.variant_id);
      const [variantsRes, rateRes, marginRes] = await Promise.all([
        supabase
          .from('variants')
          .select('id, sku, size, colour, products(name, product_code, price_pkr, sale_price_pkr, image_url), stock(on_hand, reserved)')
          .in('id', ids),
        supabase.from('exchange_rates').select('pkr_per_gbp, fetched_at').order('fetched_at', { ascending: false }).limit(1),
        supabase.from('settings').select('value').eq('key', 'conversion_margin').maybeSingle(),
      ]);

      if (variantsRes.error) {
        setError('Could not load your cart: ' + variantsRes.error.message);
        setLoading(false);
        return;
      }

      const latest = rateRes.data?.[0];
      if (latest) {
        const ageHours = (Date.now() - new Date(latest.fetched_at).getTime()) / 36e5;
        setRate({ value: Number(latest.pkr_per_gbp), ageHours });
      }
      if (marginRes.data?.value) setMargin(Number(marginRes.data.value));

      const found = (variantsRes.data as VariantRow[]) ?? [];
      const messages: string[] = [];
      const fresh: Line[] = [];

      for (const item of cart) {
        const v = found.find((x) => x.id === item.variant_id);
        const product = v ? one(v.products) : null;
        if (!v || !product) {
          messages.push('An item in your cart is no longer available and was removed.');
          continue;
        }
        const s = one(v.stock);
        const available = s ? Math.max(s.on_hand - s.reserved, 0) : 0;
        const label = `${product.name}${v.size ? ' (size ' + v.size + ')' : ''}${v.colour ? ', ' + v.colour : ''}`;

        if (available <= 0) {
          messages.push(`${label} is now out of stock and was removed from your cart.`);
          continue;
        }
        let qty = Math.min(item.qty, MAX_PER_ORDER);
        if (qty > available) {
          messages.push(`Only ${available} of ${label} left, so the quantity was reduced to ${available}.`);
          qty = available;
        }
        fresh.push({
          variantId: v.id,
          name: product.name,
          productCode: product.product_code,
          image: product.image_url,
          size: v.size,
          colour: v.colour,
          unitPkr: Number(product.sale_price_pkr ?? product.price_pkr),
          onSale: product.sale_price_pkr !== null,
          available,
          qty,
        });
      }

      setLines(fresh);
      saveCart(fresh);
      setNotices(messages);
      setLoading(false);
    }

    load().catch((e) => {
      setError('Something went wrong while loading your cart. Please refresh the page.');
      // NFR10: keep a record of the error
      supabase.from('error_logs').insert({
        level: 'error',
        message: String(e?.message ?? e),
        source: 'client',
        context: { page: 'cart' },
      });
      setLoading(false);
    });
  }, [supabase]);

  const ukBlocked = !rate || rate.ageHours > RATE_MAX_AGE_HOURS;
  const currency: Currency = country === 'UK' ? 'GBP' : 'PKR';

  function price(pkr: number): number {
    if (currency === 'GBP' && rate) return pkrToGbp(pkr, rate.value, margin);
    return pkr;
  }

  const goodsTotal = lines.reduce((sum, l) => sum + price(l.unitPkr) * l.qty, 0);
  const fullPriceTotalPkr = lines.filter((l) => !l.onSale).reduce((sum, l) => sum + l.unitPkr * l.qty, 0);
  const promoDiscount = promo ? price(promo.discountPkr) : 0;
  const totalAfterPromo = Math.max(goodsTotal - promoDiscount, 0);
  const itemCount = lines.reduce((sum, l) => sum + l.qty, 0);

  // A7: estimated delivery (the final amount is worked out at checkout after all discounts)
  const freeFrom = currency === 'GBP' ? 100 : 10000;
  const delivery = currency === 'GBP'
    ? (totalAfterPromo >= 100 ? 0 : totalAfterPromo >= 50 ? 2.99 : 4.99)
    : (totalAfterPromo >= 10000 ? 0 : totalAfterPromo >= 5000 ? 150 : 250);
  const toFree = Math.max(freeFrom - totalAfterPromo, 0);
  const estimatedTotal = totalAfterPromo + delivery;

  function updateQty(variantId: number, qty: number) {
    const next = lines.map((l) => (l.variantId === variantId ? { ...l, qty } : l));
    setLines(next);
    saveCart(next);
    setPromo(null); // cart changed: promo must be checked again
    setPromoMessage(promo ? 'Your cart changed, please apply the promo code again.' : '');
  }

  function removeLine(variantId: number) {
    const next = lines.filter((l) => l.variantId !== variantId);
    setLines(next);
    saveCart(next);
    setPromo(null);
    setPromoMessage('');
  }

  async function applyPromo() {
    const code = promoInput.trim();
    if (!code) {
      setPromoMessage('Please enter a promo code.');
      return;
    }
    const { data, error: rpcError } = await supabase.rpc('validate_promo', {
      p_code: code,
      p_full_price_total_pkr: fullPriceTotalPkr,
    });
    if (rpcError) {
      setPromoMessage('Could not check the promo code. Please try again.');
      return;
    }
    if (data?.ok) {
      setPromo({ code: data.code, discountPkr: Number(data.discount_pkr) });
    } else {
      setPromo(null);
    }
    setPromoMessage(data?.message ?? '');
  }

  if (loading) {
    return (
      <main className="mx-auto max-w-6xl px-6 py-16">
        <div className="h-8 w-48 animate-pulse rounded bg-stone-200" />
        <div className="mt-8 h-32 animate-pulse rounded-2xl bg-stone-200" />
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-stone-50 pb-20">
      <div className="mx-auto max-w-6xl px-6 pt-10">
        <nav className="text-xs uppercase tracking-widest text-stone-500">
          <Link href="/" className="hover:text-rose-700">Home</Link> <span className="mx-2">/</span> <span className="text-stone-900">Cart</span>
        </nav>
        <h1 className="mt-3 font-serif text-4xl text-stone-900">Shopping bag</h1>
        <p className="mt-1 text-sm text-stone-500">{itemCount} {itemCount === 1 ? 'item' : 'items'}</p>

        {error && <p className="mt-6 rounded-xl bg-red-50 p-4 text-sm text-red-700 ring-1 ring-red-200">{error}</p>}

        {notices.length > 0 && (
          <ul className="mt-6 space-y-1 rounded-xl bg-amber-50 p-4 text-sm text-amber-800 ring-1 ring-amber-200">
            {notices.map((n, i) => <li key={i}>{n}</li>)}
          </ul>
        )}

        {lines.length === 0 ? (
          <div className="mt-8 rounded-2xl bg-white px-6 py-20 text-center ring-1 ring-stone-200">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.4} className="mx-auto h-12 w-12 text-stone-300">
              <path d="M6 8h12l-1 13H7L6 8zM9 8V6a3 3 0 0 1 6 0v2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <p className="mt-4 font-serif text-2xl text-stone-900">Your bag is empty</p>
            <p className="mt-1 text-sm text-stone-500">Find something you love and it will appear here.</p>
            <Link href="/#shop"
              className="mt-6 inline-block rounded-full bg-stone-900 px-7 py-3 text-sm font-semibold text-white transition hover:bg-rose-700">
              Start shopping
            </Link>
          </div>
        ) : (
          <div className="mt-8 grid gap-8 lg:grid-cols-3">
            {/* ---------- Items ---------- */}
            <section className="lg:col-span-2">
              <div className="divide-y divide-stone-200 overflow-hidden rounded-2xl bg-white ring-1 ring-stone-200">
                {lines.map((l) => {
                  const maxQty = Math.min(l.available, MAX_PER_ORDER);
                  return (
                    <div key={l.variantId} className="flex gap-5 p-5">
                      <Link href={`/product/${l.productCode}`} className="h-28 w-24 shrink-0 overflow-hidden rounded-xl bg-stone-100">
                        {l.image ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={l.image} alt={l.name} className="h-full w-full object-contain p-1 transition duration-500 hover:scale-105" />
                        ) : (
                          <div className="flex h-full items-center justify-center font-serif text-2xl text-stone-400">{l.name.charAt(0)}</div>
                        )}
                      </Link>

                      <div className="flex flex-1 flex-col justify-between">
                        <div className="flex justify-between gap-4">
                          <div>
                            <Link href={`/product/${l.productCode}`} className="font-medium text-stone-900 hover:text-rose-700">
                              {l.name}
                            </Link>
                            <p className="mt-1 text-xs uppercase tracking-widest text-stone-500">
                              {l.size && `Size ${l.size}`}{l.size && l.colour && ' · '}{l.colour}
                            </p>
                            {l.onSale && (
                              <span className="mt-2 inline-block rounded-full bg-rose-700 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-white">Sale</span>
                            )}
                          </div>
                          <p className="font-semibold text-stone-900">{formatMoney(price(l.unitPkr) * l.qty, currency)}</p>
                        </div>

                        <div className="mt-3 flex items-center justify-between">
                          <div className="flex items-center rounded-full ring-1 ring-stone-300">
                            <button type="button" aria-label="Decrease quantity" disabled={l.qty <= 1}
                              onClick={() => updateQty(l.variantId, l.qty - 1)}
                              className="h-9 w-9 rounded-full text-lg text-stone-700 transition hover:bg-stone-100 disabled:opacity-30">
                              &minus;
                            </button>
                            <span className="w-8 text-center text-sm font-medium">{l.qty}</span>
                            <button type="button" aria-label="Increase quantity" disabled={l.qty >= maxQty}
                              onClick={() => updateQty(l.variantId, l.qty + 1)}
                              className="h-9 w-9 rounded-full text-lg text-stone-700 transition hover:bg-stone-100 disabled:opacity-30">
                              +
                            </button>
                          </div>
                          <div className="text-right">
                            <p className="text-xs text-stone-500">{formatMoney(price(l.unitPkr), currency)} each</p>
                            <button type="button" onClick={() => removeLine(l.variantId)}
                              className="mt-1 text-xs text-stone-500 underline-offset-4 hover:text-red-700 hover:underline">
                              Remove
                            </button>
                          </div>
                        </div>
                        {l.qty >= maxQty && (
                          <p className="mt-2 text-xs text-amber-700">
                            {maxQty === MAX_PER_ORDER ? `Maximum ${MAX_PER_ORDER} per order.` : `Only ${l.available} left in stock.`}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
              <Link href="/#shop" className="mt-5 inline-block text-sm text-stone-600 underline-offset-4 hover:text-rose-700 hover:underline">
                &larr; Continue shopping
              </Link>
            </section>

            {/* ---------- Summary ---------- */}
            <aside className="h-fit space-y-5 rounded-2xl bg-white p-6 ring-1 ring-stone-200 lg:sticky lg:top-32">
              <h2 className="font-serif text-2xl text-stone-900">Order summary</h2>

              {/* Free delivery progress */}
              <div className="rounded-xl bg-stone-50 p-4">
                <p className="text-sm text-stone-700">
                  {toFree > 0
                    ? <>Add <span className="font-semibold">{formatMoney(toFree, currency)}</span> more for free delivery</>
                    : <span className="font-semibold text-emerald-700">You have free delivery!</span>}
                </p>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-stone-200">
                  <div className="h-full rounded-full bg-rose-700 transition-all duration-500"
                    style={{ width: `${Math.min((totalAfterPromo / freeFrom) * 100, 100)}%` }} />
                </div>
              </div>

              <div>
                <label htmlFor="country" className="text-xs font-semibold uppercase tracking-widest text-stone-500">Delivering to</label>
                <select id="country" value={country}
                  onChange={(e) => { setCountry(e.target.value as 'PK' | 'UK'); setPromo(null); setPromoMessage(''); }}
                  className="mt-2 w-full rounded-full border border-stone-300 bg-white px-4 py-2.5 text-sm outline-none focus:border-stone-900">
                  <option value="PK">Pakistan (PKR)</option>
                  <option value="UK" disabled={ukBlocked}>United Kingdom (GBP)</option>
                </select>
                {ukBlocked && (
                  <p className="mt-2 text-xs text-amber-700">UK checkout is unavailable because no up-to-date exchange rate is available.</p>
                )}
                {country === 'UK' && rate && (
                  <p className="mt-2 text-xs text-stone-500">Rate: Rs {rate.value.toFixed(2)} per £1, plus 2% conversion margin.</p>
                )}
              </div>

              <div>
                <label htmlFor="promo" className="text-xs font-semibold uppercase tracking-widest text-stone-500">Promo code</label>
                <div className="mt-2 flex gap-2">
                  <input id="promo" value={promoInput} onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                    onKeyDown={(e) => { if (e.key === 'Enter') applyPromo(); }}
                    placeholder="e.g. WELCOME10"
                    className="w-full rounded-full border border-stone-300 bg-white px-4 py-2.5 text-sm outline-none focus:border-stone-900" />
                  <button type="button" onClick={applyPromo}
                    className="rounded-full bg-stone-900 px-5 text-sm font-semibold text-white transition hover:bg-rose-700">
                    Apply
                  </button>
                </div>
                {promoMessage && (
                  <p className={`mt-2 text-xs ${promo ? 'text-emerald-700' : 'text-red-700'}`}>{promoMessage}</p>
                )}
              </div>

              <dl className="space-y-3 border-t border-stone-200 pt-5 text-sm">
                <div className="flex justify-between">
                  <dt className="text-stone-600">Items ({itemCount})</dt>
                  <dd className="text-stone-900">{formatMoney(goodsTotal, currency)}</dd>
                </div>
                {promo && (
                  <div className="flex justify-between text-emerald-700">
                    <dt>Promo ({promo.code})</dt>
                    <dd>&minus;{formatMoney(promoDiscount, currency)}</dd>
                  </div>
                )}
                <div className="flex justify-between">
                  <dt className="text-stone-600">Estimated delivery</dt>
                  <dd className="text-stone-900">{delivery === 0 ? 'Free' : formatMoney(delivery, currency)}</dd>
                </div>
                <div className="flex justify-between border-t border-stone-200 pt-4 text-base">
                  <dt className="font-semibold text-stone-900">Estimated total</dt>
                  <dd className="font-serif text-xl text-stone-900">{formatMoney(estimatedTotal, currency)}</dd>
                </div>
              </dl>
              <p className="text-xs leading-relaxed text-stone-500">
                Prices include tax. Bundle and loyalty discounts are applied at checkout, which may lower your delivery charge.
              </p>

              {country === 'UK' && ukBlocked ? (
                <button type="button" disabled
                  className="w-full cursor-not-allowed rounded-full bg-stone-300 px-4 py-3.5 text-sm font-semibold text-white">
                  UK checkout unavailable
                </button>
              ) : (
                <Link href="/checkout"
                  className="block w-full rounded-full bg-stone-900 px-4 py-3.5 text-center text-sm font-semibold text-white transition hover:bg-rose-700">
                  Proceed to checkout
                </Link>
              )}

              <p className="flex items-center justify-center gap-2 text-xs text-stone-500">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} className="h-4 w-4">
                  <path d="M6 11V8a6 6 0 0 1 12 0v3M5 11h14v10H5z" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                Secure checkout · Card, cash on delivery or bank transfer
              </p>
            </aside>
          </div>
        )}
      </div>
    </main>
  );
}
