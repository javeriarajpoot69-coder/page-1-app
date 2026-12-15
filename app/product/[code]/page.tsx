// Product page: details, price and size / colour options with live stock.

import Link from 'next/link';
import { connection } from 'next/server';
import { notFound } from 'next/navigation';
import { createClient } from '@/app/lib/supabase/server';
import Price from '@/app/components/Price';
import ProductOptions from './option';
import WishlistButton from '@/app/components/WishlistButton';

type StockRow = { on_hand: number; reserved: number };

export default async function ProductPage({ params }: { params: Promise<{ code: string }> }) {
  await connection(); // live stock: build this page fresh on every visit
  const { code } = await params;
  const supabase = await createClient();

  const { data: product } = await supabase
    .from('products')
    .select(
      'id, product_code, name, description, product_type, price_pkr, sale_price_pkr, image_url, ' +
        'categories(name, slug), variants(id, sku, size, colour, material, stock(on_hand, reserved))'
    )
    .eq('product_code', code)
    .eq('is_active', true)
    .maybeSingle();

  if (!product) notFound();

  // Supabase returns related rows as objects or arrays; normalise them
  const p = product as unknown as {
    product_code: string;
    name: string;
    description: string | null;
    product_type: 'shoe' | 'handbag' | 'accessory';
    price_pkr: number;
    sale_price_pkr: number | null;
    image_url: string | null;
    categories: { name: string; slug: string } | { name: string; slug: string }[] | null;
    variants: {
      id: number;
      sku: string;
      size: string | null;
      colour: string | null;
      material: string | null;
      stock: StockRow | StockRow[] | null;
    }[];
  };

  const category = Array.isArray(p.categories) ? p.categories[0] : p.categories;
  const variants = p.variants.map((v) => {
    const s = Array.isArray(v.stock) ? v.stock[0] : v.stock;
    return {
      id: v.id,
      sku: v.sku,
      size: v.size,
      colour: v.colour,
      available: s ? Math.max(s.on_hand - s.reserved, 0) : 0,
    };
  });

  const onSale = p.sale_price_pkr !== null;

  return (
    <main className="mx-auto max-w-5xl p-6">
      <nav className="mb-4 text-sm text-gray-500">
        <Link href="/" className="hover:underline">Home</Link>
        {category && (
          <>
            {' / '}
            <Link href={`/category/${category.slug}`} className="hover:underline">{category.name}</Link>
          </>
        )}
        {' / '}
        <span>{p.name}</span>
      </nav>

      <div className="grid gap-8 md:grid-cols-2">
        <div className="flex min-h-80 items-center justify-center rounded-xl bg-stone-100 p-3 text-7xl font-bold text-stone-300">
          {p.image_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={p.image_url} alt={p.name} className="max-h-[560px] w-full rounded-lg object-contain" />
          ) : (
            p.name.charAt(0)
          )}
        </div>

        <div>
          <h1 className="text-3xl font-bold text-gray-900">{p.name}</h1>
          <p className="mt-1 text-sm text-gray-500">Product code: {p.product_code}</p>

          <p className="mt-4 text-2xl">
            {onSale ? (
              <>
                <Price pkr={p.sale_price_pkr} className="font-bold text-rose-700" />{' '}
                <Price pkr={p.price_pkr} className="text-base text-gray-400 line-through" />
              </>
            ) : (
              <Price pkr={p.price_pkr} className="font-bold text-gray-900" />
            )}
          </p>
          <p className="text-xs text-gray-500">Price includes tax.</p>

          {p.description && <p className="mt-4 text-gray-700">{p.description}</p>}

     <WishlistButton productCode={p.product_code} />     
          <ProductOptions variants={variants} isShoe={p.product_type === 'shoe'} />

          {p.product_type === 'shoe' && (
            <details className="mt-6 rounded-lg border border-gray-200 p-3">
              <summary className="cursor-pointer font-medium text-gray-800">Size guide</summary>
              <table className="mt-3 w-full text-left text-sm">
                <thead>
                  <tr className="text-gray-500">
                    <th>EU</th><th>UK</th><th>Foot length (cm)</th>
                  </tr>
                </thead>
                <tbody className="text-gray-700">
                  <tr><td>36</td><td>3</td><td>22.5</td></tr>
                  <tr><td>37</td><td>4</td><td>23.0</td></tr>
                  <tr><td>38</td><td>5</td><td>24.0</td></tr>
                  <tr><td>39</td><td>6</td><td>24.5</td></tr>
                  <tr><td>40</td><td>7</td><td>25.5</td></tr>
                </tbody>
              </table>
            </details>
          )}
        </div>
      </div>
    </main>
  );
}