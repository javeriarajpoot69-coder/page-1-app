// My account page: profile details, loyalty tier and recent orders.
// Only logged-in customers can see it; others are sent to the login page.
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { createClient } from '@/app/lib/supabase/server';
import { formatMoney } from '@/app/lib/format';
import LogoutButton from '@/app/components/LogoutButton';

const TIERS = [
  { name: 'Bronze', rule: 'Under Rs 50,000 spent', discount: '0%' },
  { name: 'Silver', rule: 'Rs 50,000 or more', discount: '5% off' },
  { name: 'Gold', rule: 'Rs 150,000 or more', discount: '10% off' },
];

const STATUS_TEXT: Record<string, string> = {
  awaiting_confirmation: 'Awaiting confirmation',
  confirmed: 'Confirmed',
  picking_packing: 'Being prepared',
  dispatched: 'Dispatched',
  out_for_delivery: 'Out for delivery',
  delivered: 'Delivered',
  not_delivered: 'Delivery attempt failed',
  returned_to_sender: 'Returned to sender',
  cancelled: 'Cancelled',
  return_requested: 'Return requested',
  return_received: 'Return received',
  refunded: 'Refunded',
};

const ROLE_NAME: Record<string, string> = {
  order_handler: 'Order Handler',
  warehouse: 'Warehouse / Dispatch',
  admin: 'Administrator',
};

