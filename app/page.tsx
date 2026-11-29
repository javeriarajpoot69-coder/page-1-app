import Link from 'next/link';
import { createClient } from '@/app/lib/supabase/server';

type Category = {
  id: number;
  name: string;
  slug: string;
  parent_id: number | null;
  sort: number;
};

export default async function Home() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('categories')
    .select('id, name, slug, parent_id, sort')
    .order('sort');

  if (error) {
    return (
      <main className="mx-auto max-w-3xl p-8">
        <h1 className="text-2xl font-bold text-red-700">Could not load categories</h1>
        <p className="mt-2 text-gray-700">{error.message}</p>
        <p className="mt-2 text-sm text-gray-500">
          Check the values in .env.local and that the SQL files were run in Supabase.
        </p>
      </main>
    );
  }

  const categories: Category[] = data ?? [];
  const mainCategories = categories.filter((c) => c.parent_id === null);

  return (
    <main className="mx-auto max-w-5xl p-6">
      <header className="mb-8 text-center">
        <h1 className="text-3xl font-bold text-gray-900">Metro Shoes</h1>
        <p className="mt-2 text-gray-600">Ladies&apos; footwear, handbags and accessories</p>
      </header>

      <div className="grid gap-6 sm:grid-cols-3">
        {mainCategories.map((main) => (
          <section key={main.id} className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
            <h2 className="mb-3 text-xl font-semibold text-gray-900">{main.name}</h2>
            <ul className="space-y-1">
              {categories
                .filter((sub) => sub.parent_id === main.id)
                .map((sub) => (
                  <li key={sub.id}>
                    <Link href={`/category/${sub.slug}`} className="text-rose-700 hover:underline">
                      {sub.name}
                    </Link>
                  </li>
                ))}
            </ul>
          </section>
        ))}
      </div>
    </main>
  );
}