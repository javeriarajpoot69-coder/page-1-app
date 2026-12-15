'use client';

// Edit my details (Annexe A2): the customer can change their name, mobile and region,
// and keep up to 5 saved delivery addresses (add, edit, delete).
// Email and role cannot be changed here.
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/app/lib/supabase/client';

type Address = {
  id: number; label: string | null; line1: string; line2: string | null; city: string;
  province: string | null; postcode: string | null; country: 'PK' | 'UK';
};
type AddrForm = { id: number | null; label: string; line1: string; line2: string; city: string; province: string; postcode: string; country: 'PK' | 'UK' };

const PROVINCES = ['Punjab', 'Sindh', 'Khyber Pakhtunkhwa', 'Balochistan', 'Islamabad Capital Territory', 'Gilgit-Baltistan', 'Azad Jammu and Kashmir'];
const MAX_ADDRESSES = 5;

const input = 'mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm text-stone-900 focus:border-stone-900 focus:outline-none';
const label = 'block text-xs font-semibold uppercase tracking-widest text-stone-500';

export default function DetailsPage() {
  const supabase = useMemo(() => createClient(), []);
  const [checked, setChecked] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [email, setEmail] = useState('');

  const [profile, setProfile] = useState({ full_name: '', mobile: '', region: 'PK' as 'PK' | 'UK' });
  const [profileMsg, setProfileMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);

  const [addresses, setAddresses] = useState<Address[]>([]);
  const [form, setForm] = useState<AddrForm | null>(null);
  const [addrError, setAddrError] = useState('');

  const loadAddresses = useCallback(async (uid: string) => {
    const { data } = await supabase.from('addresses')
      .select('id, label, line1, line2, city, province, postcode, country')
      .eq('customer_id', uid).order('created_at');
    setAddresses((data ?? []) as Address[]);
  }, [supabase]);

  useEffect(() => {
    (async () => {
      const { data } = await supabase.auth.getUser();
      if (data.user) {
        setUserId(data.user.id);
        setEmail(data.user.email ?? '');
        const { data: p } = await supabase.from('profiles').select('full_name, mobile, region').eq('id', data.user.id).single();
        if (p) setProfile({ full_name: p.full_name ?? '', mobile: p.mobile ?? '', region: p.region === 'UK' ? 'UK' : 'PK' });
        await loadAddresses(data.user.id);
      }
      setChecked(true);
    })();
  }, [supabase, loadAddresses]);

  // ---------- profile ----------
  async function saveProfile() {
    if (!userId) return;
    setProfileMsg(null);
    const name = profile.full_name.trim();
    const mobile = profile.mobile.replace(/\s/g, '');
    if (name.length < 2) return setProfileMsg({ ok: false, text: 'Please enter your full name.' });
    if (mobile && profile.region === 'PK' && !/^\+923\d{9}$/.test(mobile)) {
      return setProfileMsg({ ok: false, text: 'Please enter a Pakistan mobile number like +923001234567.' });
    }
    if (mobile && profile.region === 'UK' && !/^\+447\d{9}$/.test(mobile)) {
      return setProfileMsg({ ok: false, text: 'Please enter a UK mobile number like +447123456789.' });
    }
    setSavingProfile(true);
    const { error } = await supabase.from('profiles')
      .update({ full_name: name, mobile: mobile || null, region: profile.region }).eq('id', userId);
    setSavingProfile(false);
    if (error) return setProfileMsg({ ok: false, text: error.message });
    // keep the price display region in the header the same as the profile
    try { localStorage.setItem('metro_region', profile.region); window.dispatchEvent(new Event('metro-region-change')); } catch {}
    setProfileMsg({ ok: true, text: 'Your details have been saved.' });
  }

  // ---------- addresses ----------
  function newAddress() {
    setAddrError('');
    setForm({ id: null, label: 'Home', line1: '', line2: '', city: '', province: '', postcode: '', country: profile.region });
  }
  function editAddress(a: Address) {
    setAddrError('');
    setForm({ id: a.id, label: a.label ?? '', line1: a.line1, line2: a.line2 ?? '', city: a.city, province: a.province ?? '', postcode: a.postcode ?? '', country: a.country });
  }

  async function saveAddress() {
    if (!form || !userId) return;
    setAddrError('');
    const postcode = form.postcode.trim().toUpperCase();
    if (!form.line1.trim() || !form.city.trim()) return setAddrError('Please enter the address line and city.');
    if (form.country === 'PK' && !form.province) return setAddrError('Please choose a province.');
    if (form.country === 'UK' && !/^[A-Z]{1,2}\d[A-Z\d]? ?\d[A-Z]{2}$/.test(postcode)) {
      return setAddrError('Please enter a valid UK postcode, for example SW1A 1AA.');
    }
    const row = {
      customer_id: userId,
      label: form.label.trim() || 'Home',
      line1: form.line1.trim(),
      line2: form.line2.trim() || null,
      city: form.city.trim(),
      province: form.country === 'PK' ? form.province : null,
      postcode: form.country === 'UK' ? postcode : null,
      country: form.country,
    };
    const { error } = form.id === null
      ? await supabase.from('addresses').insert(row)
      : await supabase.from('addresses').update(row).eq('id', form.id);
    if (error) return setAddrError(error.message);
    setForm(null);
    loadAddresses(userId);
  }

  async function deleteAddress(a: Address) {
    if (!userId) return;
    const { error } = await supabase.from('addresses').delete().eq('id', a.id);
    if (error) return setAddrError(error.message);
    if (form?.id === a.id) setForm(null);
    loadAddresses(userId);
  }

  // ---------- screens ----------
  if (!checked) return <main className="mx-auto max-w-4xl px-6 py-16"><div className="h-8 w-64 animate-pulse rounded bg-stone-200" /></main>;

  if (!userId) {
    return (
      <main className="mx-auto max-w-lg px-6 py-20 text-center">
        <h1 className="font-serif text-3xl text-stone-900">My details</h1>
        <p className="mt-2 text-sm text-stone-500">Please log in to change your details.</p>
        <Link href="/login?next=/account/details" className="mt-6 inline-block rounded-full bg-stone-900 px-6 py-2.5 text-sm font-semibold text-white hover:bg-rose-700">Log in</Link>
      </main>
    );
  }

  const full = addresses.length >= MAX_ADDRESSES;

  return (
    <main className="min-h-screen bg-stone-50 pb-20">
      <section className="bg-stone-900 text-white">
        <div className="mx-auto max-w-4xl px-6 py-12">
          <Link href="/account" className="text-sm text-stone-400 hover:text-white">&larr; My account</Link>
          <h1 className="mt-3 font-serif text-3xl md:text-4xl">My details & addresses</h1>
        </div>
      </section>

      <div className="mx-auto max-w-4xl space-y-8 px-6 pt-10">
        {/* ---------- Personal details ---------- */}
        <section className="rounded-2xl bg-white p-6 ring-1 ring-stone-200">
          <h2 className="font-serif text-2xl text-stone-900">Personal details</h2>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <label className={label}>Full name
              <input value={profile.full_name} onChange={(e) => setProfile({ ...profile, full_name: e.target.value })} className={input} />
            </label>
            <label className={label}>Email (cannot be changed)
              <input value={email} disabled className={`${input} bg-stone-100 text-stone-500`} />
            </label>
            <label className={label}>Mobile
              <input value={profile.mobile} onChange={(e) => setProfile({ ...profile, mobile: e.target.value })}
                placeholder={profile.region === 'UK' ? '+447123456789' : '+923001234567'} className={input} />
            </label>
            <label className={label}>Region
              <select value={profile.region} onChange={(e) => setProfile({ ...profile, region: e.target.value as 'PK' | 'UK' })} className={`${input} bg-white`}>
                <option value="PK">Pakistan (PKR)</option>
                <option value="UK">United Kingdom (GBP)</option>
              </select>
            </label>
          </div>
          {profileMsg && (
            <p className={`mt-4 rounded-lg px-4 py-3 text-sm ${profileMsg.ok ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-800'}`}>{profileMsg.text}</p>
          )}
          <div className="mt-5 flex justify-end">
            <button onClick={saveProfile} disabled={savingProfile}
              className="rounded-full bg-stone-900 px-6 py-2.5 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50">
              {savingProfile ? 'Saving…' : 'Save details'}
            </button>
          </div>
        </section>

        {/* ---------- Address book ---------- */}
        <section className="rounded-2xl bg-white p-6 ring-1 ring-stone-200">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-serif text-2xl text-stone-900">Saved addresses</h2>
              <p className="mt-1 text-sm text-stone-500">{addresses.length} of {MAX_ADDRESSES} addresses used</p>
            </div>
            <button onClick={newAddress} disabled={full}
              className="rounded-full bg-stone-900 px-5 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-40">
              + Add address
            </button>
          </div>
          {full && <p className="mt-3 text-sm text-amber-700">You have 5 saved addresses. Delete one to add a new address.</p>}

          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            {addresses.map((a) => (
              <div key={a.id} className="rounded-xl p-4 ring-1 ring-stone-200">
                <p className="text-xs font-semibold uppercase tracking-widest text-stone-500">{a.label || 'Address'} · {a.country === 'UK' ? 'United Kingdom' : 'Pakistan'}</p>
                <p className="mt-2 text-sm text-stone-900">{a.line1}</p>
                {a.line2 && <p className="text-sm text-stone-900">{a.line2}</p>}
                <p className="text-sm text-stone-900">{a.city}{a.country === 'PK' ? `, ${a.province}` : ` ${a.postcode}`}</p>
                <div className="mt-3 flex gap-2">
                  <button onClick={() => editAddress(a)} className="rounded-full px-3 py-1 text-xs font-semibold text-stone-700 ring-1 ring-stone-300 hover:bg-stone-900 hover:text-white">Edit</button>
                  <button onClick={() => deleteAddress(a)} className="rounded-full px-3 py-1 text-xs font-semibold text-stone-700 ring-1 ring-stone-300 hover:bg-stone-900 hover:text-white">Delete</button>
                </div>
              </div>
            ))}
            {addresses.length === 0 && !form && (
              <p className="text-sm text-stone-500 sm:col-span-2">No saved addresses yet. Addresses you save here can be used at checkout.</p>
            )}
          </div>

          {/* add / edit form */}
          {form && (
            <div className="mt-6 rounded-xl bg-stone-50 p-5 ring-2 ring-stone-900">
              <p className="font-semibold text-stone-900">{form.id === null ? 'New address' : 'Edit address'}</p>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <label className={label}>Label
                  <input value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} placeholder="Home, Office…" className={input} />
                </label>
                <label className={label}>Country
                  <select value={form.country} onChange={(e) => setForm({ ...form, country: e.target.value as 'PK' | 'UK' })} className={`${input} bg-white`}>
                    <option value="PK">Pakistan</option>
                    <option value="UK">United Kingdom</option>
                  </select>
                </label>
                <label className={`${label} sm:col-span-2`}>Address line 1
                  <input value={form.line1} onChange={(e) => setForm({ ...form, line1: e.target.value })} className={input} />
                </label>
                <label className={`${label} sm:col-span-2`}>Address line 2 (optional)
                  <input value={form.line2} onChange={(e) => setForm({ ...form, line2: e.target.value })} className={input} />
                </label>
                <label className={label}>City
                  <input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} className={input} />
                </label>
                {form.country === 'PK' ? (
                  <label className={label}>Province
                    <select value={form.province} onChange={(e) => setForm({ ...form, province: e.target.value })} className={`${input} bg-white`}>
                      <option value="">Choose</option>
                      {PROVINCES.map((p) => <option key={p}>{p}</option>)}
                    </select>
                  </label>
                ) : (
                  <label className={label}>Postcode
                    <input value={form.postcode} onChange={(e) => setForm({ ...form, postcode: e.target.value.toUpperCase() })} placeholder="SW1A 1AA" className={input} />
                  </label>
                )}
              </div>
              <div className="mt-5 flex justify-end gap-3">
                <button onClick={() => setForm(null)} className="rounded-full px-5 py-2 text-sm font-semibold text-stone-700 ring-1 ring-stone-300 hover:bg-white">Cancel</button>
                <button onClick={saveAddress} className="rounded-full bg-stone-900 px-6 py-2 text-sm font-semibold text-white hover:bg-rose-700">Save address</button>
              </div>
            </div>
          )}
          {addrError && <p className="mt-4 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800">{addrError}</p>}
        </section>
      </div>
    </main>
  );
}
