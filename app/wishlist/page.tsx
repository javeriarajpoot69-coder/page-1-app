'use client';

// My wishlist (Annexe A2): products the customer saved for later.
// Only the logged-in customer can see their own list (Row Level Security).
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/app/lib/supabase/client';
import Price from '@/app/components/Price';

type StockRow = { on_hand: number; reserved: number };
type Item = {
  product_id: number;
  added_at: string;
  products: {
    product_code: string; name: string; price_pkr: number; sale_price_pkr: number | null; image_url: string | null;
    variants: { id: number; stock: StockRow | StockRow[] | null }[] | null;
  } | null;
};

// what this customer can still buy = stock - what is already in their cart (same as the home page)
function readCart(): Map<number, number> {
  try {
    const lines: { variant_id: number; qty: number }[] = JSON.parse(localStorage.getItem('metro_cart') || '[]');
    return new Map(lines.map((l) => [Number(l.variant_id), Number(l.qty)]));
  } catch { return new Map(); }
}
function stockOf(p: NonNullable<Item['products']>, cart: Map<number, number>): number {
  return (p.variants ?? []).reduce((sum, v) => {
    const rows = Array.isArray(v.stock) ? v.stock : v.stock ? [v.stock] : [];
    const avail = rows.reduce((t, s) => t + Math.max(s.on_hand - s.reserved, 0), 0);
    return sum + Math.max(avail - (cart.get(v.id) ?? 0), 0);
  }, 0);
}

export default function WishlistPage() {
  const supabase = useMemo(() => createClient(), []);
  const [userId, setUserId] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);
  const [items, setItems] = useState<Item[]>([]);
  const [cart, setCart] = useState<Map<number, number>>(new Map());
  useEffect(() => { setCart(readCart()); }, []);

  const load = useCallback(async (uid: string) => {
    const { data } = await supabase.from('wishlists')
      .select('product_id, added_at, products(product_code, name, price_pkr, sale_price_pkr, image_url, variants(id, stock(on_hand, reserved)))')
      .eq('customer_id', uid)
      .order('added_at', { ascending: false });
    // a product that was hidden by the shop comes back empty, so leave it out
    setItems(((data ?? []) as unknown as Item[]).map((i) => ({ ...i, products: Array.isArray(i.products) ? i.products[0] ?? null : i.products })));
  }, [supabase]);

  useEffect(() => {
    (async () => {
      const { data } = await supabase.auth.getUser();
      if (data.user) { setUserId(data.user.id); await load(data.user.id); }
      setChecked(true);
    })();
  }, [supabase, load]);

  async function remove(productId: number) {
    if (!userId) return;
    await supabase.from('wishlists').delete().eq('customer_id', userId).eq('product_id', productId);
    setItems((list) => list.filter((i) => i.product_id !== productId));
  }

  if (!checked) return <main className="mx-auto max-w-6xl px-6 py-16"><div className="h-8 w-64 animate-pulse rounded bg-stone-200" /></main>;

  if (!userId) {
    return (
      <main className="mx-auto max-w-lg px-6 py-20 text-center">
        <h1 className="font-serif text-3xl text-stone-900">My wishlist</h1>
        <p className="mt-2 text-sm text-stone-500">Please log in to see the products you saved.</p>
        <Link href="/login?next=/wishlist" className="mt-6 inline-block rounded-full bg-stone-900 px-6 py-2.5 text-sm font-semibold text-white hover:bg-rose-700">Log in</Link>
      </main>
    );
  }

  const visible = items.filter((i) => i.products);

  return (
    <main className="min-h-screen bg-stone-50 pb-20">
      <section className="bg-stone-900 text-white">
        <div className="mx-auto max-w-6xl px-6 py-12">
          <p className="text-xs font-semibold uppercase tracking-[0.3em] text-rose-300">My account</p>
          <h1 className="mt-2 font-serif text-3xl md:text-4xl">My wishlist</h1>
          <p className="mt-1 text-sm text-stone-400">{visible.length} saved {visible.length === 1 ? 'item' : 'items'}</p>
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-6 pt-10">
        {visible.length === 0 ? (
          <div className="rounded-2xl bg-white px-6 py-14 text-center ring-1 ring-stone-200">
            <p className="font-serif text-xl text-stone-900">Your wishlist is empty</p>
            <p className="mt-1 text-sm text-stone-500">Tap &ldquo;Save to wishlist&rdquo; on any product to keep it here.</p>
            <Link href="/#shop" className="mt-6 inline-block rounded-full bg-stone-900 px-6 py-2.5 text-sm font-semibold text-white hover:bg-rose-700">Start shopping</Link>
          </div>
        ) : (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {visible.map((i) => {
              const p = i.products!;
              const available = stockOf(p, cart);
              return (
                <div key={i.product_id} className="flex flex-col overflow-hidden rounded-2xl bg-white ring-1 ring-stone-200">
                  <Link href={`/product/${p.product_code}`} className="flex aspect-square items-center justify-center bg-stone-100 p-2">
                    {p.image_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={p.image_url} alt={p.name} className="h-full w-full object-contain" />
                    ) : (
                      <span className="font-serif text-5xl text-stone-300">{p.name.charAt(0)}</span>
                    )}
                  </Link>
                  <div className="flex flex-1 flex-col p-4">
                    <Link href={`/product/${p.product_code}`} className="font-medium text-stone-900 hover:text-rose-700">{p.name}</Link>
                    <p className="mt-1 text-sm">
                      {p.sale_price_pkr !== null ? (
                        <>
                          <Price pkr={p.sale_price_pkr} className="font-semibold text-rose-700" />{' '}
                          <Price pkr={p.price_pkr} className="text-xs text-stone-400 line-through" />
                        </>
                      ) : (
                        <Price pkr={p.price_pkr} className="font-semibold text-stone-900" />
                      )}
                    </p>
                    <p className={`mt-1 text-xs ${available > 5 ? 'text-emerald-700' : 'text-amber-700'}`}>
                      {available === 0 ? 'Out of stock' : available <= 5 ? `Only ${available} left in stock` : `${available} in stock`}
                    </p>
                    <div className="mt-auto flex gap-2 pt-4">
                      <Link href={`/product/${p.product_code}`} className="flex-1 rounded-full bg-stone-900 px-3 py-2 text-center text-xs font-semibold text-white hover:bg-rose-700">View</Link>
                      <button onClick={() => remove(i.product_id)} className="rounded-full px-3 py-2 text-xs font-semibold text-stone-700 ring-1 ring-stone-300 hover:bg-stone-100">Remove</button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </main>
  );
}
