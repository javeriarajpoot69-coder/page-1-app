'use client';

// Admin panel (Annexe A1, A12, A14) - Administrator only.
// Tabs:
//  1. Products - add, edit, hide / show products (hidden products are kept, not deleted)
//  2. Stock    - sizes and colours, supplier deliveries, stock adjustments with a reason
//  3. Users    - give staff their role (Order Handler, Warehouse / Dispatch, Administrator)
//  4. Reports  - sales by category, top 10 products, confirmed vs cancelled, time in each stage
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/app/lib/supabase/client';
import { formatMoney } from '@/app/lib/format';

// ---------- types ----------
type Category = { id: number; name: string; slug: string; parent_id: number | null };
type StockRow = { on_hand: number; reserved: number };
type Variant = { id: number; sku: string; size: string | null; colour: string | null; material: string | null; stock: StockRow | StockRow[] | null };
type Product = {
  id: number; product_code: string; name: string; description: string | null;
  product_type: 'shoe' | 'handbag' | 'accessory'; category_id: number;
  price_pkr: number; sale_price_pkr: number | null; is_active: boolean; image_url: string | null;
  material: string | null; fit: string | null; care: string | null; created_at: string;
  variants: Variant[] | null;
};
type Movement = { id: number; change_qty: number; reserved_qty: number; reason: string; note: string | null; order_number: string | null; created_at: string; variants: { sku: string } | { sku: string }[] | null };
type UserRow = { id: string; full_name: string | null; email: string; role: string; created_at: string };
type ReportOrder = {
  id: number; status: string; currency: 'PKR' | 'GBP'; rate_pkr_per_gbp: number | null; created_at: string;
  order_items: { quantity: number; unit_price: number; line_discount: number; variants: { product_id: number } | { product_id: number }[] | null }[] | null;
  order_status_history: { old_status: string | null; new_status: string; created_at: string }[] | null;
};

type Form = {
  id: number | null; code: string; name: string; categoryId: string; price: string; sale: string;
  image: string; description: string; material: string; fit: string; care: string;
};
const EMPTY: Form = { id: null, code: '', name: '', categoryId: '', price: '', sale: '', image: '', description: '', material: '', fit: '', care: '' };

const TYPE_OF: Record<string, Product['product_type']> = { shoes: 'shoe', handbags: 'handbag', accessories: 'accessory' };
const ROLES = [
  ['customer', 'Customer'],
  ['order_handler', 'Order Handler'],
  ['warehouse', 'Warehouse / Dispatch'],
  ['admin', 'Administrator'],
] as const;
const STAGE_NAME: Record<string, string> = {
  awaiting_confirmation: 'Awaiting confirmation', confirmed: 'Confirmed', picking_packing: 'Picking & packing',
  dispatched: 'Dispatched', out_for_delivery: 'Out for delivery',
};
const REASON_NAME: Record<string, string> = {
  supplier_delivery: 'Supplier delivery', adjustment: 'Adjustment', reserve: 'Reserved (order)', release: 'Released',
  confirm: 'Order confirmed', return: 'Return', pos_sale: 'Store sale', returned_to_sender: 'Returned to sender',
};

function one<T>(x: T | T[] | null): T | null { return Array.isArray(x) ? x[0] ?? null : x; }
function stockOf(v: Variant): StockRow {
  const rows = Array.isArray(v.stock) ? v.stock : v.stock ? [v.stock] : [];
  return rows.reduce((a, r) => ({ on_hand: a.on_hand + r.on_hand, reserved: a.reserved + r.reserved }), { on_hand: 0, reserved: 0 });
}
function availableOf(p: Product): number {
  return (p.variants ?? []).reduce((sum, v) => { const s = stockOf(v); return sum + Math.max(s.on_hand - s.reserved, 0); }, 0);
}
function hours(h: number): string {
  if (h < 1) return `${Math.round(h * 60)} min`;
  if (h < 48) return `${h.toFixed(1)} hours`;
  return `${(h / 24).toFixed(1)} days`;
}

const input = 'mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm font-normal normal-case tracking-normal text-stone-900 focus:border-stone-900 focus:outline-none';
const label = 'text-xs font-semibold uppercase tracking-widest text-stone-500';
const smallBtn = 'rounded-full px-3 py-1 text-xs font-semibold text-stone-700 ring-1 ring-stone-300 hover:bg-stone-900 hover:text-white';

