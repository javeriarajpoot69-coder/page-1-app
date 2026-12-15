'use client';

// Wishlist heart button (Annexe A2) - shown on the product page.
// Logged-in customers can save or remove the product; guests are sent to log in first.
import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/app/lib/supabase/client';

export default function WishlistButton({ productCode }: { productCode: string }) {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();
  const [userId, setUserId] = useState<string | null>(null);
  const [productId, setProductId] = useState<number | null>(null);
  const [saved, setSaved] = useState(false);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      const { data } = await supabase.auth.getUser();
      const { data: prod } = await supabase.from('products').select('id').eq('product_code', productCode).maybeSingle();
      setProductId(prod?.id ?? null);
      if (data.user && prod) {
        setUserId(data.user.id);
        const { data: row } = await supabase.from('wishlists')
          .select('product_id').eq('customer_id', data.user.id).eq('product_id', prod.id).maybeSingle();
        setSaved(!!row);
      }
      setReady(true);
    })();
  }, [supabase, productCode]);

  async function toggle() {
    if (!userId) {
      router.push(`/login?next=/product/${productCode}`);
      return;
    }
    if (!productId || busy) return;
    setBusy(true);
    if (saved) {
      const { error } = await supabase.from('wishlists').delete().eq('customer_id', userId).eq('product_id', productId);
      if (!error) setSaved(false);
    } else {
      const { error } = await supabase.from('wishlists').insert({ customer_id: userId, product_id: productId });
      if (!error) setSaved(true);
    }
    setBusy(false);
  }

  return (
    <button type="button" onClick={toggle} disabled={!ready || busy}
      className={`mt-4 inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold ring-1 transition disabled:opacity-60 ${
        saved ? 'bg-rose-50 text-rose-700 ring-rose-200 hover:bg-rose-100' : 'bg-white text-stone-800 ring-stone-300 hover:bg-stone-100'
      }`}>
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill={saved ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={1.6}>
        <path strokeLinejoin="round" d="M12 20s-7-4.4-9.2-8.6C1.3 8.4 3 5 6.4 5c2 0 3.6 1.1 4.6 2.6C12 6.1 13.6 5 15.6 5 19 5 20.7 8.4 19.2 11.4 17 15.6 12 20 12 20z" />
      </svg>
      {saved ? 'Saved to wishlist' : 'Save to wishlist'}
    </button>
  );
}
