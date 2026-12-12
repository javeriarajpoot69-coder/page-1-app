'use client';

// Checkout page (Annexe A2, A4-A10):
// - customer must be logged in
// - delivery address with Pakistan / UK rules
// - payment: card (test mode), cash on delivery or bank transfer (Pakistan only)
// - every amount comes from the quote_order database function, so the page
//   always shows exactly what the server will charge
// - place_order reserves the stock and creates the order in one transaction
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/app/lib/supabase/client';
import { formatMoney } from '@/app/lib/format';
import { useRegion } from '@/app/lib/region';

type CartLine = { variant_id: number; qty: number };
type QuoteLine = {
  variant_id: number; name: string; size: string | null; colour: string | null; image: string | null;
  qty: number; unit_price: number; line_total: number; is_sale_item: boolean;
};
type Quote = {
  ok: boolean; errors: string[]; currency: 'PKR' | 'GBP'; lines?: QuoteLine[];
  full_price_total: number; sale_total: number; bundle_discount: number;
  loyalty_tier: string; loyalty_percent: number; loyalty_discount: number;
  promo_code: string | null; promo_discount: number; promo_error: string | null;
  goods_total: number; delivery_charge: number; cod_fee: number;
  order_total: number; tax_rate: number; tax_included: number;
};
type Payment = 'card' | 'cod' | 'bank_transfer';

const CART_KEY = 'metro_cart';
const PROVINCES = ['Punjab', 'Sindh', 'Khyber Pakhtunkhwa', 'Balochistan', 'Islamabad Capital Territory', 'Gilgit-Baltistan', 'Azad Jammu and Kashmir'];

function readCart(): CartLine[] {
  try { return JSON.parse(localStorage.getItem(CART_KEY) || '[]'); } catch { return []; }
}

// Luhn check: catches typing mistakes in a card number
function validCardNumber(num: string): boolean {
  const digits = num.replace(/\s/g, '');
  if (!/^\d{16}$/.test(digits)) return false;
  let sum = 0;
  for (let i = 0; i < 16; i++) {
    let d = Number(digits[15 - i]);
    if (i % 2 === 1) { d *= 2; if (d > 9) d -= 9; }
    sum += d;
  }
  return sum % 10 === 0;
}

const input = 'w-full rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm outline-none transition focus:border-stone-900';
const label = 'mb-1.5 block text-xs font-semibold uppercase tracking-widest text-stone-500';

