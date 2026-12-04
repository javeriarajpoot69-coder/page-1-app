'use client';

// Customer: one order (Annexe A11, A13)
// - progress, courier and tracking number, every message sent to the customer
// - cancel the order until it reaches Picking and packing
// - request a return within 14 days of delivery (not pierced jewellery)
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { createClient } from '@/app/lib/supabase/client';
import { formatMoney } from '@/app/lib/format';

type Item = { id: number; quantity: number; unit_price: number; is_sale_item: boolean; variants: unknown };
type Order = {
  id: number; order_number: string; created_at: string; status: string; currency: 'PKR' | 'GBP';
  delivery_address: Record<string, string>; discount_total: number; delivery_charge: number; cod_fee: number;
  tax_included: number; order_total: number; payment_method: string; payment_status: string;
  courier: string | null; tracking_number: string | null; delivered_at: string | null; order_items: Item[];
};
type Ret = { id: number; order_item_id: number; quantity: number; reason: string; status: string; decision: string | null; refund_amount: number | null };
type Note = { id: number; channel: string; message: string; created_at: string };

const STATUS: Record<string, string> = {
  awaiting_confirmation: 'Order received – we will contact you to confirm', confirmed: 'Order confirmed',
  picking_packing: 'Being prepared', dispatched: 'Dispatched', out_for_delivery: 'Out for delivery', delivered: 'Delivered',
  not_delivered: 'Delivery attempt failed', returned_to_sender: 'Returned to sender', cancelled: 'Cancelled',
  return_requested: 'Return requested', return_received: 'Return received', refunded: 'Refunded',
};
const FLOW = ['awaiting_confirmation', 'confirmed', 'picking_packing', 'dispatched', 'out_for_delivery', 'delivered'];
const SHORT = ['Received', 'Confirmed', 'Preparing', 'Dispatched', 'Out for delivery', 'Delivered'];
const PAY: Record<string, string> = { card: 'Card', cod: 'Cash on delivery', bank_transfer: 'Bank transfer' };

function one<T>(x: T | T[] | null): T | null { return Array.isArray(x) ? x[0] ?? null : x; }
const box = 'rounded-2xl bg-white p-6 ring-1 ring-stone-200';
const input = 'w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm outline-none focus:border-stone-900';

