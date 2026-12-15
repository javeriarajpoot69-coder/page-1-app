'use client';

// Product options: colour, size and quantity (Annexe A3, A12).
// - out-of-stock variants cannot be added
// - quantity is limited to the available stock and 5 per order
// - after adding, the button turns green and a panel offers "View cart"
// - the stock shown takes away what is already in this customer's cart (tutor feedback)
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import ProductDetails from './details';

type Variant = { id: number; sku: string; size: string | null; colour: string | null; available: number };

const MAX_PER_ORDER = 5;
const CART_KEY = 'metro_cart';

export default function ProductOptions({ variants, isShoe }: { variants: Variant[]; isShoe: boolean }) {
  const sizes = useMemo(() => Array.from(new Set(variants.map((v) => v.size).filter(Boolean))) as string[], [variants]);
  const colours = useMemo(() => Array.from(new Set(variants.map((v) => v.colour).filter(Boolean))) as string[], [variants]);

  const [size, setSize] = useState<string | null>(isShoe ? null : sizes[0] ?? null);
  const [colour, setColour] = useState<string | null>(colours[0] ?? null);
  const [qty, setQty] = useState(1);
  const [added, setAdded] = useState<{ qty: number; total: number; limited: boolean } | null>(null);
  const [justAdded, setJustAdded] = useState(false);
  const [error, setError] = useState('');
  const [cart, setCart] = useState<Map<number, number>>(new Map());

  // read what is already in the cart in this browser
  useEffect(() => {
    const update = () => {
      try {
        const lines: { variant_id: number; qty: number }[] = JSON.parse(localStorage.getItem(CART_KEY) || '[]');
        setCart(new Map(lines.map((l) => [Number(l.variant_id), Number(l.qty)])));
      } catch { setCart(new Map()); }
    };
    update();
    window.addEventListener('storage', update);
    window.addEventListener('focus', update);
    return () => { window.removeEventListener('storage', update); window.removeEventListener('focus', update); };
  }, [added]);

  const inCart = (id: number) => cart.get(id) ?? 0;
  const leftOf = (v: Variant) => Math.max(v.available - inCart(v.id), 0);

  const selected = variants.find((v) => (isShoe ? v.size === size : true) && v.colour === colour);
  const maxQty = selected ? Math.min(selected.available, MAX_PER_ORDER) : 0;

  function choose(update: () => void) {
    update();
    setQty(1);
    setAdded(null);
    setError('');
  }

  function addToCart() {
    if (isShoe && !size) { setError('Please choose a size first.'); return; }
    if (!selected || selected.available <= 0) return;
    try {
      const cart: { variant_id: number; qty: number }[] = JSON.parse(localStorage.getItem(CART_KEY) || '[]');
      const line = cart.find((l) => l.variant_id === selected.id);
      const before = line?.qty ?? 0;
      const newQty = Math.min(before + qty, maxQty);
      if (line) line.qty = newQty; else cart.push({ variant_id: selected.id, qty: newQty });
      localStorage.setItem(CART_KEY, JSON.stringify(cart));

      setAdded({ qty: newQty - before, total: newQty, limited: before + qty > maxQty });
      setQty(1);
      setJustAdded(true);
      setTimeout(() => setJustAdded(false), 2500);
    } catch {
      setError('Could not save your cart. Please try again.');
    }
  }

  const leftNow = selected ? leftOf(selected) : 0;
  const allInCart = !!selected && selected.available > 0 && leftNow === 0;
  const stockText = !selected ? '' : allInCart ? `All ${selected.available} available are already in your cart`
    : leftNow <= 0 ? 'Out of stock'
    : leftNow <= 5 ? `Only ${leftNow} left in stock` : `${leftNow} in stock`;
  const stockColour = !selected ? '' : leftNow <= 0 ? 'bg-stone-400'
    : leftNow <= 5 ? 'bg-amber-500' : 'bg-emerald-600';
  // per-order limit: at most 5 of the same size / colour in one order (Annexe A3)
  const lineFull = !!selected && inCart(selected.id) >= MAX_PER_ORDER;
  const canAdd = !!selected && leftNow > 0 && !lineFull;
  const qtyMax = Math.max(1, Math.min(leftNow, maxQty - (selected ? inCart(selected.id) : 0)));

  return (
    <div className="mt-8 space-y-6">
      {colours.length > 0 && (
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-widest text-stone-500">
            Colour: <span className="text-stone-900">{colour}</span>
          </p>
          <div className="flex flex-wrap gap-2">
            {colours.map((c) => (
              <button key={c} type="button" onClick={() => choose(() => setColour(c))}
                className={`rounded-full px-4 py-2 text-sm transition ${colour === c ? 'bg-stone-900 text-white' : 'text-stone-700 ring-1 ring-stone-300 hover:ring-stone-900'}`}>
                {c}
              </button>
            ))}
          </div>
        </div>
      )}

      {isShoe && sizes.length > 0 && (
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-widest text-stone-500">
            Size (EU){size && <>: <span className="text-stone-900">{size}</span></>}
          </p>
          <div className="flex flex-wrap gap-2">
            {sizes.map((s) => {
              const v = variants.find((x) => x.size === s && x.colour === colour);
              const out = !v || leftOf(v) <= 0;
              return (
                <button key={s} type="button" disabled={out} title={out ? 'Out of stock' : undefined}
                  onClick={() => choose(() => setSize(s))}
                  className={`h-11 w-14 rounded-xl text-sm transition ${
                    out ? 'cursor-not-allowed text-stone-300 line-through ring-1 ring-stone-200'
                      : size === s ? 'bg-stone-900 text-white' : 'text-stone-700 ring-1 ring-stone-300 hover:ring-stone-900'}`}>
                  {s}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {selected && (
        <p className="flex items-center gap-2 text-sm text-stone-700">
          <span className={`h-2 w-2 rounded-full ${stockColour}`} />{stockText}
        </p>
      )}
      {lineFull && leftNow > 0 && (
        <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
          You already have {MAX_PER_ORDER} of this size and colour in your cart, the most allowed in one order.
        </p>
      )}

      <div className="flex items-stretch gap-3">
        <div className="flex items-center rounded-full ring-1 ring-stone-300">
          <button type="button" aria-label="Less" disabled={qty <= 1} onClick={() => setQty(qty - 1)}
            className="h-12 w-11 rounded-full text-lg text-stone-700 hover:bg-stone-100 disabled:opacity-30">&minus;</button>
          <span className="w-8 text-center text-sm font-medium">{qty}</span>
          <button type="button" aria-label="More" disabled={qty >= qtyMax} onClick={() => setQty(qty + 1)}
            className="h-12 w-11 rounded-full text-lg text-stone-700 hover:bg-stone-100 disabled:opacity-30">+</button>
        </div>
        <button type="button" onClick={addToCart} disabled={!!selected && !canAdd}
          className={`flex-1 rounded-full px-6 text-sm font-semibold text-white transition duration-300 disabled:cursor-not-allowed disabled:bg-stone-300 ${
            justAdded ? 'bg-emerald-600' : 'bg-stone-900 hover:bg-rose-700'}`}>
          {justAdded ? '✓ Added to cart' : selected && allInCart ? 'All in your cart' : lineFull ? `Maximum ${MAX_PER_ORDER} in cart` : selected && !canAdd ? 'Out of stock' : 'Add to cart'}
        </button>
      </div>

      {error && <p className="text-sm text-red-700">{error}</p>}

      {added && (
        <div className="rounded-2xl bg-emerald-50 p-4 ring-1 ring-emerald-200">
          <p className="flex items-center gap-2 text-sm font-semibold text-emerald-800">
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-600 text-[10px] text-white">&#10003;</span>
            {added.qty > 0 ? `${added.qty} added to your cart` : 'Already in your cart'}
            <span className="font-normal text-emerald-700">({added.total} in cart)</span>
          </p>
          {added.limited && (
            <p className="mt-1 text-xs text-amber-700">Quantity limited to {maxQty} (available stock, maximum {MAX_PER_ORDER} per order).</p>
          )}
          <div className="mt-3 flex gap-2">
            <Link href="/cart" className="rounded-full bg-stone-900 px-5 py-2 text-xs font-semibold text-white hover:bg-rose-700">View cart</Link>
            <Link href="/#shop" className="rounded-full bg-white px-5 py-2 text-xs font-semibold text-stone-900 ring-1 ring-stone-300 hover:ring-stone-900">Continue shopping</Link>
          </div>
        </div>
      )}

      <ProductDetails />
    </div>
  );
}
