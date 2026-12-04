'use client';

// Staff dashboard (Annexe A10, A11, A12, A14):
// - only staff can open it (Order Handler, Warehouse/Dispatch, Administrator)
// - new orders awaiting confirmation, with the time left before automatic cancellation
// - orders by status, today's and this week's sales, low-stock variants, alerts
// - checks for new orders every 20 seconds and shows an alert
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/app/lib/supabase/client';
import { formatMoney } from '@/app/lib/format';

type Order = {
  id: number; order_number: string; created_at: string; status: string; order_total: number;
  currency: 'PKR' | 'GBP'; payment_method: string; confirm_deadline: string;
  rate_pkr_per_gbp: number | null; delivery_address: { full_name?: string; city?: string } | null;
};
type Alert = { id: number; type: string; message: string; created_at: string; order_id: number | null };
type LowStock = { sku: string; name: string; size: string | null; colour: string | null; available: number };

const STAGES = [
  ['awaiting_confirmation', 'Awaiting confirmation'],
  ['confirmed', 'Confirmed'],
  ['picking_packing', 'Picking & packing'],
  ['dispatched', 'Dispatched'],
  ['out_for_delivery', 'Out for delivery'],
  ['delivered', 'Delivered'],
  ['not_delivered', 'Delivery failed'],
  ['returned_to_sender', 'Returned to sender'],
  ['cancelled', 'Cancelled'],
  ['return_requested', 'Return requested'],
  ['return_received', 'Return received'],
  ['refunded', 'Refunded'],
] as const;

const ROLE_NAME: Record<string, string> = { order_handler: 'Order Handler', warehouse: 'Warehouse / Dispatch', admin: 'Administrator' };
const PAY_NAME: Record<string, string> = { card: 'Card', cod: 'Cash on delivery', bank_transfer: 'Bank transfer' };

function one<T>(x: T | T[] | null): T | null { return Array.isArray(x) ? x[0] ?? null : x; }

function timeLeft(deadline: string, now: number): { text: string; urgent: boolean } {
  const ms = new Date(deadline).getTime() - now;
  if (ms <= 0) return { text: 'Expired', urgent: true };
  const h = Math.floor(ms / 36e5);
  const m = Math.floor((ms % 36e5) / 6e4);
  const s = Math.floor((ms % 6e4) / 1000);
  return { text: `${h}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`, urgent: ms < 3 * 36e5 };
}