export default function MyOrderPage() {
  const { number } = useParams<{ number: string }>();
  const supabase = useMemo(() => createClient(), []);
  const [order, setOrder] = useState<Order | null>(null);
  const [returns, setReturns] = useState<Ret[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [returning, setReturning] = useState<number | null>(null);
  const [retForm, setRetForm] = useState({ qty: 1, reason: '' });

  const load = useCallback(async () => {
    const { data: o } = await supabase.from('orders')
      .select('*, order_items(id, quantity, unit_price, is_sale_item, variants(size, colour, products(name, image_url, categories(slug))))')
      .eq('order_number', number).maybeSingle();
    setOrder(o as Order | null);
    if (o) {
      const [r, n] = await Promise.all([
        supabase.from('returns').select('*').in('order_item_id', (o.order_items as Item[]).map((i) => i.id)),
        supabase.from('customer_notifications').select('*').eq('order_id', o.id).order('created_at', { ascending: false }),
      ]);
      setReturns((r.data ?? []) as Ret[]);
      setNotes((n.data ?? []) as Note[]);
    }
    setLoading(false);
  }, [supabase, number]);

  useEffect(() => { load(); }, [load]);

  async function cancelOrder() {
    setBusy(true); setError('');
    const { error: e } = await supabase.rpc('cancel_my_order', { p_order_number: number });
    setBusy(false); setConfirmCancel(false);
    if (e) setError(e.message); else load();
  }

  async function sendReturn(itemId: number) {
    setBusy(true); setError('');
    const { error: e } = await supabase.rpc('request_return', { p_order_item: itemId, p_qty: retForm.qty, p_reason: retForm.reason });
    setBusy(false);
    if (e) { setError(e.message); return; }
    setReturning(null); setRetForm({ qty: 1, reason: '' }); load();
  }

  if (loading) return <main className="mx-auto max-w-5xl px-6 py-16"><div className="h-8 w-64 animate-pulse rounded bg-stone-200" /></main>;
  if (!order) {
    return (
      <main className="mx-auto max-w-lg px-6 py-20 text-center">
        <h1 className="font-serif text-3xl">Order not found</h1>
        <Link href="/account" className="mt-4 inline-block text-sm underline">Back to my account</Link>
      </main>
    );
  }

  const money = (n: number) => formatMoney(Number(n), order.currency);
  const step = FLOW.indexOf(order.status);
  const canCancel = ['awaiting_confirmation', 'confirmed'].includes(order.status);
  const daysLeft = order.delivered_at ? 14 - Math.floor((Date.now() - new Date(order.delivered_at).getTime()) / 864e5) : 0;
  const canReturn = !!order.delivered_at && daysLeft > 0 && ['delivered', 'return_requested', 'return_received'].includes(order.status);
  const a = order.delivery_address ?? {};

  return (
    <main className="min-h-screen bg-stone-50 pb-20">
      <section className="bg-stone-900 text-white">
        <div className="mx-auto max-w-5xl px-6 py-10">
          <Link href="/account" className="text-xs uppercase tracking-widest text-stone-400 hover:text-white">&larr; My account</Link>
          <h1 className="mt-2 font-mono text-3xl">{order.order_number}</h1>
          <p className="mt-2 text-lg text-rose-200">{STATUS[order.status]}</p>
          <p className="text-sm text-stone-400">Placed {new Date(order.created_at).toLocaleString('en-GB')}</p>
        </div>
      </section>

      <div className="mx-auto max-w-5xl px-6 pt-8">
        {/* ---------- Progress ---------- */}
        {step >= 0 && (
          <ol className="mb-8 grid grid-cols-6 gap-2">
            {SHORT.map((s, i) => (
              <li key={s} className="text-center">
                <div className={`mx-auto flex h-8 w-8 items-center justify-center rounded-full text-xs font-semibold ${i <= step ? 'bg-rose-700 text-white' : 'bg-stone-200 text-stone-500'}`}>
                  {i <= step ? '✓' : i + 1}
                </div>
                <p className={`mt-2 text-[11px] ${i <= step ? 'font-semibold text-stone-900' : 'text-stone-400'}`}>{s}</p>
              </li>
            ))}
          </ol>
        )}

        {error && <p className="mb-6 rounded-xl bg-red-50 p-4 text-sm text-red-700 ring-1 ring-red-200">{error}</p>}

        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            <section className={box}>
              <h2 className="font-serif text-2xl text-stone-900">Items</h2>
              <ul className="mt-4 divide-y divide-stone-100">
                {order.order_items.map((i) => {
                  const v = one(i.variants as { size: string | null; colour: string | null; products: unknown } | null);
                  const p = v ? one(v.products as { name: string; image_url: string | null; categories: unknown } | null) : null;
                  const cat = p ? one(p.categories as { slug: string } | null) : null;
                  const itemReturns = returns.filter((r) => r.order_item_id === i.id);
                  const returnedQty = itemReturns.reduce((s, r) => s + r.quantity, 0);
                  const jewellery = cat?.slug === 'jewellery';
                  return (
                    <li key={i.id} className="py-4">
                      <div className="flex items-center gap-4">
                        <div className="h-16 w-14 shrink-0 overflow-hidden rounded-lg bg-stone-200">
                          {p?.image_url && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={p.image_url} alt="" className="h-full w-full object-cover" />
                          )}
                        </div>
                        <div className="flex-1 text-sm">
                          <p className="font-medium text-stone-900">{p?.name}</p>
                          <p className="text-xs text-stone-500">{[v?.size && `Size ${v.size}`, v?.colour].filter(Boolean).join(' · ')} · Qty {i.quantity}{i.is_sale_item && ' · Sale'}</p>
                        </div>
                        <p className="text-sm font-medium">{money(i.unit_price * i.quantity)}</p>
                      </div>

                      {itemReturns.map((r) => (
                        <p key={r.id} className="mt-2 rounded-lg bg-stone-50 px-3 py-2 text-xs text-stone-600">
                          Return of {r.quantity}: {r.status === 'requested' ? 'requested – please send the item back to us' : `received – ${r.decision?.replace('_', ' ')}${r.refund_amount ? ' of ' + money(r.refund_amount) : ''}`}
                        </p>
                      ))}

                      {canReturn && returnedQty < i.quantity && (
                        jewellery ? (
                          <p className="mt-2 text-xs text-stone-400">Pierced jewellery cannot be returned for hygiene reasons.</p>
                        ) : returning === i.id ? (
                          <div className="mt-3 grid gap-2 rounded-xl bg-stone-50 p-3 sm:grid-cols-4">
                            <select className={input} value={retForm.qty} onChange={(e) => setRetForm({ ...retForm, qty: Number(e.target.value) })} aria-label="Quantity to return">
                              {Array.from({ length: i.quantity - returnedQty }, (_, n) => n + 1).map((n) => <option key={n} value={n}>{n}</option>)}
                            </select>
                            <input className={`${input} sm:col-span-3`} placeholder="Reason (e.g. too small)" value={retForm.reason}
                              onChange={(e) => setRetForm({ ...retForm, reason: e.target.value })} />
                            <p className="text-xs text-stone-500 sm:col-span-4">
                              {i.is_sale_item ? 'Sale items are exchanged or refunded as store credit.' : 'Full-price items are refunded to your original payment method.'} Items must be unworn and in the original packaging.
                            </p>
                            <div className="flex gap-2 sm:col-span-4">
                              <button type="button" disabled={busy} onClick={() => sendReturn(i.id)} className="rounded-full bg-stone-900 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-40">Send return request</button>
                              <button type="button" onClick={() => setReturning(null)} className="rounded-full px-4 py-2 text-xs font-semibold ring-1 ring-stone-300">Cancel</button>
                            </div>
                          </div>
                        ) : (
                          <button type="button" onClick={() => { setReturning(i.id); setRetForm({ qty: 1, reason: '' }); }}
                            className="mt-2 text-xs font-semibold text-stone-700 underline underline-offset-4 hover:text-rose-700">
                            Return this item ({daysLeft} {daysLeft === 1 ? 'day' : 'days'} left)
                          </button>
                        )
                      )}
                    </li>
                  );
                })}
              </ul>
              <dl className="mt-2 space-y-1.5 border-t border-stone-200 pt-4 text-sm">
                {Number(order.discount_total) > 0 && <div className="flex justify-between text-emerald-700"><dt>Discounts</dt><dd>&minus;{money(order.discount_total)}</dd></div>}
                <div className="flex justify-between text-stone-600"><dt>Delivery</dt><dd>{Number(order.delivery_charge) === 0 ? 'Free' : money(order.delivery_charge)}</dd></div>
                {Number(order.cod_fee) > 0 && <div className="flex justify-between text-stone-600"><dt>Cash on delivery fee</dt><dd>{money(order.cod_fee)}</dd></div>}
                <div className="flex justify-between pt-2 text-base font-semibold"><dt>Total</dt><dd>{money(order.order_total)}</dd></div>
                <div className="flex justify-between text-xs text-stone-500"><dt>Tax included</dt><dd>{money(order.tax_included)}</dd></div>
              </dl>
            </section>

            {canCancel && (
              <section className={box}>
                <h2 className="font-serif text-xl text-stone-900">Changed your mind?</h2>
                <p className="mt-1 text-sm text-stone-500">You can cancel until we start preparing your order.</p>
                {confirmCancel ? (
                  <div className="mt-4 flex flex-wrap items-center gap-3">
                    <p className="text-sm font-medium text-rose-700">Cancel this order?</p>
                    <button type="button" disabled={busy} onClick={cancelOrder} className="rounded-full bg-rose-700 px-5 py-2 text-sm font-semibold text-white hover:bg-rose-600 disabled:opacity-40">Yes, cancel it</button>
                    <button type="button" onClick={() => setConfirmCancel(false)} className="rounded-full px-5 py-2 text-sm font-semibold ring-1 ring-stone-300">No, keep it</button>
                  </div>
                ) : (
                  <button type="button" onClick={() => setConfirmCancel(true)} className="mt-4 rounded-full px-5 py-2 text-sm font-semibold text-stone-900 ring-1 ring-stone-300 hover:ring-rose-700 hover:text-rose-700">Cancel order</button>
                )}
              </section>
            )}
          </div>

          <aside className="space-y-6">
            <section className={box}>
              <h2 className="font-serif text-xl text-stone-900">Delivery</h2>
              <p className="mt-3 text-sm text-stone-600">{[a.full_name, a.line1, a.line2, a.city, a.province, a.postcode].filter(Boolean).join(', ')}</p>
              {order.courier && (
                <p className="mt-3 rounded-xl bg-stone-50 p-3 text-sm">{order.courier}<br /><span className="font-mono text-xs">Tracking: {order.tracking_number}</span></p>
              )}
            </section>
            <section className={box}>
              <h2 className="font-serif text-xl text-stone-900">Payment</h2>
              <p className="mt-3 text-sm">{PAY[order.payment_method]}</p>
              <p className="text-sm capitalize text-stone-500">{order.payment_status.replace('_', ' ')}</p>
            </section>
            <section className={box}>
              <h2 className="font-serif text-xl text-stone-900">Updates sent to you</h2>
              {notes.length === 0 && <p className="mt-3 text-sm text-stone-500">None yet.</p>}
              <ul className="mt-3 space-y-2">
                {notes.filter((n) => n.channel === 'email').map((n) => (
                  <li key={n.id} className="text-xs text-stone-600">
                    <span className="text-stone-400">{new Date(n.created_at).toLocaleString('en-GB')}</span><br />{n.message.split(': ').slice(1).join(': ')}
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-[11px] text-stone-400">Sent by email and SMS.</p>
            </section>
          </aside>
        </div>
      </div>
    </main>
  );
}
