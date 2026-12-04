'use client';

// Registration page (Annexe A2):
// full name, unique email, mobile number, password and region are required.
// Mobile: Pakistan +92 then 10 digits starting with 3; UK +44 then 10 digits starting with 7.
// Password: at least 8 characters with upper case, lower case and a number
// (Supabase Auth stores it hashed).
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/app/lib/supabase/client';

const PASSWORD_RULE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/;
const MOBILE_RULE = { PK: /^\+923\d{9}$/, UK: /^\+447\d{9}$/ };

const input = 'w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-sm outline-none transition focus:border-stone-900';
const label = 'mb-1.5 block text-xs font-semibold uppercase tracking-widest text-stone-500';

export default function RegisterPage() {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();
  const [form, setForm] = useState({ fullName: '', email: '', region: 'PK' as 'PK' | 'UK', mobile: '', password: '', confirm: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const checks = [
    { ok: form.password.length >= 8, text: 'At least 8 characters' },
    { ok: /[A-Z]/.test(form.password), text: 'One upper-case letter' },
    { ok: /[a-z]/.test(form.password), text: 'One lower-case letter' },
    { ok: /\d/.test(form.password), text: 'One number' },
  ];

  function set(field: keyof typeof form, value: string) {
    setForm((f) => ({ ...f, [field]: value }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setMessage('');

    const fullName = form.fullName.trim();
    const email = form.email.trim().toLowerCase();
    const mobile = form.mobile.replace(/\s/g, '');

    if (fullName.length < 2) return setError('Please enter your full name.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return setError('Please enter a valid email address.');
    if (!MOBILE_RULE[form.region].test(mobile)) {
      return setError(form.region === 'PK'
        ? 'Pakistan mobile numbers must look like +923001234567.'
        : 'UK mobile numbers must look like +447123456789.');
    }
    if (!PASSWORD_RULE.test(form.password)) return setError('Your password does not meet all the rules below.');
    if (form.password !== form.confirm) return setError('The two passwords do not match.');

    setBusy(true);
    const { data, error: signUpError } = await supabase.auth.signUp({
      email,
      password: form.password,
      options: {
        data: { full_name: fullName, mobile, region: form.region },
        emailRedirectTo: `${window.location.origin}/login`,
      },
    });
    setBusy(false);

    if (signUpError) {
      setError(signUpError.message.toLowerCase().includes('registered')
        ? 'An account with this email already exists. Please log in instead.'
        : signUpError.message);
      return;
    }
    if (data.session) {
      // email confirmation is off: the customer is logged in straight away
      router.push('/account');
      router.refresh();
    } else {
      setMessage('Account created! Please check your email and click the link to verify your address, then log in.');
    }
  }

  return (
    <main className="min-h-[calc(100vh-110px)] bg-stone-50">
      <div className="mx-auto grid max-w-6xl gap-10 px-6 py-12 lg:grid-cols-2">
        {/* ---------- Left: picture and benefits ---------- */}
        <section className="relative hidden min-h-[600px] overflow-hidden rounded-3xl bg-stone-900 lg:block">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/products/MS-TT-001.jpg" alt="" className="absolute inset-0 h-full w-full object-cover opacity-60" />
          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent" />
          <div className="absolute bottom-0 p-10 text-white">
            <p className="text-xs font-semibold uppercase tracking-[0.3em] text-rose-300">Join Metro Shoes</p>
            <h2 className="mt-3 font-serif text-4xl leading-tight">Your style,<br />saved for you.</h2>
            <ul className="mt-6 space-y-3 text-sm text-stone-200">
              {['Track every order from confirmation to delivery', 'Save up to 5 delivery addresses', 'Earn loyalty discounts of up to 10%', 'Easy returns within 14 days'].map((b) => (
                <li key={b} className="flex items-center gap-3">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-rose-700 text-[10px]">&#10003;</span>{b}
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* ---------- Right: form ---------- */}
        <section className="rounded-3xl bg-white p-8 ring-1 ring-stone-200 md:p-10">
          <p className="text-xs font-semibold uppercase tracking-[0.3em] text-rose-700">New customer</p>
          <h1 className="mt-2 font-serif text-4xl text-stone-900">Create an account</h1>
          <p className="mt-2 text-sm text-stone-500">
            Already have one? <Link href="/login" className="font-semibold text-stone-900 underline-offset-4 hover:text-rose-700 hover:underline">Log in</Link>
          </p>

          <form onSubmit={handleSubmit} noValidate className="mt-8 space-y-5">
            <div>
              <label className={label} htmlFor="fullName">Full name</label>
              <input id="fullName" autoComplete="name" className={input} value={form.fullName} onChange={(e) => set('fullName', e.target.value)} />
            </div>
            <div>
              <label className={label} htmlFor="email">Email</label>
              <input id="email" type="email" autoComplete="email" className={input} value={form.email} onChange={(e) => set('email', e.target.value)} />
            </div>

            <div>
              <span className={label}>Where do you live?</span>
              <div className="grid grid-cols-2 gap-3">
                {([['PK', 'Pakistan', 'Prices in PKR'], ['UK', 'United Kingdom', 'Prices in GBP']] as const).map(([code, name, note]) => (
                  <button key={code} type="button" onClick={() => set('region', code)}
                    className={`rounded-xl p-3 text-left ring-1 transition ${form.region === code ? 'bg-stone-50 ring-2 ring-stone-900' : 'ring-stone-200 hover:ring-stone-400'}`}>
                    <span className="block text-sm font-semibold text-stone-900">{name}</span>
                    <span className="block text-xs text-stone-500">{note}</span>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className={label} htmlFor="mobile">Mobile number</label>
              <input id="mobile" type="tel" autoComplete="tel" className={input} value={form.mobile}
                placeholder={form.region === 'PK' ? '+923001234567' : '+447123456789'}
                onChange={(e) => set('mobile', e.target.value)} />
            </div>

            <div>
              <label className={label} htmlFor="password">Password</label>
              <div className="relative">
                <input id="password" type={showPassword ? 'text' : 'password'} autoComplete="new-password" className={`${input} pr-16`}
                  value={form.password} onChange={(e) => set('password', e.target.value)} />
                <button type="button" onClick={() => setShowPassword((s) => !s)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-stone-500 hover:text-stone-900">
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>
              <ul className="mt-3 grid grid-cols-2 gap-1.5">
                {checks.map((c) => (
                  <li key={c.text} className={`flex items-center gap-2 text-xs transition ${c.ok ? 'text-emerald-700' : 'text-stone-400'}`}>
                    <span className={`flex h-4 w-4 items-center justify-center rounded-full text-[9px] ${c.ok ? 'bg-emerald-600 text-white' : 'ring-1 ring-stone-300'}`}>
                      {c.ok ? '✓' : ''}
                    </span>
                    {c.text}
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <label className={label} htmlFor="confirm">Confirm password</label>
              <input id="confirm" type={showPassword ? 'text' : 'password'} autoComplete="new-password" className={input}
                value={form.confirm} onChange={(e) => set('confirm', e.target.value)} />
              {form.confirm && form.confirm !== form.password && (
                <p className="mt-1.5 text-xs text-red-700">Passwords do not match yet.</p>
              )}
            </div>

            {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700 ring-1 ring-red-200">{error}</p>}
            {message && <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800 ring-1 ring-emerald-200">{message}</p>}

            <button type="submit" disabled={busy}
              className="w-full rounded-full bg-stone-900 px-4 py-3.5 text-sm font-semibold text-white transition hover:bg-rose-700 disabled:cursor-wait disabled:opacity-60">
              {busy ? 'Creating your account...' : 'Create account'}
            </button>
            <p className="text-center text-xs text-stone-500">Your password is stored securely and never shown to our staff.</p>
          </form>
        </section>
      </div>
    </main>
  );
}
