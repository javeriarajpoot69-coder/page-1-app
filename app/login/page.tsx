'use client';

// Log-in page (Annexe A2). Supabase Auth checks the password (stored hashed).
// After logging in the customer goes back to the page they came from
// (for example /login?next=/checkout), or to their account.
// Security (A2 / A14): after 5 wrong passwords the account is locked for 15 minutes.
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/app/lib/supabase/client';

const input = 'w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-sm outline-none transition focus:border-stone-900';
const label = 'mb-1.5 block text-xs font-semibold uppercase tracking-widest text-stone-500';

export default function LoginPage() {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!email.trim() || !password) {
      setError('Please enter your email and password.');
      return;
    }

    const cleanEmail = email.trim().toLowerCase();
    setBusy(true);

    // 1. is this account locked?
    const { data: minutesLeft } = await supabase.rpc('login_lock_status', { p_email: cleanEmail });
    if (Number(minutesLeft) > 0) {
      setBusy(false);
      setError(`This account is locked after 5 wrong passwords. Please try again in ${minutesLeft} minute${Number(minutesLeft) === 1 ? '' : 's'}, or reset your password.`);
      return;
    }

    // 2. check the password with Supabase Auth
    const { error: loginError } = await supabase.auth.signInWithPassword({ email: cleanEmail, password });

    if (loginError) {
      const msg = loginError.message.toLowerCase();
      if (msg.includes('confirm')) {
        setBusy(false);
        setError('Please verify your email address first. Check your inbox for the link.');
        return;
      }
      // 3. count the wrong password
      const { data: triesLeft } = await supabase.rpc('login_failed', { p_email: cleanEmail });
      setBusy(false);
      const left = Number(triesLeft);
      if (left === 0) {
        setError('Too many wrong passwords. This account is now locked for 15 minutes. You can reset your password with "Forgot password?".');
      } else if (left <= 2) {
        setError(`Incorrect email or password. ${left} ${left === 1 ? 'try' : 'tries'} left before the account is locked for 15 minutes.`);
      } else {
        setError('Incorrect email or password.');
      }
      return;
    }

    // 4. correct password: clear the counter
    await supabase.rpc('login_succeeded', { p_email: cleanEmail });
    setBusy(false);

    // only allow going back to a page on this site
    const next = new URLSearchParams(window.location.search).get('next');
    router.push(next && next.startsWith('/') && !next.startsWith('//') ? next : '/account');
    router.refresh();
  }

  return (
    <main className="min-h-[calc(100vh-110px)] bg-stone-50">
      <div className="mx-auto grid max-w-6xl gap-10 px-6 py-12 lg:grid-cols-2">
        {/* ---------- Left: picture ---------- */}
        <section className="relative hidden min-h-[560px] overflow-hidden rounded-3xl bg-stone-900 lg:block">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/products/MS-HL-001.jpg" alt="" className="absolute inset-0 h-full w-full object-cover opacity-60" />
          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent" />
          <div className="absolute bottom-0 p-10 text-white">
            <p className="text-xs font-semibold uppercase tracking-[0.3em] text-rose-300">Metro Shoes</p>
            <h2 className="mt-3 font-serif text-4xl leading-tight">Step back<br />into style.</h2>
            <p className="mt-4 max-w-sm text-sm text-stone-200">
              Log in to track your orders, use your saved addresses and check out faster in PKR or GBP.
            </p>
          </div>
        </section>

        {/* ---------- Right: form ---------- */}
        <section className="flex flex-col justify-center rounded-3xl bg-white p-8 ring-1 ring-stone-200 md:p-12">
          <p className="text-xs font-semibold uppercase tracking-[0.3em] text-rose-700">Welcome back</p>
          <h1 className="mt-2 font-serif text-4xl text-stone-900">Log in</h1>
          <p className="mt-2 text-sm text-stone-500">Good to see you again.</p>

          <form onSubmit={handleSubmit} noValidate className="mt-8 space-y-5">
            <div>
              <label className={label} htmlFor="email">Email</label>
              <input id="email" type="email" autoComplete="email" className={input}
                value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label className="text-xs font-semibold uppercase tracking-widest text-stone-500" htmlFor="password">Password</label>
                <Link href="/forgot-password" className="text-xs font-semibold text-stone-600 underline-offset-4 hover:text-rose-700 hover:underline">Forgot password?</Link>
              </div>
              <div className="relative">
                <input id="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password"
                  className={`${input} pr-16`} value={password} onChange={(e) => setPassword(e.target.value)} />
                <button type="button" onClick={() => setShowPassword((s) => !s)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-stone-500 hover:text-stone-900">
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>
            </div>

            {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700 ring-1 ring-red-200">{error}</p>}

            <button type="submit" disabled={busy}
              className="w-full rounded-full bg-stone-900 px-4 py-3.5 text-sm font-semibold text-white transition hover:bg-rose-700 disabled:cursor-wait disabled:opacity-60">
              {busy ? 'Logging in...' : 'Log in'}
            </button>
          </form>

          <div className="mt-8 flex items-center gap-4 text-xs uppercase tracking-widest text-stone-400">
            <span className="h-px flex-1 bg-stone-200" />New to Metro Shoes?<span className="h-px flex-1 bg-stone-200" />
          </div>
          <Link href="/register"
            className="mt-5 block w-full rounded-full px-4 py-3.5 text-center text-sm font-semibold text-stone-900 ring-1 ring-stone-300 transition hover:ring-stone-900">
            Create an account
          </Link>
        </section>
      </div>
    </main>
  );
}