export default async function AccountPage() {
  await connection(); // always show the latest orders, so build this page fresh
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  const user = auth.user;
  if (!user) redirect('/login');

  const [{ data: profile }, { data: orders }] = await Promise.all([
    supabase.from('profiles').select('full_name, mobile, region, role, loyalty_tier').eq('id', user.id).single(),
    supabase.from('orders').select('order_number, created_at, status, order_total, currency')
      .order('created_at', { ascending: false }).limit(10),
  ]);

  const role = profile?.role ?? 'customer';
  const isStaff = role !== 'customer';
  const fullName = profile?.full_name || 'Customer';
  const tier = profile?.loyalty_tier || 'Bronze';
  const region = profile?.region === 'UK' ? 'United Kingdom (GBP)' : 'Pakistan (PKR)';
  const initials = fullName.split(' ').map((w: string) => w.charAt(0)).join('').slice(0, 2).toUpperCase();
  const joined = new Date(user.created_at).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });

  const details = [
    { label: 'Full name', value: fullName },
    { label: 'Email', value: user.email ?? '' },
    { label: 'Mobile', value: profile?.mobile || 'Not added' },
    { label: 'Region', value: region },
  ];

  return (
    <main className="min-h-screen bg-stone-50 pb-20">
      {/* ---------- Top banner ---------- */}
      <section className="bg-stone-900 text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-6 px-6 py-12">
          <div className="flex h-20 w-20 items-center justify-center rounded-full bg-rose-700 font-serif text-3xl">
            {initials}
          </div>
          <div className="flex-1">
            <p className="text-xs font-semibold uppercase tracking-[0.3em] text-rose-300">My account</p>
            <h1 className="mt-2 font-serif text-3xl md:text-4xl">Welcome back, {fullName.split(' ')[0]}</h1>
            <p className="mt-1 text-sm text-stone-400">Member since {joined}</p>
          </div>
          <span className="rounded-full border border-amber-300/60 px-4 py-1.5 text-xs font-semibold uppercase tracking-widest text-amber-200">
            {tier} member
          </span>
        </div>
      </section>

      <div className="mx-auto grid max-w-6xl gap-8 px-6 pt-10 lg:grid-cols-3">
        {/* ---------- Left: orders ---------- */}
        <section className="lg:col-span-2">
          <div className="mb-4 flex items-end justify-between">
            <h2 className="font-serif text-2xl text-stone-900">Recent orders</h2>
            <Link href="/#shop" className="text-sm text-stone-600 underline-offset-4 hover:text-rose-700 hover:underline">
              Continue shopping &rarr;
            </Link>
          </div>

          {orders && orders.length > 0 ? (
            <div className="divide-y divide-stone-200 overflow-hidden rounded-2xl bg-white ring-1 ring-stone-200">
              <div className="hidden grid-cols-[1.4fr_1fr_8rem] gap-x-4 bg-stone-50 px-6 py-2.5 text-[11px] font-semibold uppercase tracking-widest text-stone-500 sm:grid">
                <span>Order</span>
                <span>Status</span>
                <span className="text-right">Total</span>
              </div>
              {orders.map((o) => (
                <Link key={o.order_number} href={`/account/orders/${o.order_number}`}
                  className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2 px-6 py-4 transition hover:bg-stone-50 sm:grid-cols-[1.4fr_1fr_8rem]">
                  <div>
                    <p className="font-medium text-stone-900">{o.order_number}</p>
                    <p className="text-xs text-stone-500">
                      {new Date(o.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                    </p>
                  </div>
                  <span className="order-3 col-span-2 justify-self-start sm:order-none sm:col-span-1">
                    <span className="inline-block w-44 rounded-full bg-stone-100 px-3 py-1 text-center text-xs font-medium text-stone-700">
                      {STATUS_TEXT[o.status] ?? o.status}
                    </span>
                  </span>
                  <p className="text-right font-semibold tabular-nums text-stone-900">{formatMoney(Number(o.order_total), o.currency)}</p>
                </Link>
              ))}
            </div>
          ) : (
            <div className="rounded-2xl bg-white px-6 py-14 text-center ring-1 ring-stone-200">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.4}
                className="mx-auto h-10 w-10 text-stone-300">
                <path d="M6 8h12l-1 13H7L6 8zM9 8V6a3 3 0 0 1 6 0v2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <p className="mt-4 font-serif text-xl text-stone-900">No orders yet</p>
              <p className="mt-1 text-sm text-stone-500">When you place an order, you can track it here.</p>
              <Link href="/#shop"
                className="mt-6 inline-block rounded-full bg-stone-900 px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-rose-700">
                Start shopping
              </Link>
            </div>
          )}

          {/* ---------- Loyalty tiers ---------- */}
          <h2 className="mb-4 mt-10 font-serif text-2xl text-stone-900">Loyalty rewards</h2>
          <div className="grid gap-4 sm:grid-cols-3">
            {TIERS.map((t) => {
              const mine = t.name === tier;
              return (
                <div key={t.name}
                  className={`rounded-2xl p-5 ring-1 transition ${mine ? 'bg-stone-900 text-white ring-stone-900' : 'bg-white text-stone-900 ring-stone-200'}`}>
                  <p className="text-xs font-semibold uppercase tracking-widest">{t.name}</p>
                  <p className="mt-3 font-serif text-2xl">{t.discount}</p>
                  <p className={`mt-1 text-xs ${mine ? 'text-stone-300' : 'text-stone-500'}`}>{t.rule} in 12 months</p>
                  {mine && <p className="mt-3 text-xs font-semibold text-rose-300">Your current tier</p>}
                </div>
              );
            })}
          </div>
        </section>

        {/* ---------- Right: details ---------- */}
        <aside className="space-y-6">
          {/* ---------- Staff only: admin panel / orders dashboard ---------- */}
          {isStaff && (
            <div className="rounded-2xl bg-stone-900 p-6 text-white">
              <p className="text-xs font-semibold uppercase tracking-[0.3em] text-rose-300">{ROLE_NAME[role] ?? 'Staff'}</p>
              <h2 className="mt-2 font-serif text-xl">Shop management</h2>
              <div className="mt-4 flex flex-col gap-3">
                {role === 'admin' && (
                  <Link href="/admin"
                    className="rounded-full bg-white px-5 py-2.5 text-center text-sm font-semibold text-stone-900 transition hover:bg-rose-100">
                    Admin panel: add, edit and hide products
                  </Link>
                )}
                <Link href="/staff"
                  className="rounded-full border border-white/30 px-5 py-2.5 text-center text-sm font-semibold transition hover:bg-white hover:text-stone-900">
                  Orders dashboard
                </Link>
              </div>
            </div>
          )}

          <div className="rounded-2xl bg-white p-6 ring-1 ring-stone-200">
            <h2 className="font-serif text-xl text-stone-900">Account details</h2>
            <dl className="mt-4 space-y-4">
              {details.map((d) => (
                <div key={d.label}>
                  <dt className="text-xs uppercase tracking-widest text-stone-500">{d.label}</dt>
                  <dd className="mt-0.5 break-words text-sm text-stone-900">{d.value}</dd>
                </div>
              ))}
            </dl>
            <Link href="/account/details"
              className="mt-5 inline-block rounded-full px-4 py-2 text-xs font-semibold text-stone-700 ring-1 ring-stone-300 transition hover:bg-stone-900 hover:text-white">
              Edit details &amp; addresses
            </Link>
          </div>

          <div className="rounded-2xl bg-white p-6 ring-1 ring-stone-200">
            <h2 className="font-serif text-xl text-stone-900">Quick links</h2>
            <div className="mt-4 flex flex-col gap-3 text-sm">
              <Link href="/wishlist" className="text-stone-700 hover:text-rose-700">My wishlist &rarr;</Link>
              <Link href="/cart" className="text-stone-700 hover:text-rose-700">View my cart &rarr;</Link>
              <Link href="/#shop" className="text-stone-700 hover:text-rose-700">Browse products &rarr;</Link>
              <div className="border-t border-stone-200 pt-3"><LogoutButton /></div>
            </div>
          </div>
        </aside>
      </div>
    </main>
  );
}
