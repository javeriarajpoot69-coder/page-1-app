'use client';

// Product details: material, fit and care (added after peer-review feedback).
// Reads the product code from the page address and loads the details from Supabase.
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { createClient } from '@/app/lib/supabase/client';

type Details = { material: string | null; fit: string | null; care: string | null };

export default function ProductDetails() {
  const pathname = usePathname();
  const code = decodeURIComponent(pathname.split('/').pop() || '');
  const [details, setDetails] = useState<Details | null>(null);

  useEffect(() => {
    if (!code) return;
    const supabase = createClient();
    supabase
      .from('products')
      .select('material, fit, care')
      .eq('product_code', code)
      .maybeSingle()
      .then(({ data }) => setDetails((data as Details) ?? null));
  }, [code]);

  if (!details || (!details.material && !details.fit && !details.care)) return null;

  const rows: [string, string | null][] = [
    ['Material', details.material],
    ['Fit', details.fit],
    ['Care', details.care],
  ];

  return (
    <div className="rounded-2xl bg-white p-5 ring-1 ring-stone-200">
      <p className="mb-3 text-xs font-semibold uppercase tracking-widest text-stone-500">Product details</p>
      <dl className="space-y-2 text-sm">
        {rows.filter(([, v]) => v).map(([label, value]) => (
          <div key={label} className="flex gap-3">
            <dt className="w-20 shrink-0 font-semibold text-stone-900">{label}</dt>
            <dd className="text-stone-700">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
