'use client';
// Interactive part of the home page: hero, service strip, category cards,
// and a product grid with tabs, search, filters (size, colour, price range, on sale, in stock)
// and sorting (featured, newest, best-selling, price) - Annexe A1.
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import Price from './Price';
import HeroSlider from './HeroSlider';

export type ShopCategory = { id: number; name: string; slug: string; parent_id: number | null; sort: number };
export type ShopProduct = {
  id: number; code: string; name: string; price: number; salePrice: number | null;
  type: string; categoryId: number; categoryName: string; mainCategoryId: number; available: number; image: string | null;
  sizes: string[]; colours: string[]; createdAt: string; sold: number;
  variants: { id: number; available: number }[];
};

const CART_KEY = 'metro_cart';

// read the cart saved in this browser: variant id -> quantity
function readCart(): Map<number, number> {
  try {
    const lines: { variant_id: number; qty: number }[] = JSON.parse(localStorage.getItem(CART_KEY) || '[]');
    return new Map(lines.map((l) => [Number(l.variant_id), Number(l.qty)]));
  } catch {
    return new Map();
  }
}

// A1: price ranges (in PKR, the shop's base currency)
const PRICE_BANDS = [
  { id: 'any', name: 'Any price', min: 0, max: Infinity },
  { id: 'u5', name: 'Under Rs 5,000', min: 0, max: 5000 },
  { id: '5-10', name: 'Rs 5,000 – 10,000', min: 5000, max: 10000 },
  { id: '10-15', name: 'Rs 10,000 – 15,000', min: 10000, max: 15000 },
  { id: 'o15', name: 'Over Rs 15,000', min: 15000, max: Infinity },
];
const SIZE_ORDER = ['36', '37', '38', '39', '40', '41', 'S', 'M', 'L'];
const COLOUR_DOT: Record<string, string> = {
  Black: '#1c1917', Beige: '#d6c3a5', Tan: '#b07b4f', Brown: '#6b4226', White: '#ffffff', Red: '#b91c1c',
  Maroon: '#7f1d1d', Gold: '#c9a227', Silver: '#c0c0c0', Pink: '#f4a6b8', Blue: '#1e40af', Navy: '#1e2a4a',
  Green: '#166534', Grey: '#9ca3af', Gray: '#9ca3af', Cream: '#f3ead3', Nude: '#e3bc9a', Multi: 'conic-gradient(#b91c1c,#c9a227,#166534,#1e40af,#b91c1c)',
};

const CATEGORY_IMAGE: Record<string, string> = {
  shoes: '/products/MS-HL-001.jpg',
  handbags: '/products/MS-TT-001.jpg',
  accessories: '/products/MS-SC-001.jpg',
};

const SERVICES = [
  { title: 'Free delivery', text: 'On orders over Rs 10,000', icon: 'M3 7h11v8H3zM14 10h4l3 3v2h-7zM7 18a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM17 18a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z' },
  { title: 'Cash on delivery', text: 'Available in Pakistan', icon: 'M3 7h18v10H3zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z' },
  { title: '14-day returns', text: 'On unworn items', icon: 'M4 12a8 8 0 1 0 2.3-5.6M4 4v4h4' },
  { title: 'UK delivery', text: 'Prices shown in £', icon: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c2.5 2.7 2.5 15.3 0 18M12 3c-2.5 2.7-2.5 15.3 0 18' },
];

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" className="h-6 w-6">
      <path d={d} />
    </svg>
  );
}

