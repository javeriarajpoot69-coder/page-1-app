'use client';

// Staff: one order (Annexe A10, A11, A13, A14)
// - Order Handler records each contact attempt and its outcome
// - Warehouse/Dispatch tick the pick list, then move the order to the next stage only
// - every change is logged with the staff member and time, and the customer is notified
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { createClient } from '@/app/lib/supabase/client';
import { formatMoney } from '@/app/lib/format';

type Item = {
  id: number; quantity: number; unit_price: number; line_discount: number; is_sale_item: boolean;
  variants: unknown;
};
type Order = {
  id: number; order_number: string; created_at: string; status: string; currency: 'PKR' | 'GBP';
  delivery_address: Record<string, string>; goods_total: number; discount_total: number; delivery_charge: number;
  cod_fee: number; tax_included: number; order_total: number; promo_code: string | null;
  payment_method: string; payment_status: string; card_last4: string | null; confirm_deadline: string;
  courier: string | null; tracking_number: string | null; delivery_attempts: number; delivered_at: string | null;
  order_items: Item[];
};
type Contact = { id: number; method: string; outcome: string; notes: string | null; created_at: string };
type History = { id: number; old_status: string | null; new_status: string; note: string | null; created_at: string; staff_id: string | null };
type Note = { id: number; channel: string; message: string; created_at: string };
type Ret = { id: number; order_item_id: number; quantity: number; reason: string; status: string; condition: string | null; decision: string | null; refund_amount: number | null };

const STATUS: Record<string, string> = {
  awaiting_confirmation: 'Awaiting confirmation', confirmed: 'Confirmed', picking_packing: 'Picking & packing',
  dispatched: 'Dispatched', out_for_delivery: 'Out for delivery', delivered: 'Delivered',
  not_delivered: 'Delivery failed', returned_to_sender: 'Returned to sender', cancelled: 'Cancelled',
  return_requested: 'Return requested', return_received: 'Return received', refunded: 'Refunded',
};
const FLOW = ['awaiting_confirmation', 'confirmed', 'picking_packing', 'dispatched', 'out_for_delivery', 'delivered'];
const OUTCOME: Record<string, string> = { confirmed: 'Confirmed', amended: 'Amended', cancelled: 'Cancelled by customer', no_response: 'No response' };
const PAY: Record<string, string> = { card: 'Card', cod: 'Cash on delivery', bank_transfer: 'Bank transfer' };

function one<T>(x: T | T[] | null): T | null { return Array.isArray(x) ? x[0] ?? null : x; }
const box = 'rounded-2xl bg-white p-6 ring-1 ring-stone-200';
const input = 'w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm outline-none focus:border-stone-900';
const btnDark = 'rounded-full bg-stone-900 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-rose-700 disabled:opacity-40';
const btnLight = 'rounded-full px-5 py-2.5 text-sm font-semibold text-stone-900 ring-1 ring-stone-300 transition hover:ring-stone-900 disabled:opacity-40';