export default function AdminPage() {
  const supabase = useMemo(() => createClient(), []);
  const [checked, setChecked] = useState(false);
  const [role, setRole] = useState<string | null>(null);
  const [myId, setMyId] = useState('');
  const [tab, setTab] = useState<'products' | 'stock' | 'users' | 'reports'>('products');
  const [toast, setToast] = useState('');

  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [lowLevel, setLowLevel] = useState(5);

  // products tab
  const [search, setSearch] = useState('');
  const [show, setShow] = useState<'all' | 'active' | 'hidden'>('all');
  const [form, setForm] = useState<Form | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  // stock tab
  const [stockProduct, setStockProduct] = useState('');
  const [movements, setMovements] = useState<Movement[]>([]);
  const [newVar, setNewVar] = useState({ size: '', colour: '', material: '', qty: '10' });
  const [change, setChange] = useState<{ variantId: number; sku: string; reason: 'supplier_delivery' | 'adjustment'; qty: string; note: string } | null>(null);
  const [stockError, setStockError] = useState('');

  // users tab
  const [users, setUsers] = useState<UserRow[]>([]);
  const [userSearch, setUserSearch] = useState('');

  // reports tab
  const [days, setDays] = useState(30);
  const [reportOrders, setReportOrders] = useState<ReportOrder[]>([]);

  function flash(msg: string) { setToast(msg); setTimeout(() => setToast(''), 3500); }

  // who is this?
  useEffect(() => {
    (async () => {
      const { data } = await supabase.auth.getUser();
      if (data.user) {
        setMyId(data.user.id);
        const { data: p } = await supabase.from('profiles').select('role').eq('id', data.user.id).single();
        setRole(p?.role ?? null);
      }
      setChecked(true);
    })();
  }, [supabase]);

  // ---------- loading ----------
  const loadCatalogue = useCallback(async () => {
    const [c, p, s] = await Promise.all([
      supabase.from('categories').select('id, name, slug, parent_id').order('sort'),
      supabase.from('products')
        .select('id, product_code, name, description, product_type, category_id, price_pkr, sale_price_pkr, is_active, image_url, material, fit, care, created_at, variants(id, sku, size, colour, material, stock(on_hand, reserved))')
        .order('created_at', { ascending: false }),
      supabase.from('settings').select('value').eq('key', 'low_stock_threshold').maybeSingle(),
    ]);
    setCategories((c.data ?? []) as Category[]);
    setProducts((p.data ?? []) as Product[]);
    if (s.data) setLowLevel(Number(s.data.value) || 5);
  }, [supabase]);

  const loadMovements = useCallback(async () => {
    const { data } = await supabase.from('stock_movements')
      .select('id, change_qty, reserved_qty, reason, note, order_number, created_at, variants(sku)')
      .order('created_at', { ascending: false }).limit(15);
    setMovements((data ?? []) as Movement[]);
  }, [supabase]);

  const loadUsers = useCallback(async () => {
    const { data, error: e } = await supabase.rpc('admin_list_users');
    if (e) flash(e.message); else setUsers((data ?? []) as UserRow[]);
  }, [supabase]);

  const loadReports = useCallback(async () => {
    const from = new Date(Date.now() - days * 86400000).toISOString();
    const { data } = await supabase.from('orders')
      .select('id, status, currency, rate_pkr_per_gbp, created_at, order_items(quantity, unit_price, line_discount, variants(product_id)), order_status_history(old_status, new_status, created_at)')
      .gte('created_at', from);
    setReportOrders((data ?? []) as ReportOrder[]);
  }, [supabase, days]);

  useEffect(() => { if (role === 'admin') loadCatalogue(); }, [role, loadCatalogue]);
  useEffect(() => {
    if (role !== 'admin') return;
    if (tab === 'stock') loadMovements();
    if (tab === 'users') loadUsers();
    if (tab === 'reports') loadReports();
  }, [role, tab, loadMovements, loadUsers, loadReports]);

  // ---------- helpers ----------
  const mains = categories.filter((c) => c.parent_id === null);
  const subs = categories.filter((c) => c.parent_id !== null);
  const mainOf = (catId: number) => {
    const sub = categories.find((c) => c.id === catId);
    return categories.find((c) => c.id === sub?.parent_id) ?? sub;
  };
  const catName = (id: number) => {
    const sub = categories.find((c) => c.id === id);
    const main = mainOf(id);
    return sub ? (main && main.id !== sub.id ? `${main.name} › ${sub.name}` : sub.name) : '';
  };

  // ================= PRODUCTS =================
  function openEdit(p: Product) {
    setError('');
    setForm({
      id: p.id, code: p.product_code, name: p.name, categoryId: String(p.category_id),
      price: String(Number(p.price_pkr)), sale: p.sale_price_pkr === null ? '' : String(Number(p.sale_price_pkr)),
      image: p.image_url ?? '', description: p.description ?? '', material: p.material ?? '', fit: p.fit ?? '', care: p.care ?? '',
    });
  }

  async function saveProduct() {
    if (!form) return;
    setError('');
    const price = Number(form.price);
    const sale = form.sale.trim() === '' ? null : Number(form.sale);
    const code = form.code.trim().toUpperCase();
    const sub = subs.find((c) => String(c.id) === form.categoryId);
    const main = categories.find((c) => c.id === sub?.parent_id);
    const image = form.image.trim();

    if (!/^MS-[A-Z]{2}-\d{3}$/.test(code)) return setError('Product code must look like MS-HL-001.');
    if (form.name.trim().length < 3) return setError('Please enter a product name (at least 3 letters).');
    if (!sub || !main) return setError('Please choose a category.');
    if (!Number.isFinite(price) || price <= 0) return setError('Price must be more than 0.');
    if (sale !== null && (!Number.isFinite(sale) || sale <= 0 || sale >= price)) {
      return setError('Sale price must be more than 0 and less than the normal price.');
    }
    if (image && !image.startsWith('/') && !image.startsWith('https://')) {
      return setError('Photo must start with / (for example /products/MS-HL-002.jpg) or https://');
    }

    const row = {
      product_code: code, name: form.name.trim(), category_id: sub.id,
      product_type: TYPE_OF[main.slug] ?? 'accessory', price_pkr: price, sale_price_pkr: sale,
      image_url: image || null, description: form.description.trim() || null,
      material: form.material.trim() || null, fit: form.fit.trim() || null, care: form.care.trim() || null,
    };

    setSaving(true);
    const res = form.id === null
      ? await supabase.from('products').insert(row).select('id').single()
      : await supabase.from('products').update(row).eq('id', form.id);
    setSaving(false);
    if (res.error) {
      setError(res.error.message.includes('duplicate') ? 'This product code is already used.' : res.error.message);
      return;
    }
    if (form.id === null) {
      const newId = (res.data as { id: number } | null)?.id;
      flash(`${code} added. Now add its sizes, colours and stock.`);
      if (newId) { setStockProduct(String(newId)); setTab('stock'); }
    } else {
      flash(`${code} saved.`);
    }
    setForm(null);
    loadCatalogue();
  }

  async function toggleActive(p: Product) {
    const { error: e } = await supabase.from('products').update({ is_active: !p.is_active }).eq('id', p.id);
    if (e) return flash(e.message);
    flash(p.is_active ? `${p.product_code} is now hidden from the website.` : `${p.product_code} is now shown on the website.`);
    loadCatalogue();
  }

  // ================= STOCK =================
  const sp = products.find((p) => String(p.id) === stockProduct) ?? null;

  async function addVariant() {
    if (!sp) return;
    setStockError('');
    const qty = Number(newVar.qty);
    if (sp.product_type === 'shoe' && !newVar.size.trim()) return setStockError('Shoes need a size (for example 38).');
    if (!newVar.colour.trim()) return setStockError('Please enter a colour.');
    if (!Number.isInteger(qty) || qty < 0) return setStockError('Opening stock must be 0 or more.');
    const { error: e } = await supabase.rpc('admin_add_variant', {
      p_product: sp.id, p_size: newVar.size, p_colour: newVar.colour, p_material: newVar.material, p_qty: qty,
    });
    if (e) return setStockError(e.message);
    flash('New size / colour added.');
    setNewVar({ size: '', colour: newVar.colour, material: newVar.material, qty: newVar.qty });
    loadCatalogue(); loadMovements();
  }

  async function saveChange() {
    if (!change) return;
    setStockError('');
    const qty = Number(change.qty);
    if (!Number.isInteger(qty) || qty === 0) return setStockError('Enter a whole number that is not 0.');
    if (change.reason === 'supplier_delivery' && qty < 0) return setStockError('A supplier delivery must add stock.');
    if (change.reason === 'adjustment' && !change.note.trim()) return setStockError('Please write the reason (for example: damaged, miscount).');
    const { error: e } = await supabase.rpc('staff_stock_change', {
      p_variant: change.variantId, p_qty: qty, p_reason: change.reason, p_note: change.note,
    });
    if (e) return setStockError(e.message);
    flash(`Stock updated for ${change.sku}.`);
    setChange(null);
    loadCatalogue(); loadMovements();
  }

  // ================= USERS =================
  async function changeRole(u: UserRow, newRole: string) {
    if (newRole === u.role) return;
    const { error: e } = await supabase.rpc('admin_set_role', { p_user: u.id, p_role: newRole });
    if (e) return flash(e.message);
    flash(`${u.email} is now ${ROLES.find((r) => r[0] === newRole)?.[1]}.`);
    loadUsers();
  }

  // ================= REPORTS =================
  const report = useMemo(() => {
    const toPkr = (o: ReportOrder, amount: number) => amount * (o.currency === 'GBP' ? Number(o.rate_pkr_per_gbp ?? 0) : 1);
    const productById = new Map(products.map((p) => [p.id, p]));
    const byCategory = new Map<string, number>();
    const byProduct = new Map<number, { units: number; sales: number }>();
    let confirmed = 0, cancelledBefore = 0, waiting = 0;
    const stageTotals = new Map<string, { total: number; count: number }>();

    for (const o of reportOrders) {
      const hist = [...(o.order_status_history ?? [])].sort((a, b) => a.created_at.localeCompare(b.created_at));
      const wasConfirmed = hist.some((h) => h.new_status === 'confirmed');

      if (o.status === 'awaiting_confirmation') waiting++;
      else if (wasConfirmed || o.status !== 'cancelled') confirmed++;
      else cancelledBefore++;

      // time spent in each stage
      let start = o.created_at;
      for (const h of hist) {
        // the first history row only records that the order was placed: it ends no stage
        if (h.old_status === null && h.new_status === 'awaiting_confirmation') { start = h.created_at; continue; }
        const stage = h.old_status ?? 'awaiting_confirmation';
        if (STAGE_NAME[stage]) {
          const t = stageTotals.get(stage) ?? { total: 0, count: 0 };
          t.total += (new Date(h.created_at).getTime() - new Date(start).getTime()) / 3600000;
          t.count++;
          stageTotals.set(stage, t);
        }
        start = h.created_at;
      }

      if (o.status === 'cancelled' || o.status === 'refunded') continue; // cancelled and refunded orders are not sales
      for (const it of o.order_items ?? []) {
        const pid = one(it.variants)?.product_id;
        const p = pid ? productById.get(pid) : undefined;
        if (!p) continue;
        const sales = toPkr(o, Number(it.unit_price) * it.quantity - Number(it.line_discount));
        const main = mainOf(p.category_id)?.name ?? 'Other';
        byCategory.set(main, (byCategory.get(main) ?? 0) + sales);
        const row = byProduct.get(p.id) ?? { units: 0, sales: 0 };
        row.units += it.quantity; row.sales += sales;
        byProduct.set(p.id, row);
      }
    }

    const categoriesSorted = [...byCategory.entries()].sort((a, b) => b[1] - a[1]);
    const top10 = [...byProduct.entries()]
      .map(([id, r]) => ({ product: productById.get(id)!, ...r }))
      .sort((a, b) => b.units - a.units || b.sales - a.sales).slice(0, 10);
    const decided = confirmed + cancelledBefore;
    const stages = Object.keys(STAGE_NAME)
      .map((s) => ({ stage: s, ...(stageTotals.get(s) ?? { total: 0, count: 0 }) }))
      .filter((s) => s.count > 0);
    return { categoriesSorted, top10, confirmed, cancelledBefore, waiting, decided, stages };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reportOrders, products, categories]);

  // ---------- screens ----------
  if (!checked) {
    return <main className="mx-auto max-w-6xl px-6 py-16"><div className="h-8 w-64 animate-pulse rounded bg-stone-200" /></main>;
  }
  if (role !== 'admin') {
    return (
      <main className="mx-auto max-w-lg px-6 py-20 text-center">
        <h1 className="font-serif text-3xl text-stone-900">Administrators only</h1>
        <p className="mt-2 text-sm text-stone-500">Please log in with a Metro Shoes administrator account to open the admin panel.</p>
        <Link href="/login?next=/admin" className="mt-6 inline-block rounded-full bg-stone-900 px-6 py-2.5 text-sm font-semibold text-white hover:bg-rose-700">Admin log in</Link>
      </main>
    );
  }

  const shownProducts = products.filter((p) => {
    if (show === 'active' && !p.is_active) return false;
    if (show === 'hidden' && p.is_active) return false;
    const q = search.trim().toLowerCase();
    return !q || p.name.toLowerCase().includes(q) || p.product_code.toLowerCase().includes(q);
  });
  const lowCount = products.reduce((n, p) => n + (p.variants ?? []).filter((v) => { const s = stockOf(v); return s.on_hand - s.reserved <= lowLevel; }).length, 0);
  const shownUsers = users.filter((u) => {
    const q = userSearch.trim().toLowerCase();
    return !q || u.email.toLowerCase().includes(q) || (u.full_name ?? '').toLowerCase().includes(q);
  });
  const maxCat = Math.max(1, ...report.categoriesSorted.map((c) => c[1]));

  const TABS = [
    ['products', 'Products'], ['stock', 'Stock'], ['users', 'Users & roles'], ['reports', 'Reports'],
  ] as const;

  return (
    <main className="min-h-screen bg-stone-50 pb-20">
      {toast && <div className="fixed right-6 top-28 z-50 max-w-sm rounded-2xl bg-stone-900 px-5 py-4 text-sm text-white shadow-2xl">{toast}</div>}

      {/* ---------- Top banner ---------- */}
      <section className="bg-stone-900 text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-end justify-between gap-4 px-6 pt-10">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.3em] text-rose-300">Administrator</p>
            <h1 className="mt-2 font-serif text-3xl md:text-4xl">Admin panel</h1>
            <p className="mt-1 text-sm text-stone-400">Products, stock, staff roles and reports for the Metro Shoes website</p>
          </div>
          <Link href="/staff" className="rounded-full border border-white/30 px-5 py-2 text-sm hover:bg-white hover:text-stone-900">Orders dashboard &rarr;</Link>
        </div>
        <nav className="mx-auto mt-8 flex max-w-6xl gap-1 overflow-x-auto px-6">
          {TABS.map(([k, name]) => (
            <button key={k} onClick={() => setTab(k)}
              className={`whitespace-nowrap rounded-t-xl px-5 py-3 text-sm font-semibold transition ${tab === k ? 'bg-stone-50 text-stone-900' : 'text-stone-300 hover:text-white'}`}>
              {name}
            </button>
          ))}
        </nav>
      </section>

      <div className="mx-auto max-w-6xl px-6 pt-8">
        {/* ======================= PRODUCTS ======================= */}
        {tab === 'products' && (
          <>
            <div className="grid gap-4 sm:grid-cols-4">
              {[
                { label: 'Products', value: products.length },
                { label: 'Shown on website', value: products.filter((p) => p.is_active).length },
                { label: 'Hidden', value: products.filter((p) => !p.is_active).length },
                { label: `Low stock (${lowLevel} or less)`, value: lowCount },
              ].map((c) => (
                <div key={c.label} className="rounded-2xl bg-white p-5 ring-1 ring-stone-200">
                  <p className="text-xs uppercase tracking-widest text-stone-500">{c.label}</p>
                  <p className="mt-2 font-serif text-3xl text-stone-900">{c.value}</p>
                </div>
              ))}
            </div>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <h2 className="mr-auto font-serif text-2xl text-stone-900">Products</h2>
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name or code"
                className="w-56 rounded-full border border-stone-300 bg-white px-4 py-2 text-sm focus:border-stone-900 focus:outline-none" />
              <select value={show} onChange={(e) => setShow(e.target.value as typeof show)} className="rounded-full border border-stone-300 bg-white px-4 py-2 text-sm">
                <option value="all">All products</option>
                <option value="active">Shown only</option>
                <option value="hidden">Hidden only</option>
              </select>
              <button onClick={() => { setError(''); setForm({ ...EMPTY }); }}
                className="rounded-full bg-stone-900 px-5 py-2 text-sm font-semibold text-white hover:bg-rose-700">+ Add product</button>
            </div>

            <div className="mt-4 overflow-x-auto rounded-2xl bg-white ring-1 ring-stone-200">
              <table className="w-full min-w-[1000px] text-sm">
                <thead className="bg-stone-50 text-left text-[11px] uppercase tracking-widest text-stone-500">
                  <tr>
                    <th className="px-4 py-3">Photo</th><th className="px-4 py-3">Code</th><th className="px-4 py-3">Name</th>
                    <th className="px-4 py-3">Category</th><th className="px-4 py-3 text-right">Price</th>
                    <th className="px-4 py-3 text-right">Sale price</th><th className="px-4 py-3 text-right">In stock</th>
                    <th className="px-4 py-3 text-center">Status</th><th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {shownProducts.map((p) => {
                    const stock = availableOf(p);
                    return (
                      <tr key={p.id} className={p.is_active ? '' : 'bg-stone-50 text-stone-500'}>
                        <td className="px-4 py-2">
                          <div className="h-12 w-12 overflow-hidden rounded-lg bg-stone-100">
                            {p.image_url && (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={p.image_url} alt="" className="h-full w-full object-contain p-0.5" />
                            )}
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 font-mono text-xs">{p.product_code}</td>
                        <td className="px-4 py-3 font-medium">{p.name}</td>
                        <td className="whitespace-nowrap px-4 py-3 text-stone-600">{catName(p.category_id)}</td>
                        <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">{formatMoney(Number(p.price_pkr), 'PKR')}</td>
                        <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">{p.sale_price_pkr === null ? '—' : formatMoney(Number(p.sale_price_pkr), 'PKR')}</td>
                        <td className={`px-4 py-3 text-right tabular-nums ${stock === 0 ? 'font-semibold text-amber-700' : ''}`}>
                          {(p.variants ?? []).length === 0 ? 'No sizes yet' : stock}
                        </td>
                        <td className="px-4 py-3 text-center">
                          <span className={`inline-block w-20 rounded-full px-2 py-1 text-xs font-medium ${p.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-stone-200 text-stone-600'}`}>
                            {p.is_active ? 'Shown' : 'Hidden'}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right">
                          <button onClick={() => openEdit(p)} className={smallBtn}>Edit</button>
                          <button onClick={() => { setStockProduct(String(p.id)); setTab('stock'); }} className={`${smallBtn} ml-2`}>Stock</button>
                          <button onClick={() => toggleActive(p)} className={`${smallBtn} ml-2`}>{p.is_active ? 'Hide' : 'Show'}</button>
                        </td>
                      </tr>
                    );
                  })}
                  {shownProducts.length === 0 && <tr><td colSpan={9} className="px-4 py-10 text-center text-stone-500">No products match.</td></tr>}
                </tbody>
              </table>
            </div>
          </>
        )}

        {/* ======================= STOCK ======================= */}
        {tab === 'stock' && (
          <>
            <div className="flex flex-wrap items-end gap-3">
              <h2 className="mr-auto font-serif text-2xl text-stone-900">Stock, sizes and colours</h2>
              <label className={label}>Product
                <select value={stockProduct} onChange={(e) => { setStockProduct(e.target.value); setChange(null); setStockError(''); }}
                  className={`${input} min-w-72 bg-white`}>
                  <option value="">Choose a product</option>
                  {products.map((p) => <option key={p.id} value={p.id}>{p.product_code} · {p.name}</option>)}
                </select>
              </label>
            </div>

            {stockError && <p className="mt-4 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800">{stockError}</p>}

            {sp ? (
              <>
                <div className="mt-6 overflow-x-auto rounded-2xl bg-white ring-1 ring-stone-200">
                  <table className="w-full min-w-[760px] text-sm">
                    <thead className="bg-stone-50 text-left text-[11px] uppercase tracking-widest text-stone-500">
                      <tr>
                        <th className="px-4 py-3">SKU</th><th className="px-4 py-3">Size</th><th className="px-4 py-3">Colour</th>
                        <th className="px-4 py-3 text-right">On hand</th><th className="px-4 py-3 text-right">Reserved</th>
                        <th className="px-4 py-3 text-right">Available</th><th className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100">
                      {(sp.variants ?? []).slice().sort((a, b) => a.sku.localeCompare(b.sku, undefined, { numeric: true })).map((v) => {
                        const s = stockOf(v);
                        const avail = s.on_hand - s.reserved;
                        return (
                          <tr key={v.id}>
                            <td className="px-4 py-3 font-mono text-xs">{v.sku}</td>
                            <td className="px-4 py-3">{v.size ?? 'One size'}</td>
                            <td className="px-4 py-3">{v.colour ?? '—'}</td>
                            <td className="px-4 py-3 text-right tabular-nums">{s.on_hand}</td>
                            <td className="px-4 py-3 text-right tabular-nums">{s.reserved}</td>
                            <td className="px-4 py-3 text-right tabular-nums">
                              <span className={avail <= lowLevel ? 'rounded-full bg-amber-50 px-2 py-0.5 font-semibold text-amber-700' : ''}>{avail}</span>
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 text-right">
                              <button onClick={() => { setStockError(''); setChange({ variantId: v.id, sku: v.sku, reason: 'supplier_delivery', qty: '10', note: '' }); }} className={smallBtn}>+ Delivery</button>
                              <button onClick={() => { setStockError(''); setChange({ variantId: v.id, sku: v.sku, reason: 'adjustment', qty: '-1', note: '' }); }} className={`${smallBtn} ml-2`}>Adjust</button>
                            </td>
                          </tr>
                        );
                      })}
                      {(sp.variants ?? []).length === 0 && (
                        <tr><td colSpan={7} className="px-4 py-8 text-center text-stone-500">No sizes or colours yet. Add the first one below.</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>

                {/* supplier delivery / adjustment form */}
                {change && (
                  <div className="mt-4 rounded-2xl bg-white p-5 ring-2 ring-stone-900">
                    <p className="font-semibold text-stone-900">
                      {change.reason === 'supplier_delivery' ? 'Supplier delivery' : 'Stock adjustment'} · <span className="font-mono text-sm">{change.sku}</span>
                    </p>
                    <p className="mt-1 text-xs text-stone-500">
                      {change.reason === 'supplier_delivery'
                        ? 'Enter how many pairs / pieces arrived from the supplier.'
                        : 'Use a minus number to remove stock (for example -2 for damaged items) or a plus number to add. A reason is required.'}
                    </p>
                    <div className="mt-4 grid gap-4 sm:grid-cols-[10rem_1fr_auto]">
                      <label className={label}>Quantity
                        <input type="number" value={change.qty} onChange={(e) => setChange({ ...change, qty: e.target.value })} className={input} />
                      </label>
                      <label className={label}>{change.reason === 'adjustment' ? 'Reason' : 'Note (optional)'}
                        <input value={change.note} onChange={(e) => setChange({ ...change, note: e.target.value })}
                          placeholder={change.reason === 'adjustment' ? 'Damaged, miscount, lost…' : 'Supplier name or delivery note number'} className={input} />
                      </label>
                      <div className="flex items-end gap-2">
                        <button onClick={() => setChange(null)} className="rounded-full px-4 py-2 text-sm font-semibold text-stone-700 ring-1 ring-stone-300 hover:bg-stone-100">Cancel</button>
                        <button onClick={saveChange} className="rounded-full bg-stone-900 px-5 py-2 text-sm font-semibold text-white hover:bg-rose-700">Save</button>
                      </div>
                    </div>
                  </div>
                )}

                {/* add size / colour */}
                <div className="mt-6 rounded-2xl bg-white p-5 ring-1 ring-stone-200">
                  <p className="font-serif text-xl text-stone-900">Add a size / colour</p>
                  <p className="mt-1 text-xs text-stone-500">
                    {sp.product_type === 'shoe' ? 'Shoes are sold in sizes 36 to 41.' : 'Leave size empty for one-size items, or use S / M / L for belts.'}
                  </p>
                  <div className="mt-4 grid gap-4 sm:grid-cols-5">
                    <label className={label}>Size
                      {sp.product_type === 'shoe' ? (
                        <select value={newVar.size} onChange={(e) => setNewVar({ ...newVar, size: e.target.value })} className={`${input} bg-white`}>
                          <option value="">Choose</option>
                          {['36', '37', '38', '39', '40', '41'].map((s) => <option key={s}>{s}</option>)}
                        </select>
                      ) : (
                        <input value={newVar.size} onChange={(e) => setNewVar({ ...newVar, size: e.target.value })} placeholder="optional" className={input} />
                      )}
                    </label>
                    <label className={label}>Colour
                      <input value={newVar.colour} onChange={(e) => setNewVar({ ...newVar, colour: e.target.value })} placeholder="Black" className={input} />
                    </label>
                    <label className={label}>Material
                      <input value={newVar.material} onChange={(e) => setNewVar({ ...newVar, material: e.target.value })} placeholder="optional" className={input} />
                    </label>
                    <label className={label}>Opening stock
                      <input type="number" min="0" value={newVar.qty} onChange={(e) => setNewVar({ ...newVar, qty: e.target.value })} className={input} />
                    </label>
                    <div className="flex items-end">
                      <button onClick={addVariant} className="w-full rounded-full bg-stone-900 px-5 py-2 text-sm font-semibold text-white hover:bg-rose-700">Add</button>
                    </div>
                  </div>
                </div>
              </>
            ) : (
              <p className="mt-6 rounded-2xl bg-white px-6 py-10 text-center text-sm text-stone-500 ring-1 ring-stone-200">Choose a product to see its sizes, colours and stock.</p>
            )}

            {/* recent movements (audit trail) */}
            <h3 className="mt-10 font-serif text-xl text-stone-900">Recent stock changes</h3>
            <p className="mb-3 mt-1 text-xs text-stone-500">
              On hand = pairs or pieces in the shop. Reserved = held for an order that is not confirmed yet (released if it is cancelled, taken from on hand when it is confirmed).
            </p>
            <div className="overflow-x-auto rounded-2xl bg-white ring-1 ring-stone-200">
              <table className="w-full min-w-[760px] text-sm">
                <thead className="bg-stone-50 text-left text-[11px] uppercase tracking-widest text-stone-500">
                  <tr><th className="px-4 py-3">When</th><th className="px-4 py-3">SKU</th><th className="px-4 py-3">Reason</th><th className="px-4 py-3 text-right">On hand</th><th className="px-4 py-3 text-right">Reserved</th><th className="px-4 py-3">Order / note</th></tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {movements.map((m) => (
                    <tr key={m.id}>
                      <td className="px-4 py-2.5 text-stone-600">{new Date(m.created_at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</td>
                      <td className="px-4 py-2.5 font-mono text-xs">{one(m.variants)?.sku ?? ''}</td>
                      <td className="px-4 py-2.5">{REASON_NAME[m.reason] ?? m.reason}</td>
                      {/* on hand = pairs in the shop; reserved = held for an order that is not confirmed yet */}
                      {[m.change_qty, m.reserved_qty].map((q, i) => (
                        <td key={i} className={`px-4 py-2.5 text-right tabular-nums ${q < 0 ? 'text-amber-700' : q > 0 ? 'text-emerald-700' : 'text-stone-400'}`}>
                          {q === 0 ? '—' : q > 0 ? `+${q}` : q}
                        </td>
                      ))}
                      <td className="px-4 py-2.5 text-stone-600">{[m.order_number, m.note].filter(Boolean).join(' · ')}</td>
                    </tr>
                  ))}
                  {movements.length === 0 && <tr><td colSpan={6} className="px-4 py-8 text-center text-stone-500">No stock changes yet.</td></tr>}
                </tbody>
              </table>
            </div>
          </>
        )}

        {/* ======================= USERS ======================= */}
        {tab === 'users' && (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="mr-auto font-serif text-2xl text-stone-900">Users & roles</h2>
              <input value={userSearch} onChange={(e) => setUserSearch(e.target.value)} placeholder="Search name or email"
                className="w-64 rounded-full border border-stone-300 bg-white px-4 py-2 text-sm focus:border-stone-900 focus:outline-none" />
            </div>
            <p className="mt-2 text-sm text-stone-500">Staff accounts are listed first. Changing the role takes effect the next time the person opens a page.</p>
            <div className="mt-4 overflow-x-auto rounded-2xl bg-white ring-1 ring-stone-200">
              <table className="w-full min-w-[640px] text-sm">
                <thead className="bg-stone-50 text-left text-[11px] uppercase tracking-widest text-stone-500">
                  <tr><th className="px-4 py-3">Name</th><th className="px-4 py-3">Email</th><th className="px-4 py-3">Joined</th><th className="px-4 py-3">Role</th></tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {shownUsers.map((u) => (
                    <tr key={u.id}>
                      <td className="px-4 py-3 font-medium">{u.full_name || '—'}{u.id === myId && <span className="ml-2 text-xs text-stone-500">(you)</span>}</td>
                      <td className="px-4 py-3 text-stone-600">{u.email}</td>
                      <td className="px-4 py-3 text-stone-600">{new Date(u.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</td>
                      <td className="px-4 py-3">
                        <select value={u.role} disabled={u.id === myId} onChange={(e) => changeRole(u, e.target.value)}
                          className="rounded-full border border-stone-300 bg-white px-3 py-1.5 text-sm disabled:bg-stone-100">
                          {ROLES.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
                        </select>
                      </td>
                    </tr>
                  ))}
                  {shownUsers.length === 0 && <tr><td colSpan={4} className="px-4 py-8 text-center text-stone-500">No users found.</td></tr>}
                </tbody>
              </table>
            </div>
          </>
        )}

        {/* ======================= REPORTS ======================= */}
        {tab === 'reports' && (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="mr-auto font-serif text-2xl text-stone-900">Reports</h2>
              <select value={days} onChange={(e) => setDays(Number(e.target.value))} className="rounded-full border border-stone-300 bg-white px-4 py-2 text-sm">
                <option value={7}>Last 7 days</option>
                <option value={30}>Last 30 days</option>
                <option value={90}>Last 90 days</option>
                <option value={3650}>All time</option>
              </select>
            </div>
            <p className="mt-2 text-sm text-stone-500">All money is shown in PKR (UK orders use the rate locked at checkout). Cancelled and refunded orders are not counted as sales.</p>

            {/* confirmed vs cancelled */}
            <div className="mt-6 grid gap-4 sm:grid-cols-4">
              {[
                { label: 'Orders', value: String(reportOrders.length) },
                { label: 'Confirmed', value: report.decided ? `${Math.round((report.confirmed / report.decided) * 100)}%` : '—', sub: `${report.confirmed} orders` },
                { label: 'Cancelled before confirming', value: report.decided ? `${Math.round((report.cancelledBefore / report.decided) * 100)}%` : '—', sub: `${report.cancelledBefore} orders` },
                { label: 'Still awaiting', value: String(report.waiting) },
              ].map((c) => (
                <div key={c.label} className="rounded-2xl bg-white p-5 ring-1 ring-stone-200">
                  <p className="text-xs uppercase tracking-widest text-stone-500">{c.label}</p>
                  <p className="mt-2 font-serif text-3xl text-stone-900">{c.value}</p>
                  {c.sub && <p className="mt-1 text-xs text-stone-500">{c.sub}</p>}
                </div>
              ))}
            </div>

            <div className="mt-6 grid gap-6 lg:grid-cols-2">
              {/* sales by category (bar chart) */}
              <div className="rounded-2xl bg-white p-6 ring-1 ring-stone-200">
                <h3 className="font-serif text-xl text-stone-900">Sales by category</h3>
                <div className="mt-5 space-y-4">
                  {report.categoriesSorted.map(([name, value]) => (
                    <div key={name}>
                      <div className="flex justify-between text-sm"><span>{name}</span><span className="tabular-nums">{formatMoney(value, 'PKR')}</span></div>
                      <div className="mt-1.5 h-3 rounded-full bg-stone-100">
                        <div className="h-3 rounded-full bg-stone-800" style={{ width: `${(value / maxCat) * 100}%` }} />
                      </div>
                    </div>
                  ))}
                  {report.categoriesSorted.length === 0 && <p className="text-sm text-stone-500">No sales in this period.</p>}
                </div>
              </div>

              {/* average time in each stage */}
              <div className="rounded-2xl bg-white p-6 ring-1 ring-stone-200">
                <h3 className="font-serif text-xl text-stone-900">Average time in each stage</h3>
                <table className="mt-4 w-full text-sm">
                  <tbody className="divide-y divide-stone-100">
                    {report.stages.map((s) => (
                      <tr key={s.stage}>
                        <td className="py-2.5">{STAGE_NAME[s.stage]}</td>
                        <td className="py-2.5 text-right tabular-nums">{hours(s.total / s.count)}</td>
                        <td className="py-2.5 text-right text-xs text-stone-500">{s.count} orders</td>
                      </tr>
                    ))}
                    {report.stages.length === 0 && <tr><td className="py-2.5 text-stone-500">No status changes in this period.</td></tr>}
                  </tbody>
                </table>
              </div>
            </div>

            {/* top 10 */}
            <div className="mt-6 overflow-x-auto rounded-2xl bg-white ring-1 ring-stone-200">
              <h3 className="px-6 pt-6 font-serif text-xl text-stone-900">Top 10 best-selling products</h3>
              <table className="mt-3 w-full min-w-[560px] text-sm">
                <thead className="bg-stone-50 text-left text-[11px] uppercase tracking-widest text-stone-500">
                  <tr><th className="px-6 py-3">#</th><th className="px-4 py-3">Product</th><th className="px-4 py-3 text-right">Units sold</th><th className="px-6 py-3 text-right">Sales</th></tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {report.top10.map((r, i) => (
                    <tr key={r.product.id}>
                      <td className="px-6 py-2.5 text-stone-500">{i + 1}</td>
                      <td className="px-4 py-2.5"><span className="font-mono text-xs text-stone-500">{r.product.product_code}</span> · {r.product.name}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{r.units}</td>
                      <td className="px-6 py-2.5 text-right tabular-nums">{formatMoney(r.sales, 'PKR')}</td>
                    </tr>
                  ))}
                  {report.top10.length === 0 && <tr><td colSpan={4} className="px-6 py-8 text-center text-stone-500">No sales in this period.</td></tr>}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* ---------- Add / edit product (pop-up) ---------- */}
      {form && (
        <div className="fixed inset-0 z-40 flex items-start justify-center overflow-y-auto bg-black/40 px-4 py-10">
          <div className="w-full max-w-2xl rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="font-serif text-2xl text-stone-900">{form.id === null ? 'Add product' : `Edit ${form.code}`}</h3>
              <button onClick={() => setForm(null)} className="text-2xl leading-none text-stone-400 hover:text-stone-900" aria-label="Close">&times;</button>
            </div>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <label className={label}>Product code
                <input value={form.code} disabled={form.id !== null} placeholder="MS-HL-002"
                  onChange={(e) => setForm({ ...form, code: e.target.value })} className={`${input} disabled:bg-stone-100`} />
              </label>
              <label className={label}>Name
                <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={input} />
              </label>
              <label className={`${label} sm:col-span-2`}>Category
                <select value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })} className={`${input} bg-white`}>
                  <option value="">Choose a category</option>
                  {mains.map((m) => (
                    <optgroup key={m.id} label={m.name}>
                      {subs.filter((s) => s.parent_id === m.id).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </optgroup>
                  ))}
                </select>
              </label>
              <label className={label}>Price (Rs)
                <input type="number" min="1" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} className={input} />
              </label>
              <label className={label}>Sale price (Rs, optional)
                <input type="number" min="1" value={form.sale} onChange={(e) => setForm({ ...form, sale: e.target.value })} className={input} />
              </label>
              <label className={`${label} sm:col-span-2`}>Photo
                <input value={form.image} onChange={(e) => setForm({ ...form, image: e.target.value })}
                  placeholder={`/products/${form.code.trim().toUpperCase() || 'MS-HL-002'}.jpg`} className={input} />
                <span className="mt-1 block text-[11px] font-normal normal-case tracking-normal text-stone-400">
                  Put the photo in the project&apos;s public/products folder, then write its path here.
                </span>
              </label>
              <label className={`${label} sm:col-span-2`}>Description
                <textarea rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className={input} />
              </label>
              <label className={`${label} sm:col-span-2`}>Material
                <input value={form.material} onChange={(e) => setForm({ ...form, material: e.target.value })} className={input} />
              </label>
              <label className={label}>Fit
                <input value={form.fit} onChange={(e) => setForm({ ...form, fit: e.target.value })} className={input} />
              </label>
              <label className={label}>Care
                <input value={form.care} onChange={(e) => setForm({ ...form, care: e.target.value })} className={input} />
              </label>
            </div>
            {error && <p className="mt-4 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800">{error}</p>}
            <div className="mt-6 flex justify-end gap-3">
              <button onClick={() => setForm(null)} className="rounded-full px-5 py-2 text-sm font-semibold text-stone-700 ring-1 ring-stone-300 hover:bg-stone-100">Cancel</button>
              <button onClick={saveProduct} disabled={saving} className="rounded-full bg-stone-900 px-6 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50">
                {saving ? 'Saving…' : form.id === null ? 'Add product' : 'Save changes'}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