export default function HomeShop({ categories, products }: { categories: ShopCategory[]; products: ShopProduct[] }) {
  const [tab, setTab] = useState<number | 'all'>('all');
  const [search, setSearch] = useState('');
  const [saleOnly, setSaleOnly] = useState(false);
  const [inStockOnly, setInStockOnly] = useState(false);
  const [sort, setSort] = useState('featured');
  const [size, setSize] = useState('');
  const [colour, setColour] = useState('');
  const [band, setBand] = useState('any');
  const [cart, setCart] = useState<Map<number, number>>(new Map());

  // tutor feedback: stock shown must take away what is already in this customer's cart
  useEffect(() => {
    const update = () => setCart(readCart());
    update();
    window.addEventListener('storage', update);
    window.addEventListener('focus', update);
    const t = setInterval(update, 1000);
    return () => { window.removeEventListener('storage', update); window.removeEventListener('focus', update); clearInterval(t); };
  }, []);

  // what this customer can still add = stock - what is already in their cart
  const leftFor = useMemo(() => {
    const m = new Map<number, number>();
    for (const p of products) {
      m.set(p.id, p.variants.reduce((sum, v) => sum + Math.max(v.available - (cart.get(v.id) ?? 0), 0), 0));
    }
    return m;
  }, [products, cart]);
  const left = (p: ShopProduct) => leftFor.get(p.id) ?? p.available;
  // how many of this product are already in the customer's cart
  const inCartOf = (p: ShopProduct) => p.variants.reduce((sum, v) => sum + Math.min(cart.get(v.id) ?? 0, v.available), 0);

  const mains = categories.filter((c) => c.parent_id === null);

  // sizes and colours on offer in the current tab
  const inTab = products.filter((p) => tab === 'all' || p.mainCategoryId === tab);
  const allSizes = [...new Set(inTab.flatMap((p) => p.sizes))]
    .sort((a, b) => (SIZE_ORDER.indexOf(a) + 1 || 99) - (SIZE_ORDER.indexOf(b) + 1 || 99) || a.localeCompare(b));
  const allColours = [...new Set(inTab.flatMap((p) => p.colours))].sort();

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = products.filter((p) =>
      (tab === 'all' || p.mainCategoryId === tab) &&
      (!saleOnly || p.salePrice !== null) &&
      (!inStockOnly || left(p) > 0) &&
      (size === '' || p.sizes.includes(size)) &&
      (colour === '' || p.colours.includes(colour)) &&
      (() => { const b = PRICE_BANDS.find((x) => x.id === band)!; const pr = p.salePrice ?? p.price; return pr >= b.min && pr < b.max; })() &&
      (q === '' || p.name.toLowerCase().includes(q) || p.categoryName.toLowerCase().includes(q) || p.code.toLowerCase().includes(q)),
    );
    const price = (p: ShopProduct) => p.salePrice ?? p.price;
    if (sort === 'low') list.sort((a, b) => price(a) - price(b));
    if (sort === 'high') list.sort((a, b) => price(b) - price(a));
    if (sort === 'newest') list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    if (sort === 'best') list.sort((a, b) => b.sold - a.sold);
    // A12: products with no stock always go to the end
    return list.sort((a, b) => Number(left(a) === 0) - Number(left(b) === 0));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [products, tab, search, saleOnly, inStockOnly, sort, size, colour, band, leftFor]);

  function goToShop() {
    document.getElementById('shop')?.scrollIntoView({ behavior: 'smooth' });
  }

  function clearFilters() {
    setTab('all'); setSearch(''); setSaleOnly(false); setInStockOnly(false); setSort('featured');
    setSize(''); setColour(''); setBand('any');
  }

  return (
    <main className="bg-stone-50 pb-20">
    
            {/* ---------- Hero ---------- */}
      <HeroSlider onShop={goToShop} onSale={() => { clearFilters(); setSaleOnly(true); goToShop(); }} />

      {/* ---------- Services ---------- */}
      <section className="border-b border-stone-200 bg-white">
        <div className="mx-auto grid max-w-6xl grid-cols-2 gap-6 px-6 py-6 md:grid-cols-4">
          {SERVICES.map((s) => (
            <div key={s.title} className="flex items-center gap-3 text-stone-700">
              <span className="text-rose-700"><Icon d={s.icon} /></span>
              <div>
                <p className="text-sm font-semibold text-stone-900">{s.title}</p>
                <p className="text-xs text-stone-500">{s.text}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

            {/* ---------- Shop by category ---------- */}
      <section className="mx-auto max-w-6xl px-6 pt-16">
        <div className="mb-8 flex items-end justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.3em] text-rose-700">Explore</p>
            <h2 className="mt-2 font-serif text-3xl text-stone-900">Shop by category</h2>
          </div>
        </div>
        <div className="grid gap-6 md:grid-cols-3">
          {mains.map((main) => {
            const count = products.filter((p) => p.mainCategoryId === main.id).length;
            return (
              <div key={main.id} className="group overflow-hidden rounded-2xl bg-white ring-1 ring-stone-200 transition duration-300 hover:shadow-xl">
                <button type="button" onClick={() => { setTab(main.id); goToShop(); }}
                  className="relative block h-64 w-full overflow-hidden bg-stone-200 text-left">
                  {CATEGORY_IMAGE[main.slug] && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={CATEGORY_IMAGE[main.slug]} alt={main.name}
                      className="h-full w-full object-cover transition duration-700 group-hover:scale-105" />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />
                  <div className="absolute bottom-0 left-0 p-5 text-white">
                    <p className="font-serif text-2xl">{main.name}</p>
                    <p className="mt-1 text-xs uppercase tracking-widest text-white/80">
                      {count} {count === 1 ? 'product' : 'products'} &nbsp;·&nbsp; Shop now &rarr;
                    </p>
                  </div>
                </button>
                <div className="flex flex-wrap gap-x-4 gap-y-2 p-5">
                  {categories.filter((s) => s.parent_id === main.id).map((sub) => (
                    <Link key={sub.id} href={`/category/${sub.slug}`}
                      className="text-sm text-stone-600 underline-offset-4 transition hover:text-rose-700 hover:underline">
                      {sub.name}
                    </Link>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* ---------- Products ---------- */}
      <section id="shop" className="mx-auto max-w-6xl scroll-mt-20 px-6 pt-20">
        <div className="mb-6">
          <p className="text-xs font-semibold uppercase tracking-[0.3em] text-rose-700">Our collection</p>
          <h2 className="mt-2 font-serif text-3xl text-stone-900">Featured products</h2>
        </div>

        <div className="mb-6 flex gap-6 border-b border-stone-200">
          {[{ id: 'all' as const, name: 'All' }, ...mains].map((t) => (
            <button key={t.id} type="button" onClick={() => { setTab(t.id); setSize(''); setColour(''); }}
              className={`-mb-px border-b-2 pb-3 text-sm font-medium transition ${
                tab === t.id ? 'border-rose-700 text-stone-900' : 'border-transparent text-stone-500 hover:text-stone-900'
              }`}>
              {t.name}
            </button>
          ))}
        </div>

        <div className="mb-8 flex flex-wrap items-center gap-4">
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search products"
            className="min-w-[220px] flex-1 rounded-full border border-stone-300 bg-white px-5 py-2.5 text-sm outline-none transition focus:border-stone-900" />
          <label className="flex cursor-pointer items-center gap-2 text-sm text-stone-700">
            <input type="checkbox" checked={saleOnly} onChange={(e) => setSaleOnly(e.target.checked)} className="h-4 w-4 accent-rose-700" />
            On sale
          </label>
          <label className="flex cursor-pointer items-center gap-2 text-sm text-stone-700">
            <input type="checkbox" checked={inStockOnly} onChange={(e) => setInStockOnly(e.target.checked)} className="h-4 w-4 accent-rose-700" />
            In stock only
          </label>
          <select value={sort} onChange={(e) => setSort(e.target.value)}
            className="rounded-full border border-stone-300 bg-white px-4 py-2.5 text-sm outline-none focus:border-stone-900">
            <option value="featured">Sort: Featured</option>
            <option value="newest">Newest first</option>
            <option value="best">Best-selling</option>
            <option value="low">Price: low to high</option>
            <option value="high">Price: high to low</option>
          </select>
          <span className="ml-auto text-sm text-stone-500">{shown.length} {shown.length === 1 ? 'item' : 'items'}</span>
        </div>

        {/* ---------- A1 filters: price range, size, colour ---------- */}
        <div className="mb-8 space-y-4 rounded-2xl bg-white p-5 ring-1 ring-stone-200">
          <div className="flex flex-wrap items-center gap-2">
            <span className="w-20 text-xs font-semibold uppercase tracking-widest text-stone-500">Price</span>
            {PRICE_BANDS.map((b) => (
              <button key={b.id} type="button" onClick={() => setBand(b.id)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-medium ring-1 transition ${band === b.id ? 'bg-stone-900 text-white ring-stone-900' : 'bg-white text-stone-700 ring-stone-300 hover:ring-stone-900'}`}>
                {b.name}
              </button>
            ))}
          </div>
          {allSizes.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="w-20 text-xs font-semibold uppercase tracking-widest text-stone-500">Size</span>
              {allSizes.map((s) => (
                <button key={s} type="button" onClick={() => setSize(size === s ? '' : s)}
                  className={`h-9 min-w-[2.25rem] rounded-full px-3 text-xs font-semibold ring-1 transition ${size === s ? 'bg-stone-900 text-white ring-stone-900' : 'bg-white text-stone-700 ring-stone-300 hover:ring-stone-900'}`}>
                  {s}
                </button>
              ))}
            </div>
          )}
          {allColours.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="w-20 text-xs font-semibold uppercase tracking-widest text-stone-500">Colour</span>
              {allColours.map((c) => (
                <button key={c} type="button" onClick={() => setColour(colour === c ? '' : c)}
                  className={`flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-medium ring-1 transition ${colour === c ? 'bg-stone-900 text-white ring-stone-900' : 'bg-white text-stone-700 ring-stone-300 hover:ring-stone-900'}`}>
                  <span className="h-3.5 w-3.5 rounded-full ring-1 ring-stone-300" style={{ background: COLOUR_DOT[c] ?? '#d6d3d1' }} />
                  {c}
                </button>
              ))}
            </div>
          )}
          {(size || colour || band !== 'any' || saleOnly || inStockOnly || search) && (
            <button type="button" onClick={clearFilters} className="text-xs font-semibold text-rose-700 underline-offset-4 hover:underline">
              Clear all filters
            </button>
          )}
        </div>

        {shown.length === 0 ? (
          <div className="rounded-2xl bg-white p-12 text-center ring-1 ring-stone-200">
            <p className="font-serif text-xl text-stone-900">No products match your search</p>
            <p className="mt-2 text-sm text-stone-500">Try a different word or clear the filters.</p>
            <button type="button" onClick={clearFilters}
              className="mt-6 rounded-full bg-stone-900 px-6 py-2.5 text-sm font-semibold text-white hover:bg-stone-700">
              Clear filters
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-x-5 gap-y-10 md:grid-cols-3 lg:grid-cols-4">
            {shown.map((p) => {
              const n = left(p);
              const out = n === 0;
              const allInCart = out && p.available > 0; // stock exists, but this customer already has all of it
              const low = !out && n <= 5;
              return (
                <Link key={p.id} href={`/product/${p.code}`} className="group block">
                  <div className="relative aspect-[4/5] overflow-hidden rounded-xl bg-stone-100">
                    {p.image ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={p.image} alt={p.name}
                        className={`h-full w-full object-contain p-2 transition duration-700 group-hover:scale-105 ${out ? 'grayscale' : ''}`} />
                    ) : (
                      <div className="flex h-full items-center justify-center font-serif text-3xl text-stone-400">{p.name.charAt(0)}</div>
                    )}
                    {p.salePrice !== null && !out && (
                      <span className="absolute left-3 top-3 rounded-full bg-rose-700 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-white">Sale</span>
                    )}
                    {out && (
                      <span className="absolute left-3 top-3 rounded-full bg-stone-900/80 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-white">{allInCart ? 'All in your cart' : 'Sold out'}</span>
                    )}
                    <span className="absolute inset-x-3 bottom-3 translate-y-2 rounded-full bg-white/95 py-2 text-center text-xs font-semibold text-stone-900 opacity-0 shadow transition duration-300 group-hover:translate-y-0 group-hover:opacity-100">
                      View details
                    </span>
                  </div>
                  <p className="mt-3 text-[11px] uppercase tracking-widest text-stone-500">{p.categoryName}</p>
                  <h3 className="mt-1 text-sm font-medium text-stone-900 group-hover:text-rose-700">{p.name}</h3>
                  <div className="mt-1 flex items-baseline gap-2 text-sm">
                    <Price pkr={p.salePrice ?? p.price}
                      className={p.salePrice !== null ? 'font-semibold text-rose-700' : 'font-semibold text-stone-900'} />
                    {p.salePrice !== null && <Price pkr={p.price} className="text-xs text-stone-400 line-through" />}
                  </div>
                  <p className="mt-1 flex items-center gap-1.5 text-xs text-stone-500">
                    <span className={`h-1.5 w-1.5 rounded-full ${out ? 'bg-stone-400' : low ? 'bg-amber-500' : 'bg-emerald-600'}`} />
                    {allInCart ? 'All available stock is in your cart' : out ? 'Out of stock' : low ? `Only ${n} left in stock` : `${n} in stock`}
                    {!out && inCartOf(p) > 0 && <span className="text-stone-400">· {inCartOf(p)} in your cart</span>}
                  </p>
                </Link>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}