export default function StaffOrderPage() {
  const { number } = useParams<{ number: string }>();
  const supabase = useMemo(() => createClient(), []);
  const [role, setRole] = useState<string | null>(null);
  const [order, setOrder] = useState<Order | null>(null);
  const [customer, setCustomer] = useState<{ full_name: string; mobile: string | null } | null>(null);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [history, setHistory] = useState<History[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [returns, setReturns] = useState<Ret[]>([]);
  const [retChoice, setRetChoice] = useState<Record<number, { condition: string; decision: string }>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const [contact, setContact] = useState({ method: 'phone', outcome: 'confirmed', notes: '' });
  const [ticked, setTicked] = useState<Record<number, boolean>>({});
  const [courier, setCourier] = useState('');
  const [tracking, setTracking] = useState('');
  const [failReason, setFailReason] = useState('');

  const load = useCallback(async () => {
    const { data: auth } = await supabase.auth.getUser();
    if (auth.user) {
      const { data: p } = await supabase.from('profiles').select('role').eq('id', auth.user.id).single();
      setRole(p?.role ?? null);
    }
    const { data: o } = await supabase.from('orders')
      .select('*, order_items(id, quantity, unit_price, line_discount, is_sale_item, variants(sku, size, colour, products(name, image_url, product_type)))')
      .eq('order_number', number).maybeSingle();
    if (!o) { setLoading(false); return; }
    setOrder(o as Order);

    const [c, h, n, cust, r] = await Promise.all([
      supabase.from('contact_attempts').select('*').eq('order_id', o.id).order('created_at'),
      supabase.from('order_status_history').select('*').eq('order_id', o.id).order('created_at'),
      supabase.from('customer_notifications').select('*').eq('order_id', o.id).order('created_at', { ascending: false }),
      supabase.from('profiles').select('full_name, mobile').eq('id', o.customer_id).maybeSingle(),
      supabase.from('returns').select('*').in('order_item_id', (o.order_items as Item[]).map((i) => i.id)).order('id'),
    ]);
    setReturns((r.data ?? []) as Ret[]);
    setContacts((c.data ?? []) as Contact[]);
    setHistory((h.data ?? []) as History[]);
    setNotes((n.data ?? []) as Note[]);
    setCustomer(cust.data);
    setLoading(false);
  }, [supabase, number]);

  useEffect(() => { load(); }, [load]);

  async function run(fn: string, args: Record<string, unknown>) {
    setBusy(true);
    setError('');
    const { error: e } = await supabase.rpc(fn, args);
    setBusy(false);
    if (e) { setError(e.message); return false; }
    await load();
    return true;
  }

  async function saveContact() {
    const ok = await run('record_contact', { p_order: order!.id, p_method: contact.method, p_outcome: contact.outcome, p_notes: contact.notes });
    if (ok) setContact({ method: 'phone', outcome: 'confirmed', notes: '' });
  }

  async function advance(next: string, extra: Record<string, unknown> = {}) {
    const ok = await run('advance_order', { p_order: order!.id, p_new: next, ...extra });
    if (ok) { setCourier(''); setTracking(''); setFailReason(''); }
  }

  if (loading) return <main className="mx-auto max-w-6xl px-6 py-16"><div className="h-8 w-64 animate-pulse rounded bg-stone-200" /></main>;
  if (!role || role === 'customer') {
    return <main className="mx-auto max-w-lg px-6 py-20 text-center"><h1 className="font-serif text-3xl">Staff only</h1></main>;
  }
  if (!order) {
    return (
      <main className="mx-auto max-w-lg px-6 py-20 text-center">
        <h1 className="font-serif text-3xl">Order not found</h1>
        <Link href="/staff" className="mt-4 inline-block text-sm underline">Back to dashboard</Link>
      </main>
    );
  }

  const money = (n: number) => formatMoney(Number(n), order.currency);
  const canContact = (role === 'order_handler' || role === 'admin') && order.status === 'awaiting_confirmation';
  const canMove = role === 'warehouse' || role === 'admin';
  const a = order.delivery_address ?? {};
  const allTicked = order.order_items.every((i) => ticked[i.id]);
  const step = FLOW.indexOf(order.status);

  return (
    <main className="min-h-screen bg-stone-50 pb-20 print:bg-white">
      <section className="bg-stone-900 text-white print:hidden">
        <div className="mx-auto flex max-w-6xl flex-wrap items-end justify-between gap-4 px-6 py-8">
          <div>
            <Link href="/staff" className="text-xs uppercase tracking-widest text-stone-400 hover:text-white">&larr; Dashboard</Link>
            <h1 className="mt-2 font-mono text-3xl">{order.order_number}</h1>
            <p className="mt-1 text-sm text-stone-400">Placed {new Date(order.created_at).toLocaleString('en-GB')}</p>
          </div>
          <div className="flex items-center gap-3">
            <span className="rounded-full bg-rose-700 px-4 py-1.5 text-xs font-semibold uppercase tracking-widest">{STATUS[order.status]}</span>
            {['picking_packing', 'dispatched'].includes(order.status) && (
              <button type="button" onClick={() => window.print()} className="rounded-full border border-stone-500 px-4 py-1.5 text-xs font-semibold hover:border-white">
                Print invoice &amp; packing slip
              </button>
            )}
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-6 pt-8">
        {/* ---------- Progress bar ---------- */}
        {step >= 0 && (
          <ol className="mb-8 grid grid-cols-6 gap-2 print:hidden">
            {FLOW.map((s, i) => (
              <li key={s} className="text-center">
                <div className={`h-1.5 rounded-full ${i <= step ? 'bg-rose-700' : 'bg-stone-200'}`} />
                <p className={`mt-2 text-[11px] ${i <= step ? 'font-semibold text-stone-900' : 'text-stone-400'}`}>{STATUS[s]}</p>
              </li>
            ))}
          </ol>
        )}

        {error && <p className="mb-6 rounded-xl bg-red-50 p-4 text-sm text-red-700 ring-1 ring-red-200 print:hidden">{error}</p>}

        <div className="grid gap-6 lg:grid-cols-3">
          {/* ================= Left ================= */}
          <div className="space-y-6 lg:col-span-2">
            {/* ---- Items / pick list ---- */}
            <section className={box}>
              <h2 className="font-serif text-2xl text-stone-900">{order.status === 'picking_packing' ? 'Pick list' : 'Items'}</h2>
              {order.status === 'picking_packing' && (
                <p className="mt-1 text-sm text-stone-500 print:hidden">Tick each item as you pick it from the shelf.</p>
              )}
              <ul className="mt-4 divide-y divide-stone-100">
                {order.order_items.map((i) => {
                  const v = one(i.variants as { sku: string; size: string | null; colour: string | null; products: unknown } | null);
                  const p = v ? one(v.products as { name: string; image_url: string | null } | null) : null;
                  return (
                    <li key={i.id} className="flex items-center gap-4 py-3">
                      {order.status === 'picking_packing' && (
                        <input type="checkbox" checked={!!ticked[i.id]} onChange={(e) => setTicked({ ...ticked, [i.id]: e.target.checked })}
                          className="h-5 w-5 accent-rose-700 print:hidden" aria-label={`Picked ${p?.name}`} />
                      )}
                      <div className="h-14 w-12 shrink-0 overflow-hidden rounded-lg bg-stone-200">
                        {p?.image_url && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={p.image_url} alt="" className="h-full w-full object-cover" />
                        )}
                      </div>
                      <div className="flex-1 text-sm">
                        <p className="font-medium text-stone-900">{p?.name}</p>
                        <p className="font-mono text-xs text-stone-500">{v?.sku} · {[v?.size && `Size ${v.size}`, v?.colour].filter(Boolean).join(' · ')}</p>
                      </div>
                      <p className="text-sm text-stone-600">× {i.quantity}</p>
                      <p className="w-28 text-right text-sm font-medium">{money(i.unit_price * i.quantity)}</p>
                    </li>
                  );
                })}
              </ul>
              <dl className="mt-4 space-y-1.5 border-t border-stone-200 pt-4 text-sm">
                <div className="flex justify-between text-stone-600"><dt>Discounts{order.promo_code && ` (incl. ${order.promo_code})`}</dt><dd>&minus;{money(order.discount_total)}</dd></div>
                <div className="flex justify-between text-stone-600"><dt>Delivery</dt><dd>{money(order.delivery_charge)}</dd></div>
                {Number(order.cod_fee) > 0 && <div className="flex justify-between text-stone-600"><dt>COD fee</dt><dd>{money(order.cod_fee)}</dd></div>}
                <div className="flex justify-between pt-2 text-base font-semibold"><dt>Total</dt><dd>{money(order.order_total)}</dd></div>
                <div className="flex justify-between text-xs text-stone-500"><dt>Tax included</dt><dd>{money(order.tax_included)}</dd></div>
              </dl>
            </section>

            {/* ---- A10: contact the customer ---- */}
            {(canContact || contacts.length > 0) && (
              <section className={`${box} print:hidden`}>
                <h2 className="font-serif text-2xl text-stone-900">Confirmation calls <span className="text-sm text-stone-400">({contacts.length} of 3)</span></h2>
                {contacts.length > 0 && (
                  <ul className="mt-4 space-y-2">
                    {contacts.map((c) => (
                      <li key={c.id} className="flex flex-wrap gap-x-3 rounded-xl bg-stone-50 px-4 py-2.5 text-sm">
                        <span className="text-stone-500">{new Date(c.created_at).toLocaleString('en-GB')}</span>
                        <span className="font-medium capitalize">{c.method}</span>
                        <span className={c.outcome === 'confirmed' ? 'text-emerald-700' : c.outcome === 'cancelled' ? 'text-rose-700' : 'text-amber-700'}>{OUTCOME[c.outcome]}</span>
                        {c.notes && <span className="w-full text-stone-600">{c.notes}</span>}
                      </li>
                    ))}
                  </ul>
                )}
                {canContact && (
                  <div className="mt-5 grid gap-3 sm:grid-cols-2">
                    <label className="text-xs font-semibold uppercase tracking-widest text-stone-500">Method
                      <select className={`${input} mt-1.5`} value={contact.method} onChange={(e) => setContact({ ...contact, method: e.target.value })}>
                        <option value="phone">Phone</option><option value="email">Email</option><option value="sms">SMS reply</option>
                      </select>
                    </label>
                    <label className="text-xs font-semibold uppercase tracking-widest text-stone-500">Outcome
                      <select className={`${input} mt-1.5`} value={contact.outcome} onChange={(e) => setContact({ ...contact, outcome: e.target.value })}>
                        {Object.entries(OUTCOME).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                      </select>
                    </label>
                    <label className="text-xs font-semibold uppercase tracking-widest text-stone-500 sm:col-span-2">Notes
                      <textarea className={`${input} mt-1.5`} rows={2} value={contact.notes} onChange={(e) => setContact({ ...contact, notes: e.target.value })} />
                    </label>
                    {order.payment_method !== 'card' && (
                      <p className="text-xs text-amber-700 sm:col-span-2">{PAY[order.payment_method]} orders must be confirmed by phone.</p>
                    )}
                    <div className="sm:col-span-2"><button type="button" disabled={busy} onClick={saveContact} className={btnDark}>Save contact attempt</button></div>
                  </div>
                )}
              </section>
            )}

            {/* ---- A13: returns ---- */}
            {returns.length > 0 && (
              <section className={`${box} print:hidden`}>
                <h2 className="font-serif text-2xl text-stone-900">Returns</h2>
                <ul className="mt-4 space-y-4">
                  {returns.map((r) => {
                    const item = order.order_items.find((i) => i.id === r.order_item_id);
                    const v = item ? one(item.variants as { sku: string; products: unknown } | null) : null;
                    const p = v ? one(v.products as { name: string } | null) : null;
                    const choice = retChoice[r.id] ?? { condition: 'resellable', decision: item?.is_sale_item ? 'store_credit' : 'refund' };
                    return (
                      <li key={r.id} className="rounded-xl bg-stone-50 p-4 text-sm">
                        <p className="font-medium text-stone-900">{r.quantity} × {p?.name} <span className="font-mono text-xs text-stone-500">{v?.sku}</span>{item?.is_sale_item && <span className="ml-2 text-xs text-rose-700">Sale item</span>}</p>
                        <p className="text-stone-600">Reason: {r.reason}</p>
                        {r.status === 'received' ? (
                          <p className="mt-1 text-emerald-700">Received · {r.condition} · {r.decision?.replace('_', ' ')}{r.refund_amount ? ` · ${money(r.refund_amount)}` : ''}</p>
                        ) : canMove ? (
                          <div className="mt-3 flex flex-wrap gap-2">
                            <select className={`${input} w-auto`} value={choice.condition} aria-label="Condition"
                              onChange={(e) => setRetChoice({ ...retChoice, [r.id]: { ...choice, condition: e.target.value } })}>
                              <option value="resellable">Resellable (back to stock)</option><option value="damaged">Damaged</option><option value="faulty">Faulty</option>
                            </select>
                            <select className={`${input} w-auto`} value={choice.decision} aria-label="Decision"
                              onChange={(e) => setRetChoice({ ...retChoice, [r.id]: { ...choice, decision: e.target.value } })}>
                              {!item?.is_sale_item && <option value="refund">Refund to original payment</option>}
                              <option value="store_credit">Store credit</option><option value="exchange">Exchange</option><option value="rejected">Reject return</option>
                            </select>
                            <button type="button" disabled={busy} onClick={() => run('receive_return', { p_return: r.id, p_condition: choice.condition, p_decision: choice.decision })} className={btnDark}>
                              Receive return
                            </button>
                          </div>
                        ) : (
                          <p className="mt-1 text-amber-700">Waiting for the parcel to come back.</p>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}

            {/* ---- A11: next stage ---- */}
            {canMove && ['confirmed', 'picking_packing', 'dispatched', 'out_for_delivery', 'not_delivered'].includes(order.status) && (
              <section className={`${box} print:hidden`}>
                <h2 className="font-serif text-2xl text-stone-900">Next step</h2>
                <div className="mt-4 space-y-3">
                  {order.status === 'confirmed' && (
                    <button type="button" disabled={busy} onClick={() => advance('picking_packing')} className={btnDark}>Start picking &amp; packing</button>
                  )}
                  {order.status === 'picking_packing' && (
                    <>
                      {!allTicked && <p className="text-sm text-amber-700">Tick every item on the pick list first.</p>}
                      <div className="grid gap-3 sm:grid-cols-2">
                        <input className={input} placeholder="Courier (e.g. TCS, Leopards, Royal Mail)" value={courier} onChange={(e) => setCourier(e.target.value)} />
                        <input className={input} placeholder="Tracking number" value={tracking} onChange={(e) => setTracking(e.target.value)} />
                      </div>
                      <button type="button" disabled={busy || !allTicked} onClick={() => advance('dispatched', { p_courier: courier, p_tracking: tracking })} className={btnDark}>
                        Mark as dispatched
                      </button>
                    </>
                  )}
                  {order.status === 'dispatched' && (
                    <button type="button" disabled={busy} onClick={() => advance('out_for_delivery')} className={btnDark}>Out for delivery</button>
                  )}
                  {order.status === 'out_for_delivery' && (
                    <>
                      <button type="button" disabled={busy} onClick={() => advance('delivered')} className={btnDark}>
                        Delivered{order.payment_method === 'cod' && ' · cash collected'}
                      </button>
                      <div className="flex flex-wrap gap-3">
                        <input className={`${input} flex-1`} placeholder="Reason delivery failed" value={failReason} onChange={(e) => setFailReason(e.target.value)} />
                        <button type="button" disabled={busy} onClick={() => advance('not_delivered', { p_note: failReason })} className={btnLight}>Delivery failed</button>
                      </div>
                    </>
                  )}
                  {order.status === 'not_delivered' && (
                    <div className="flex flex-wrap gap-3">
                      <button type="button" disabled={busy || order.delivery_attempts >= 3} onClick={() => advance('out_for_delivery')} className={btnDark}>
                        Try again ({order.delivery_attempts} of 3 attempts used)
                      </button>
                      <button type="button" disabled={busy} onClick={() => advance('returned_to_sender')} className={btnLight}>Returned to sender</button>
                    </div>
                  )}
                </div>
              </section>
            )}
          </div>

          {/* ================= Right ================= */}
          <aside className="space-y-6">
            <section className={box}>
              <h2 className="font-serif text-xl text-stone-900">Customer</h2>
              <p className="mt-3 text-sm font-medium">{a.full_name || customer?.full_name}</p>
              <p className="text-sm text-stone-600">{a.phone || customer?.mobile}</p>
              <p className="mt-3 text-sm leading-relaxed text-stone-600">
                {[a.line1, a.line2, a.city, a.province, a.postcode, a.country === 'UK' ? 'United Kingdom' : 'Pakistan'].filter(Boolean).join(', ')}
              </p>
            </section>

            <section className={box}>
              <h2 className="font-serif text-xl text-stone-900">Payment</h2>
              <p className="mt-3 text-sm">{PAY[order.payment_method]}{order.card_last4 && ` ending ${order.card_last4}`}</p>
              <p className="text-sm capitalize text-stone-600">Status: {order.payment_status.replace('_', ' ')}</p>
              {order.payment_method === 'bank_transfer' && order.payment_status === 'pending' && (role === 'order_handler' || role === 'admin') && (
                <button type="button" disabled={busy} onClick={() => run('mark_bank_paid', { p_order: order.id })} className={`${btnLight} mt-3 print:hidden`}>
                  Bank transfer received
                </button>
              )}
              {order.courier && <p className="mt-3 text-sm">Courier: {order.courier} · <span className="font-mono">{order.tracking_number}</span></p>}
              {order.status === 'awaiting_confirmation' && (
                <p className="mt-3 text-xs text-stone-500">Auto-cancels {new Date(order.confirm_deadline).toLocaleString('en-GB')}</p>
              )}
            </section>

            <section className={`${box} print:hidden`}>
              <h2 className="font-serif text-xl text-stone-900">History</h2>
              <ol className="mt-4 space-y-4 border-l border-stone-200 pl-4">
                {history.map((h) => (
                  <li key={h.id} className="relative text-sm">
                    <span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-rose-700" />
                    <p className="font-medium text-stone-900">{STATUS[h.new_status] ?? h.new_status}</p>
                    <p className="text-xs text-stone-500">{new Date(h.created_at).toLocaleString('en-GB')} · {h.staff_id ? 'staff' : 'system'}</p>
                    {h.note && <p className="text-xs text-stone-600">{h.note}</p>}
                  </li>
                ))}
              </ol>
            </section>

            <section className={`${box} print:hidden`}>
              <h2 className="font-serif text-xl text-stone-900">Messages to customer</h2>
              {notes.length === 0 && <p className="mt-3 text-sm text-stone-500">None yet.</p>}
              <ul className="mt-3 space-y-2">
                {notes.slice(0, 8).map((n) => (
                  <li key={n.id} className="text-xs text-stone-600">
                    <span className="mr-2 rounded bg-stone-100 px-1.5 py-0.5 font-semibold uppercase text-stone-700">{n.channel}</span>{n.message}
                  </li>
                ))}
              </ul>
            </section>
          </aside>
        </div>
      </div>
    </main>
  );
}
