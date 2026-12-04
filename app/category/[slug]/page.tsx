// Category page: lists the products in a category (or all its sub-categories)
// with price, sale price and live availability.
import Link from 'next/link';
import { connection } from 'next/server';
import { notFound } from 'next/navigation';
import { createClient } from '@/app/lib/supabase/server';
import { formatMoney, availableOf, stockLabel } from '@/app/lib/format';

type StockRow = { on_hand: number; reserved: number };
type Variant = { id: number; stock: StockRow | StockRow[] | null };
type Product = {
  id: number;
  product_code: string;
  name: string;
  price_pkr: number;
  sale_price_pkr: number | null;
  image_url: string | null;
  variants: Variant[];
};

export default async function CategoryPage({ params }: { params: Promise<{ slug: string }> }) {
  await connection(); // live stock: build this page fresh on every visit
  const { slug } = await params;
  const supabase = await createClient();

  // 1. Find the category
  const { data: category } = await supabase
    .from('categories')
    .select('id, name, slug, parent_id')
    .eq('slug', slug)
    .maybeSingle();

  if (!category) notFound();

  // 2. A main category (e.g. Shoes) shows the products of all its sub-categories
  const { data: children } = await supabase
    .from('categories')
    .select('id, name, slug')
    .eq('parent_id', category.id)
    .order('sort');

  const categoryIds = [category.id, ...(children ?? []).map((c) => c.id)];

  // 3. Load products with their variants and stock
  const { data, error } = await supabase
    .from('products')
    .select('id, product_code, name, price_pkr, sale_price_pkr, image_url, variants(id, stock(on_hand, reserved))')
    .in('category_id', categoryIds)
    .eq('is_active', true)
    .order('name');

  const products: Product[] = (data as Product[] | null) ?? [];

  return (
    <main className="mx-auto max-w-5xl p-6">
      <nav className="mb-4 text-sm text-gray-500">
        <Link href="/" className="hover:underline">Home</Link> / <span>{category.name}</span>
      </nav>

      <h1 className="mb-2 text-3xl font-bold text-gray-900">{category.name}</h1>

      {children && children.length > 0 && (
        <div className="mb-6 flex flex-wrap gap-2">
          {children.map((c) => (
            <Link
              key={c.id}
              href={`/category/${c.slug}`}
              className="rounded-full border border-gray-300 px-3 py-1 text-sm text-gray-700 hover:bg-gray-100"
            >
              {c.name}
            </Link>
          ))}
        </div>
      )}

      {error && <p className="text-red-700">Could not load products: {error.message}</p>}

      {!error && products.length === 0 && (
        <p className="text-gray-600">No products in this category yet.</p>
      )}

      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {products.map((p) => {
          const totalAvailable = p.variants.reduce((sum, v) => sum + availableOf(v.stock), 0);
          const label = stockLabel(totalAvailable);
          const onSale = p.sale_price_pkr !== null;

          return (
            <Link
              key={p.id}
              href={`/product/${p.product_code}`}
              className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm transition hover:shadow-md"
            >
              <div className="mb-3 flex h-40 items-center justify-center rounded-lg bg-rose-50 text-4xl font-bold text-rose-300">
                {p.image_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={p.image_url} alt={p.name} className="h-full w-full rounded-lg object-cover" />
                ) : (
                  p.name.charAt(0)
                )}
              </div>
              <h2 className="font-semibold text-gray-900">{p.name}</h2>
              <p className="mt-1">
                {onSale ? (
                  <>
                    <span className="font-semibold text-rose-700">{formatMoney(p.sale_price_pkr)}</span>{' '}
                    <span className="text-sm text-gray-400 line-through">{formatMoney(p.price_pkr)}</span>
                    <span className="ml-2 rounded bg-rose-100 px-1.5 py-0.5 text-xs font-semibold text-rose-700">SALE</span>
                  </>
                ) : (
                  <span className="font-semibold text-gray-900">{formatMoney(p.price_pkr)}</span>
                )}
              </p>
              <p className={`mt-1 text-sm ${label.className}`}>{label.text}</p>
            </Link>
          );
        })}
      </div>
    </main>
  );
}