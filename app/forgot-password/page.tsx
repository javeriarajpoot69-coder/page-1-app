'use client';

// Forgot password (Annexe A2): sends a reset link by email.
// The same message is shown whether or not the email has an account,
// so the page cannot be used to find out who is registered.
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/app/lib/supabase/client';

const input = 'w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-sm outline-none transition focus:border-stone-900';

export default function ForgotPasswordPage() {
  const supabase = useMemo(() => createClient(), []);
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    const clean = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
      setError('Please enter a valid email address.');
      return;
    }
    setBusy(true);
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(clean, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    setBusy(false);
    if (resetError && resetError.status === 429) {
      setError('Too many requests. Please wait a few minutes and try again.');
      return;
    }
    if (resetError) {
      supabase.from('error_logs').insert({ level: 'warn', message: resetError.message, source: 'client', context: { page: 'forgot-password' } });
    }
    setSent(true);
  }

  return (
    <main className="min-h-[calc(100vh-110px)] bg-stone-50 px-6 py-16">
      <section className="mx-auto max-w-md rounded-3xl bg-white p-8 ring-1 ring-stone-200 md:p-10">
        <p className="text-xs font-semibold uppercase tracking-[0.3em] text-rose-700">Account help</p>
        <h1 className="mt-2 font-serif text-4xl text-stone-900">Forgot password?</h1>

        {sent ? (
          <div className="mt-6 space-y-4">
            <p className="rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800 ring-1 ring-emerald-200">
              If an account exists for <span className="font-semibold">{email.trim().toLowerCase()}</span>, we have sent a link to reset the password.
              The link works for 30 minutes.
            </p>
            <p className="text-sm text-stone-500">Can&apos;t see it? Check your spam folder, or try again in a few minutes.</p>
            <Link href="/login" className="block w-full rounded-full bg-stone-900 px-4 py-3.5 text-center text-sm font-semibold text-white transition hover:bg-rose-700">
              Back to log in
            </Link>
          </div>
        ) : (
          <>
            <p className="mt-2 text-sm text-stone-500">Enter the email you registered with and we&apos;ll send you a link to choose a new password.</p>
            <form onSubmit={handleSubmit} noValidate className="mt-8 space-y-5">
              <div>
                <label htmlFor="email" className="mb-1.5 block text-xs font-semibold uppercase tracking-widest text-stone-500">Email</label>
                <input id="email" type="email" autoComplete="email" className={input} value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
              {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700 ring-1 ring-red-200">{error}</p>}
              <button type="submit" disabled={busy}
                className="w-full rounded-full bg-stone-900 px-4 py-3.5 text-sm font-semibold text-white transition hover:bg-rose-700 disabled:cursor-wait disabled:opacity-60">
                {busy ? 'Sending...' : 'Send reset link'}
              </button>
            </form>
            <p className="mt-6 text-center text-sm text-stone-500">
              Remembered it? <Link href="/login" className="font-semibold text-stone-900 underline-offset-4 hover:text-rose-700 hover:underline">Log in</Link>
            </p>
          </>
        )}
      </section>
    </main>
  );
}
