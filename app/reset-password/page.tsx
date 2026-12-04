'use client';

// Reset password (Annexe A2): opened from the emailed link.
// The link carries a one-time code; Supabase checks it (and its 30-minute expiry)
// before the customer can choose a new password that meets the password rules.
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/app/lib/supabase/client';

const PASSWORD_RULE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/;
const input = 'w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-sm outline-none transition focus:border-stone-900';
const label = 'mb-1.5 block text-xs font-semibold uppercase tracking-widest text-stone-500';

export default function ResetPasswordPage() {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();
  const [state, setState] = useState<'checking' | 'ready' | 'invalid' | 'done'>('checking');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Check the one-time code from the email link
  useEffect(() => {
    async function check() {
      const code = new URLSearchParams(window.location.search).get('code');
      if (code) {
        await supabase.auth.exchangeCodeForSession(code); // may already be done automatically
      }
      const { data } = await supabase.auth.getSession();
      setState(data.session ? 'ready' : 'invalid');
    }
    check();
  }, [supabase]);

  const checks = [
    { ok: password.length >= 8, text: 'At least 8 characters' },
    { ok: /[A-Z]/.test(password), text: 'One upper-case letter' },
    { ok: /[a-z]/.test(password), text: 'One lower-case letter' },
    { ok: /\d/.test(password), text: 'One number' },
  ];

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!PASSWORD_RULE.test(password)) { setError('Your new password does not meet all the rules below.'); return; }
    if (password !== confirm) { setError('The two passwords do not match.'); return; }
    setBusy(true);
    const { error: updateError } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (updateError) {
      setError(updateError.message.toLowerCase().includes('different')
        ? 'Please choose a password you have not used before.'
        : 'We could not change your password. Please request a new link.');
      return;
    }
    setState('done');
    setTimeout(() => { router.push('/account'); router.refresh(); }, 2000);
  }

  return (
    <main className="min-h-[calc(100vh-110px)] bg-stone-50 px-6 py-16">
      <section className="mx-auto max-w-md rounded-3xl bg-white p-8 ring-1 ring-stone-200 md:p-10">
        <p className="text-xs font-semibold uppercase tracking-[0.3em] text-rose-700">Account help</p>
        <h1 className="mt-2 font-serif text-4xl text-stone-900">Choose a new password</h1>

        {state === 'checking' && <p className="mt-6 text-sm text-stone-500">Checking your reset link...</p>}

        {state === 'invalid' && (
          <div className="mt-6 space-y-4">
            <p className="rounded-xl bg-red-50 p-4 text-sm text-red-700 ring-1 ring-red-200">
              This reset link is invalid or has expired. Links work for 30 minutes and can be used once.
            </p>
            <Link href="/forgot-password" className="block w-full rounded-full bg-stone-900 px-4 py-3.5 text-center text-sm font-semibold text-white transition hover:bg-rose-700">
              Send a new link
            </Link>
          </div>
        )}

        {state === 'done' && (
          <p className="mt-6 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800 ring-1 ring-emerald-200">
            Your password has been changed. Taking you to your account...
          </p>
        )}

        {state === 'ready' && (
          <form onSubmit={handleSubmit} noValidate className="mt-8 space-y-5">
            <div>
              <label className={label} htmlFor="password">New password</label>
              <div className="relative">
                <input id="password" type={show ? 'text' : 'password'} autoComplete="new-password" className={`${input} pr-16`}
                  value={password} onChange={(e) => setPassword(e.target.value)} />
                <button type="button" onClick={() => setShow((s) => !s)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-stone-500 hover:text-stone-900">
                  {show ? 'Hide' : 'Show'}
                </button>
              </div>
              <ul className="mt-3 grid grid-cols-2 gap-1.5">
                {checks.map((c) => (
                  <li key={c.text} className={`flex items-center gap-2 text-xs ${c.ok ? 'text-emerald-700' : 'text-stone-400'}`}>
                    <span className={`flex h-4 w-4 items-center justify-center rounded-full text-[9px] ${c.ok ? 'bg-emerald-600 text-white' : 'ring-1 ring-stone-300'}`}>{c.ok ? '✓' : ''}</span>
                    {c.text}
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <label className={label} htmlFor="confirm">Confirm new password</label>
              <input id="confirm" type={show ? 'text' : 'password'} autoComplete="new-password" className={input}
                value={confirm} onChange={(e) => setConfirm(e.target.value)} />
            </div>
            {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700 ring-1 ring-red-200">{error}</p>}
            <button type="submit" disabled={busy}
              className="w-full rounded-full bg-stone-900 px-4 py-3.5 text-sm font-semibold text-white transition hover:bg-rose-700 disabled:cursor-wait disabled:opacity-60">
              {busy ? 'Saving...' : 'Save new password'}
            </button>
          </form>
        )}
      </section>
    </main>
  );
}