export default function CheckoutPage() {
  const supabase = useMemo(() => createClient(), []);
  const [loading, setLoading] = useState(true);
  const [loggedIn, setLoggedIn] = useState(false);
  const [items, setItems] = useState<CartLine[]>([]);
  const [country, setCountry] = useRegion(); // same choice as the header dropdown
  const [payment, setPayment] = useState<Payment>('card');
  const [promoInput, setPromoInput] = useState('');
  const [promo, setPromo] = useState('');
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoting, setQuoting] = useState(false);

  const [address, setAddress] = useState({ full_name: '', phone: '', line1: '', line2: '', city: '', province: '', postcode: '' });
  const [saveAddress, setSaveAddress] = useState(true);
  const [card, setCard] = useState({ number: '', expiry: '', cvc: '' });

  const [placing, setPlacing] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<{ order_number: string; order_total: number; currency: 'PKR' | 'GBP' } | null>(null);

  // ---------- Who is the customer, and what is in the cart? ----------
  useEffect(() => {
    async function load() {
      const { data } = await supabase.auth.getUser();
      if (!data.user) { setLoading(false); return; }
      setLoggedIn(true);
      const { data: profile } = await supabase.from('profiles').select('full_name, mobile, region').eq('id', data.user.id).single();
      if (profile) {
        setAddress((a) => ({ ...a, full_name: profile.full_name ?? '', phone: profile.mobile ?? '' }));
      }
      setItems(readCart());
      setLoading(false);
    }
    load();
  }, [supabase]);

  // ---------- Ask the server for the exact amounts ----------
  const refreshQuote = useCallback(async () => {
    if (items.length === 0) return;
    setQuoting(true);
    const { data, error: rpcError } = await supabase.rpc('quote_order', {
      p_items: items, p_country: country, p_promo: promo || null, p_payment: payment,
    });
    if (rpcError) setError('Could not work out your order total. Please refresh the page.');
    else setQuote(data as Quote);
    setQuoting(false);
  }, [supabase, items, country, promo, payment]);

  useEffect(() => { refreshQuote(); }, [refreshQuote]);

  // UK customers can only pay by card
  useEffect(() => { if (country === 'UK') setPayment('card'); }, [country]);

  function setField(field: keyof typeof address, value: string) {
    setAddress((a) => ({ ...a, [field]: value }));
  }

  // ---------- Check the form before sending ----------
  function formError(): string {
    if (!address.full_name.trim() || !address.line1.trim() || !address.city.trim()) return 'Please enter your name, address and city.';
    if (country === 'PK' && !address.province) return 'Please choose your province.';
    if (country === 'PK' && !/^\+923\d{9}$/.test(address.phone.trim())) return 'Please enter a Pakistan mobile number like +923001234567.';
    if (country === 'UK' && !/^\+447\d{9}$/.test(address.phone.trim())) return 'Please enter a UK mobile number like +447123456789.';
    if (country === 'UK' && !/^[A-Z]{1,2}\d[A-Z\d]? ?\d[A-Z]{2}$/i.test(address.postcode.trim())) return 'Please enter a valid UK postcode, for example SW1A 1AA.';
    if (payment === 'card') {
      if (!validCardNumber(card.number)) return 'Please check your card number.';
      const m = card.expiry.match(/^(\d{2})\/(\d{2})$/);
      if (!m || Number(m[1]) < 1 || Number(m[1]) > 12) return 'Please enter the expiry date as MM/YY.';
      const expiryEnd = new Date(2000 + Number(m[2]), Number(m[1]), 1);
      if (expiryEnd <= new Date()) return 'This card has expired.';
      if (!/^\d{3,4}$/.test(card.cvc)) return 'Please enter the 3-digit security code.';
    }
    return '';
  }

  async function placeOrder() {
    setError('');
    const problem = formError();
    if (problem) { setError(problem); return; }
    setPlacing(true);

    // Card: in test mode the "gateway" returns a token. The full card number
    // and security code are never sent to our database (A9).
    let token: string | null = null;
    let last4: string | null = null;
    if (payment === 'card') {
      const digits = card.number.replace(/\s/g, '');
      last4 = digits.slice(-4);
      token = 'tok_test_' + Math.random().toString(36).slice(2, 12);
      setCard({ number: '', expiry: '', cvc: '' });
    }

    const { data, error: rpcError } = await supabase.rpc('place_order', {
      p_items: items, p_country: country, p_address: address, p_payment: payment,
      p_promo: promo || null, p_card_token: token, p_card_last4: last4, p_save_address: saveAddress,
    });
    setPlacing(false);

    if (rpcError) {
      setError(rpcError.message);
      supabase.from('error_logs').insert({ level: 'warn', message: rpcError.message, source: 'client', context: { page: 'checkout' } });
      refreshQuote(); // stock may have changed: show the latest amounts
      return;
    }
    localStorage.removeItem(CART_KEY);
    setDone(data);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // ---------- Screens ----------
  if (loading) {
    return <main className="mx-auto max-w-6xl px-6 py-16"><div className="h-8 w-56 animate-pulse rounded bg-stone-200" /></main>;
  }

  if (!loggedIn) {
    return (
      <main className="mx-auto max-w-lg px-6 py-20 text-center">
        <h1 className="font-serif text-3xl text-stone-900">Please log in to check out</h1>
        <p className="mt-2 text-sm text-stone-500">Your bag will be waiting for you.</p>
        <div className="mt-6 flex justify-center gap-3">
          <Link href="/login" className="rounded-full bg-stone-900 px-6 py-2.5 text-sm font-semibold text-white hover:bg-rose-700">Log in</Link>
          <Link href="/register" className="rounded-full px-6 py-2.5 text-sm font-semibold text-stone-900 ring-1 ring-stone-300 hover:ring-stone-900">Register</Link>
        </div>
      </main>
    );
  }

  if (done) {
    return (
      <main className="mx-auto max-w-xl px-6 py-20 text-center">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-3xl text-emerald-700">&#10003;</div>
        <p className="mt-6 text-xs font-semibold uppercase tracking-[0.3em] text-rose-700">Thank you</p>
        <h1 className="mt-2 font-serif text-4xl text-stone-900">Order received</h1>
        <p className="mt-4 text-stone-600">Your order number is</p>
        <p className="mt-1 font-mono text-2xl font-semibold text-stone-900">{done.order_number}</p>
        <p className="mt-4 text-stone-600">Total: <span className="font-semibold">{formatMoney(Number(done.order_total), done.currency)}</span></p>
        <p className="mx-auto mt-6 max-w-md rounded-2xl bg-stone-100 p-4 text-sm text-stone-700">
          Order received &ndash; we will contact you to confirm.
          {payment === 'cod' && ' Our team will call you, as cash-on-delivery orders are confirmed by phone.'}
          {payment === 'bank_transfer' && ' Please make the bank transfer within 48 hours, or the order will be cancelled.'}
        </p>
        <div className="mt-8 flex justify-center gap-3">
          <Link href="/account" className="rounded-full bg-stone-900 px-6 py-2.5 text-sm font-semibold text-white hover:bg-rose-700">View my orders</Link>
          <Link href="/" className="rounded-full px-6 py-2.5 text-sm font-semibold text-stone-900 ring-1 ring-stone-300 hover:ring-stone-900">Continue shopping</Link>
        </div>
      </main>
    );
  }

  if (items.length === 0) {
    return (
      <main className="mx-auto max-w-lg px-6 py-20 text-center">
        <h1 className="font-serif text-3xl text-stone-900">Your bag is empty</h1>
        <Link href="/#shop" className="mt-6 inline-block rounded-full bg-stone-900 px-6 py-2.5 text-sm font-semibold text-white hover:bg-rose-700">Start shopping</Link>
      </main>
    );
  }

  const cur = quote?.currency ?? (country === 'UK' ? 'GBP' : 'PKR');
  const money = (n: number) => formatMoney(Number(n), cur);
  const blocked = !quote || !quote.ok || !!quote.promo_error || quoting || placing;

  return (
    <main className="min-h-screen bg-stone-50 pb-20">
      <div className="mx-auto max-w-6xl px-6 pt-10">
        <nav className="text-xs uppercase tracking-widest text-stone-500">
          <Link href="/cart" className="hover:text-rose-700">Bag</Link> <span className="mx-2">/</span> <span className="text-stone-900">Checkout</span>
        </nav>
        <h1 className="mt-3 font-serif text-4xl text-stone-900">Checkout</h1>

        <div className="mt-8 grid gap-8 lg:grid-cols-5">
          {/* ================= Left: forms ================= */}
          <div className="space-y-6 lg:col-span-3">
            {/* ---- 1. Delivery ---- */}
            <section className="rounded-2xl bg-white p-6 ring-1 ring-stone-200">
              <h2 className="font-serif text-2xl text-stone-900"><span className="mr-2 text-rose-700">1.</span>Delivery</h2>
              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className={label} htmlFor="country">Country</label>
                  <select id="country" className={input} value={country} onChange={(e) => setCountry(e.target.value as 'PK' | 'UK')}>
                    <option value="PK">Pakistan (prices in PKR)</option>
                    <option value="UK">United Kingdom (prices in GBP)</option>
                  </select>
                </div>
                <div>
                  <label className={label} htmlFor="full_name">Full name</label>
                  <input id="full_name" className={input} value={address.full_name} onChange={(e) => setField('full_name', e.target.value)} />
                </div>
                <div>
                  <label className={label} htmlFor="phone">Mobile number</label>
                  <input id="phone" className={input} value={address.phone} placeholder={country === 'UK' ? '+447123456789' : '+923001234567'}
                    onChange={(e) => setField('phone', e.target.value)} />
                </div>
                <div className="sm:col-span-2">
                  <label className={label} htmlFor="line1">Address</label>
                  <input id="line1" className={input} value={address.line1} placeholder="House number and street" onChange={(e) => setField('line1', e.target.value)} />
                </div>
                <div className="sm:col-span-2">
                  <input aria-label="Address line 2" className={input} value={address.line2} placeholder="Area, apartment (optional)" onChange={(e) => setField('line2', e.target.value)} />
                </div>
                <div>
                  <label className={label} htmlFor="city">City</label>
                  <input id="city" className={input} value={address.city} onChange={(e) => setField('city', e.target.value)} />
                </div>
                {country === 'PK' ? (
                  <div>
                    <label className={label} htmlFor="province">Province</label>
                    <select id="province" className={input} value={address.province} onChange={(e) => setField('province', e.target.value)}>
                      <option value="">Choose...</option>
                      {PROVINCES.map((p) => <option key={p} value={p}>{p}</option>)}
                    </select>
                  </div>
                ) : (
                  <div>
                    <label className={label} htmlFor="postcode">Postcode</label>
                    <input id="postcode" className={input} value={address.postcode} placeholder="SW1A 1AA"
                      onChange={(e) => setField('postcode', e.target.value.toUpperCase())} />
                  </div>
                )}
              </div>
              <label className="mt-4 flex cursor-pointer items-center gap-2 text-sm text-stone-700">
                <input type="checkbox" checked={saveAddress} onChange={(e) => setSaveAddress(e.target.checked)} className="h-4 w-4 accent-rose-700" />
                Save this address to my account
              </label>
            </section>

            {/* ---- 2. Payment ---- */}
            <section className="rounded-2xl bg-white p-6 ring-1 ring-stone-200">
              <h2 className="font-serif text-2xl text-stone-900"><span className="mr-2 text-rose-700">2.</span>Payment</h2>
              <div className="mt-5 space-y-3">
                {([
                  { id: 'card', title: 'Debit or credit card', text: 'Pay securely now', show: true },
                  { id: 'cod', title: 'Cash on delivery', text: 'Pay when it arrives. Rs 100 fee, orders up to Rs 50,000', show: country === 'PK' },
                  { id: 'bank_transfer', title: 'Bank transfer', text: 'Pay within 48 hours or the order is cancelled', show: country === 'PK' },
                ] as { id: Payment; title: string; text: string; show: boolean }[]).filter((p) => p.show).map((p) => (
                  <label key={p.id}
                    className={`flex cursor-pointer items-start gap-3 rounded-xl p-4 ring-1 transition ${payment === p.id ? 'bg-stone-50 ring-2 ring-stone-900' : 'ring-stone-200 hover:ring-stone-400'}`}>
                    <input type="radio" name="payment" checked={payment === p.id} onChange={() => setPayment(p.id)} className="mt-1 accent-rose-700" />
                    <span>
                      <span className="block text-sm font-semibold text-stone-900">{p.title}</span>
                      <span className="block text-xs text-stone-500">{p.text}</span>
                    </span>
                  </label>
                ))}
                {country === 'UK' && <p className="text-xs text-stone-500">Cash on delivery and bank transfer are only available in Pakistan.</p>}
              </div>

              {payment === 'card' && (
                <div className="mt-5 rounded-xl bg-stone-50 p-4">
                  <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 ring-1 ring-amber-200">
                    Test mode: no real payment is taken. Use card <span className="font-mono">4242 4242 4242 4242</span>, any future date and any 3 digits.
                  </p>
                  <div className="grid gap-3 sm:grid-cols-4">
                    <div className="sm:col-span-2">
                      <label className={label} htmlFor="cardnum">Card number</label>
                      <input id="cardnum" inputMode="numeric" autoComplete="cc-number" className={input} placeholder="1234 5678 9012 3456" maxLength={19}
                        value={card.number}
                        onChange={(e) => setCard({ ...card, number: e.target.value.replace(/\D/g, '').slice(0, 16).replace(/(\d{4})(?=\d)/g, '$1 ') })} />
                    </div>
                    <div>
                      <label className={label} htmlFor="expiry">Expiry</label>
                      <input id="expiry" inputMode="numeric" autoComplete="cc-exp" className={input} placeholder="MM/YY" maxLength={5}
                        value={card.expiry}
                        onChange={(e) => {
                          const d = e.target.value.replace(/\D/g, '').slice(0, 4);
                          setCard({ ...card, expiry: d.length > 2 ? d.slice(0, 2) + '/' + d.slice(2) : d });
                        }} />
                    </div>
                    <div>
                      <label className={label} htmlFor="cvc">CVC</label>
                      <input id="cvc" inputMode="numeric" autoComplete="cc-csc" type="password" className={input} placeholder="123" maxLength={4}
                        value={card.cvc} onChange={(e) => setCard({ ...card, cvc: e.target.value.replace(/\D/g, '').slice(0, 4) })} />
                    </div>
                  </div>
                </div>
              )}

              {payment === 'bank_transfer' && (
                <div className="mt-5 rounded-xl bg-stone-50 p-4 text-sm text-stone-700">
                  <p className="font-semibold text-stone-900">Bank details (sample)</p>
                  <p className="mt-1">Account title: Metro Shoes &middot; Use your order number as the reference.</p>
                  <p className="mt-1 text-xs text-stone-500">You will see the order number after you place the order.</p>
                </div>
              )}
            </section>
          </div>

          {/* ================= Right: summary ================= */}
          <aside className="h-fit rounded-2xl bg-white p-6 ring-1 ring-stone-200 lg:sticky lg:top-32 lg:col-span-2">
            <h2 className="font-serif text-2xl text-stone-900">Your order</h2>

            <ul className="mt-5 space-y-4">
              {(quote?.lines ?? []).map((l) => (
                <li key={l.variant_id} className="flex gap-3">
                  <div className="relative h-16 w-14 shrink-0 overflow-hidden rounded-lg bg-stone-200">
                    {l.image && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={l.image} alt={l.name} className="h-full w-full object-cover" />
                    )}
                    <span className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full bg-stone-900 text-[10px] font-semibold text-white">{l.qty}</span>
                  </div>
                  <div className="flex-1 text-sm">
                    <p className="font-medium text-stone-900">{l.name}</p>
                    <p className="text-xs text-stone-500">{[l.size && `Size ${l.size}`, l.colour].filter(Boolean).join(' · ')}{l.is_sale_item && ' · Sale'}</p>
                  </div>
                  <p className="text-sm text-stone-900">{money(l.line_total)}</p>
                </li>
              ))}
            </ul>

            <div className="mt-5 flex gap-2 border-t border-stone-200 pt-5">
              <input aria-label="Promo code" className={input} placeholder="Promo code" value={promoInput}
                onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                onKeyDown={(e) => { if (e.key === 'Enter') setPromo(promoInput.trim()); }} />
              {promo ? (
                <button type="button" onClick={() => { setPromo(''); setPromoInput(''); }}
                  className="rounded-xl px-4 text-sm font-semibold text-stone-700 ring-1 ring-stone-300 hover:ring-stone-900">Remove</button>
              ) : (
                <button type="button" onClick={() => setPromo(promoInput.trim())}
                  className="rounded-xl bg-stone-900 px-4 text-sm font-semibold text-white hover:bg-rose-700">Apply</button>
              )}
            </div>
            {quote?.promo_error && <p className="mt-2 text-xs text-red-700">{quote.promo_error}</p>}
            {quote?.promo_code && <p className="mt-2 text-xs text-emerald-700">Promo code {quote.promo_code} applied.</p>}

            {quote && (
              <dl className={`mt-5 space-y-2.5 text-sm transition ${quoting ? 'opacity-50' : ''}`}>
                <div className="flex justify-between"><dt className="text-stone-600">Items</dt><dd>{money(Number(quote.full_price_total) + Number(quote.sale_total))}</dd></div>
                {Number(quote.bundle_discount) > 0 && (
                  <div className="flex justify-between text-emerald-700"><dt>Bundle offer (10% off bag)</dt><dd>&minus;{money(quote.bundle_discount)}</dd></div>
                )}
                {Number(quote.loyalty_discount) > 0 && (
                  <div className="flex justify-between text-emerald-700"><dt>{quote.loyalty_tier} member ({quote.loyalty_percent}%)</dt><dd>&minus;{money(quote.loyalty_discount)}</dd></div>
                )}
                {Number(quote.promo_discount) > 0 && (
                  <div className="flex justify-between text-emerald-700"><dt>Promo ({quote.promo_code})</dt><dd>&minus;{money(quote.promo_discount)}</dd></div>
                )}
                <div className="flex justify-between"><dt className="text-stone-600">Delivery</dt><dd>{Number(quote.delivery_charge) === 0 ? 'Free' : money(quote.delivery_charge)}</dd></div>
                {Number(quote.cod_fee) > 0 && (
                  <div className="flex justify-between"><dt className="text-stone-600">Cash on delivery fee</dt><dd>{money(quote.cod_fee)}</dd></div>
                )}
                <div className="flex items-baseline justify-between border-t border-stone-200 pt-4">
                  <dt className="font-semibold text-stone-900">Total</dt>
                  <dd className="font-serif text-2xl text-stone-900">{money(quote.order_total)}</dd>
                </div>
                <p className="text-right text-xs text-stone-500">
                  Includes {country === 'UK' ? 'VAT' : 'sales tax'} ({quote.tax_rate}%) of {money(quote.tax_included)}
                </p>
              </dl>
            )}

            {quote && quote.errors.length > 0 && (
              <ul className="mt-4 space-y-1 rounded-xl bg-amber-50 p-3 text-xs text-amber-800 ring-1 ring-amber-200">
                {quote.errors.map((e) => <li key={e}>{e}</li>)}
              </ul>
            )}
            {error && <p className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700 ring-1 ring-red-200">{error}</p>}

            <button type="button" onClick={placeOrder} disabled={blocked}
              className="mt-5 w-full rounded-full bg-rose-700 px-4 py-3.5 text-sm font-semibold text-white transition hover:bg-rose-600 disabled:cursor-not-allowed disabled:bg-stone-300">
              {placing ? 'Placing your order...' : quote ? `Place order · ${money(quote.order_total)}` : 'Working out your total...'}
            </button>
            <p className="mt-3 text-center text-xs text-stone-500">We will contact you to confirm your order before we send it.</p>
          </aside>
        </div>
      </div>
    </main>
  );
}