export default function StaffDashboard() {
  const supabase = useMemo(() => createClient(), []);
  const [role, setRole] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);
  const [orders, setOrders] = useState<Order[]>([]);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [lowStock, setLowStock] = useState<LowStock[]>([]);
  const [tab, setTab] = useState<string>('awaiting_confirmation');
  const [now, setNow] = useState(() => Date.now());
  const [toast, setToast] = useState('');
  const knownIds = useRef<Set<number> | null>(null);

  const load = useCallback(async () => {
    await supabase.rpc('cancel_expired_orders'); // A10: auto-cancel anything past its deadline

    const [ordersRes, alertsRes, stockRes] = await Promise.all([
      supabase.from('orders')
        .select('id, order_number, created_at, status, order_total, currency, payment_method, confirm_deadline, rate_pkr_per_gbp, delivery_address')
        .order('created_at', { ascending: false }).limit(200),
      supabase.from('staff_notifications').select('id, type, message, created_at, order_id')
        .eq('is_read', false).order('created_at', { ascending: false }).limit(20),
      supabase.from('stock').select('on_hand, reserved, variants(sku, size, colour, products(name))'),
    ]);

    const list = (ordersRes.data ?? []) as Order[];
    // A10: alert staff when a new order arrives
    if (knownIds.current) {
      const fresh = list.filter((o) => !knownIds.current!.has(o.id));
      if (fresh.length > 0) {
        setToast(`New order ${fresh[0].order_number} is awaiting confirmation`);
        setTimeout(() => setToast(''), 6000);
      }
    }
    knownIds.current = new Set(list.map((o) => o.id));
    setOrders(list);
    setAlerts((alertsRes.data ?? []) as Alert[]);

    type StockRow = { on_hand: number; reserved: number; variants: unknown };
    const low = ((stockRes.data ?? []) as StockRow[]).map((s) => {
      const v = one(s.variants as { sku: string; size: string | null; colour: string | null; products: unknown } | null);
      const p = v ? one(v.products as { name: string } | null) : null;
      return { sku: v?.sku ?? '', name: p?.name ?? '', size: v?.size ?? null, colour: v?.colour ?? null, available: s.on_hand - s.reserved };
    }).filter((s) => s.available <= 5).sort((a, b) => a.available - b.available);
    setLowStock(low);
  }, [supabase]);

  // who is this?
  useEffect(() => {
    (async () => {
      const { data } = await supabase.auth.getUser();
      if (data.user) {
        const { data: p } = await supabase.from('profiles').select('role').eq('id', data.user.id).single();
        setRole(p?.role ?? null);
      }
      setChecked(true);
    })();
  }, [supabase]);

  // load now, then every 20 seconds
  useEffect(() => {
    if (!role || role === 'customer') return;
    load();
    const t = setInterval(load, 20000);
    return () => clearInterval(t);
  }, [role, load]);

  // countdown clock
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  async function markRead(id: number) {
    await supabase.from('staff_notifications').update({ is_read: true }).eq('id', id);
    setAlerts((a) => a.filter((x) => x.id !== id));
  }

  if (!checked) return <main className="mx-auto max-w-6xl px-6 py-16"><div className="h-8 w-64 animate-pulse rounded bg-stone-200" /></main>;

  if (!role || role === 'customer') {
    return (
      <main className="mx-auto max-w-lg px-6 py-20 text-center">
        <h1 className="font-serif text-3xl text-stone-900">Staff only</h1>
        <p className="mt-2 text-sm text-stone-500">Please log in with a Metro Shoes staff account to see this page.</p>
        <Link href="/login?next=/staff" className="mt-6 inline-block rounded-full bg-stone-900 px-6 py-2.5 text-sm font-semibold text-white hover:bg-rose-700">Staff log in</Link>
      </main>
    );
  }

  // ---------- figures ----------
  const toPkr = (o: Order) => Number(o.order_total) * (o.currency === 'GBP' ? Number(o.rate_pkr_per_gbp ?? 0) : 1);
  const startToday = new Date(); startToday.setHours(0, 0, 0, 0);
  const startWeek = new Date(startToday); startWeek.setDate(startWeek.getDate() - 6);
  const sold = orders.filter((o) => o.status !== 'cancelled');
  const salesToday = sold.filter((o) => new Date(o.created_at) >= startToday).reduce((s, o) => s + toPkr(o), 0);
  const salesWeek = sold.filter((o) => new Date(o.created_at) >= startWeek).reduce((s, o) => s + toPkr(o), 0);
  const waiting = orders.filter((o) => o.status === 'awaiting_confirmation');
  const shown = orders.filter((o) => o.status === tab);

  const cards = [
    { label: 'Awaiting confirmation', value: String(waiting.length), accent: waiting.length > 0 },
    { label: 'Orders today', value: String(orders.filter((o) => new Date(o.created_at) >= startToday).length) },
    { label: 'Sales today', value: formatMoney(salesToday, 'PKR') },
    { label: 'Sales last 7 days', value: formatMoney(salesWeek, 'PKR') },
    { label: 'Low-stock variants', value: String(lowStock.length), accent: lowStock.length > 0 },
  ];

  return (
    <main className="min-h-screen bg-stone-50 pb-20">
      {toast && (
        <div className="fixed right-6 top-28 z-50 rounded-2xl bg-stone-900 px-5 py-4 text-sm text-white shadow-2xl">
          <span className="mr-2 inline-block h-2 w-2 animate-ping rounded-full bg-rose-400" />{toast}
        </div>
      )}

      <section className="bg-stone-900 text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-end justify-between gap-4 px-6 py-10">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.3em] text-rose-300">Back office</p>
            <h1 className="mt-2 font-serif text-4xl">Staff dashboard</h1>
            <p className="mt-1 text-sm text-stone-400">Signed in as {ROLE_NAME[role] ?? role} · updates every 20 seconds</p>
          </div>
          <button type="button" onClick={load} className="rounded-full border border-stone-600 px-5 py-2 text-sm hover:border-white">Refresh now</button>
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-6">
        {/* ---------- Figures ---------- */}
        <div className="-mt-6 grid grid-cols-2 gap-4 md:grid-cols-5">
          {cards.map((c) => (
            <div key={c.label} className={`rounded-2xl bg-white p-5 shadow-sm ring-1 ${c.accent ? 'ring-rose-300' : 'ring-stone-200'}`}>
              <p className="text-[11px] font-semibold uppercase tracking-widest text-stone-500">{c.label}</p>
              <p className={`mt-2 font-serif text-2xl ${c.accent ? 'text-rose-700' : 'text-stone-900'}`}>{c.value}</p>
            </div>
          ))}
        </div>

        <div className="mt-10 grid gap-8 lg:grid-cols-3">
          {/* ---------- Orders ---------- */}
          <section className="lg:col-span-2">
            <h2 className="font-serif text-2xl text-stone-900">Orders</h2>
            <div className="mt-4 flex flex-wrap gap-2">
              {STAGES.map(([key, name]) => {
                const count = orders.filter((o) => o.status === key).length;
                return (
                  <button key={key} type="button" onClick={() => setTab(key)}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${tab === key ? 'bg-stone-900 text-white' : 'bg-white text-stone-600 ring-1 ring-stone-200 hover:ring-stone-400'}`}>
                    {name} <span className={tab === key ? 'text-rose-300' : 'text-stone-400'}>{count}</span>
                  </button>
                );
              })}
            </div>

            <div className="mt-4 divide-y divide-stone-200 overflow-hidden rounded-2xl bg-white ring-1 ring-stone-200">
              {shown.length === 0 && <p className="p-8 text-center text-sm text-stone-500">No orders here.</p>}
              {shown.map((o) => {
                const left = timeLeft(o.confirm_deadline, now);
                return (
                  <Link key={o.id} href={`/staff/orders/${o.order_number}`}
                    className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 transition hover:bg-stone-50">
                    <div>
                      <p className="font-mono text-sm font-semibold text-stone-900">{o.order_number}</p>
                      <p className="text-xs text-stone-500">
                        {o.delivery_address?.full_name} · {o.delivery_address?.city} · {PAY_NAME[o.payment_method]}
                      </p>
                    </div>
                    {o.status === 'awaiting_confirmation' && (
                      <span className={`rounded-full px-3 py-1 font-mono text-xs ${left.urgent ? 'bg-rose-100 text-rose-700' : 'bg-stone-100 text-stone-700'}`}>
                        {left.text} left
                      </span>
                    )}
                    <span className="text-sm font-semibold text-stone-900">{formatMoney(Number(o.order_total), o.currency)}</span>
                  </Link>
                );
              })}
            </div>
          </section>

          {/* ---------- Side: alerts and low stock ---------- */}
          <aside className="space-y-6">
            <div className="rounded-2xl bg-white p-5 ring-1 ring-stone-200">
              <h2 className="font-serif text-xl text-stone-900">Alerts</h2>
              {alerts.length === 0 && <p className="mt-3 text-sm text-stone-500">No new alerts.</p>}
              <ul className="mt-3 space-y-3">
                {alerts.map((a) => (
                  <li key={a.id} className="flex gap-3 text-sm">
                    <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${a.type === 'low_stock' ? 'bg-amber-500' : 'bg-rose-600'}`} />
                    <div className="flex-1">
                      <p className="text-stone-800">{a.message}</p>
                      <p className="text-xs text-stone-400">{new Date(a.created_at).toLocaleString('en-GB')}</p>
                    </div>
                    <button type="button" onClick={() => markRead(a.id)} className="text-xs text-stone-400 hover:text-stone-900" title="Mark as read">&#10005;</button>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-2xl bg-white p-5 ring-1 ring-stone-200">
              <h2 className="font-serif text-xl text-stone-900">Low stock <span className="text-sm text-stone-400">(5 or fewer)</span></h2>
              {lowStock.length === 0 && <p className="mt-3 text-sm text-stone-500">All variants are well stocked.</p>}
              <ul className="mt-3 space-y-2 text-sm">
                {lowStock.slice(0, 12).map((s) => (
                  <li key={s.sku} className="flex justify-between gap-2">
                    <span className="text-stone-700">{s.name} <span className="text-xs text-stone-400">{[s.size, s.colour].filter(Boolean).join(' · ')}</span></span>
                    <span className={`font-semibold ${s.available === 0 ? 'text-rose-700' : 'text-amber-600'}`}>{s.available}</span>
                  </li>
                ))}
              </ul>
            </div>
          </aside>
        </div>
      </div>
    </main>
  );
}
