'use client';
// Interactive part of the home page: hero, service strip, category cards,
// and a product grid with tabs, search, "on sale" / "in stock only" filters and sorting.
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { formatMoney } from '@/app/lib/format';
import HeroSlider from './HeroSlider';

export type ShopCategory = { id: number; name: string; slug: string; parent_id: number | null; sort: number };
export type ShopProduct = {
  id: number; code: string; name: string; price: number; salePrice: number | null;
  type: string; categoryId: number; categoryName: string; mainCategoryId: number; available: number; image: string | null;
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

  const mains = categories.filter((c) => c.parent_id === null);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = products.filter((p) =>
      (tab === 'all' || p.mainCategoryId === tab) &&
      (!saleOnly || p.salePrice !== null) &&
      (!inStockOnly || p.available > 0) &&
      (q === '' || p.name.toLowerCase().includes(q) || p.categoryName.toLowerCase().includes(q) || p.code.toLowerCase().includes(q)),
    );
    const price = (p: ShopProduct) => p.salePrice ?? p.price;
    if (sort === 'low') list.sort((a, b) => price(a) - price(b));
    if (sort === 'high') list.sort((a, b) => price(b) - price(a));
    // A12: products with no stock always go to the end
    return list.sort((a, b) => Number(a.available === 0) - Number(b.available === 0));
  }, [products, tab, search, saleOnly, inStockOnly, sort]);

  function goToShop() {
    document.getElementById('shop')?.scrollIntoView({ behavior: 'smooth' });
  }

  function clearFilters() {
    setTab('all'); setSearch(''); setSaleOnly(false); setInStockOnly(false); setSort('featured');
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
            <button key={t.id} type="button" onClick={() => setTab(t.id)}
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
            <option value="low">Price: low to high</option>
            <option value="high">Price: high to low</option>
          </select>
          <span className="ml-auto text-sm text-stone-500">{shown.length} {shown.length === 1 ? 'item' : 'items'}</span>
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
              const out = p.available === 0;
              const low = !out && p.available <= 5;
              return (
                <Link key={p.id} href={`/product/${p.code}`} className="group block">
                  <div className="relative aspect-[4/5] overflow-hidden rounded-xl bg-stone-200">
                    {p.image ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={p.image} alt={p.name}
                        className={`h-full w-full object-cover transition duration-700 group-hover:scale-105 ${out ? 'grayscale' : ''}`} />
                    ) : (
                      <div className="flex h-full items-center justify-center font-serif text-3xl text-stone-400">{p.name.charAt(0)}</div>
                    )}
                    {p.salePrice !== null && !out && (
                      <span className="absolute left-3 top-3 rounded-full bg-rose-700 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-white">Sale</span>
                    )}
                    {out && (
                      <span className="absolute left-3 top-3 rounded-full bg-stone-900/80 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-white">Sold out</span>
                    )}
                    <span className="absolute inset-x-3 bottom-3 translate-y-2 rounded-full bg-white/95 py-2 text-center text-xs font-semibold text-stone-900 opacity-0 shadow transition duration-300 group-hover:translate-y-0 group-hover:opacity-100">
                      View details
                    </span>
                  </div>
                  <p className="mt-3 text-[11px] uppercase tracking-widest text-stone-500">{p.categoryName}</p>
                  <h3 className="mt-1 text-sm font-medium text-stone-900 group-hover:text-rose-700">{p.name}</h3>
                  <div className="mt-1 flex items-baseline gap-2 text-sm">
                    <span className={p.salePrice !== null ? 'font-semibold text-rose-700' : 'font-semibold text-stone-900'}>
                      {formatMoney(p.salePrice ?? p.price, 'PKR')}
                    </span>
                    {p.salePrice !== null && <span className="text-xs text-stone-400 line-through">{formatMoney(p.price, 'PKR')}</span>}
                  </div>
                  <p className="mt-1 flex items-center gap-1.5 text-xs text-stone-500">
                    <span className={`h-1.5 w-1.5 rounded-full ${out ? 'bg-stone-400' : low ? 'bg-amber-500' : 'bg-emerald-600'}`} />
                    {out ? 'Out of stock' : low ? `Only ${p.available} left` : 'In stock'}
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
