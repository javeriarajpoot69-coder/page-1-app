// Home page: loads categories and products from Supabase,
// then HomeShop (in the browser) shows them with tabs, search, filters and sorting.
import Link from 'next/link';
import { connection } from 'next/server';
import { createClient } from '@/app/lib/supabase/server';
import HomeShop, { type ShopCategory, type ShopProduct } from './components/HomeShop';

type StockRow = { on_hand: number; reserved: number };
type VariantRow = { id: number; size: string | null; colour: string | null; stock: StockRow | StockRow[] | null };

// stock can come back as one object or a list, so handle both
function availableOfVariant(stock: StockRow | StockRow[] | null): number {
  const rows = Array.isArray(stock) ? stock : stock ? [stock] : [];
  return rows.reduce((sum, s) => sum + Math.max(s.on_hand - s.reserved, 0), 0);
}

export default async function HomePage() {
  await connection(); // live stock and best-sellers: build this page fresh on every visit
  const supabase = await createClient();

  const [catRes, prodRes, salesRes] = await Promise.all([
    supabase.from('categories').select('id, name, slug, parent_id, sort').order('sort'),
    supabase
      .from('products')
      .select('id, product_code, name, price_pkr, sale_price_pkr, product_type, category_id, image_url, created_at, variants(id, size, colour, stock(on_hand, reserved))')
      .eq('is_active', true)
      .order('name'),
    supabase.rpc('product_sales'), // A1: units sold per product, for "Best-selling"
  ]);

  if (catRes.error || prodRes.error) {
    return (
      <main className="mx-auto max-w-3xl p-8">
        <h1 className="text-2xl font-bold text-stone-900">Could not load the shop</h1>
        <p className="mt-2 text-stone-700">{catRes.error?.message || prodRes.error?.message}</p>
        <Link href="/" className="mt-4 inline-block text-rose-700 underline">Try again</Link>
      </main>
    );
  }

  const categories = (catRes.data ?? []) as ShopCategory[];
  const sold = new Map<number, number>(
    ((salesRes.data ?? []) as { product_id: number; units_sold: number }[]).map((r) => [Number(r.product_id), Number(r.units_sold)]),
  );

  const products: ShopProduct[] = (prodRes.data ?? []).map((p) => {
    const variants = (p.variants ?? []) as VariantRow[];
    const inStock = variants.filter((v) => availableOfVariant(v.stock) > 0);
    const sub = categories.find((c) => c.id === p.category_id);
    return {
      id: p.id,
      code: p.product_code,
      name: p.name,
      price: Number(p.price_pkr),
      salePrice: p.sale_price_pkr === null ? null : Number(p.sale_price_pkr),
      type: p.product_type,
      categoryId: p.category_id,
      categoryName: sub?.name ?? '',
      mainCategoryId: sub?.parent_id ?? sub?.id ?? 0,
      available: variants.reduce((sum, v) => sum + availableOfVariant(v.stock), 0),
      // per size / colour, so the shop can take away what is already in the customer's cart
      variants: variants.map((v) => ({ id: v.id, available: availableOfVariant(v.stock) })),
      image: p.image_url ?? null,
      // A1 filters: only sizes / colours that can actually be bought
      sizes: [...new Set(inStock.map((v) => v.size).filter((s): s is string => !!s))],
      colours: [...new Set(inStock.map((v) => v.colour).filter((c): c is string => !!c))],
      createdAt: p.created_at,
      sold: sold.get(p.id) ?? 0,
    };
  });

  return <HomeShop categories={categories} products={products} />;
}
