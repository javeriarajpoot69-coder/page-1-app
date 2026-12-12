'use client';
// Header dropdown: choose Pakistan (PKR) or United Kingdom (GBP), with flags.
// Every price on the site, the cart and the checkout follow this choice.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useGbpRate, useRegion, type Region } from '@/app/lib/region';

function PakistanFlag() {
  return (
    <svg viewBox="0 0 30 20" className="h-3.5 w-5 rounded-[2px] ring-1 ring-stone-200" aria-hidden="true">
      <rect width="30" height="20" fill="#01411C" />
      <rect width="7.5" height="20" fill="#FFFFFF" />
      <circle cx="19.5" cy="10" r="5.4" fill="#FFFFFF" />
      <circle cx="20.9" cy="8.9" r="4.6" fill="#01411C" />
      <polygon fill="#FFFFFF"
        points="23.3,5.6 23.8,7.1 25.4,7.1 24.1,8.0 24.6,9.5 23.3,8.6 22.0,9.5 22.5,8.0 21.2,7.1 22.8,7.1" />
    </svg>
  );
}

function UkFlag() {
  return (
    <svg viewBox="0 0 60 30" className="h-3.5 w-5 rounded-[2px] ring-1 ring-stone-200" aria-hidden="true">
      <clipPath id="uk-clip"><path d="M30,15 h30 v15 z v15 h-30 z h-30 v-15 z v-15 h30 z" /></clipPath>
      <path d="M0,0 v30 h60 v-30 z" fill="#012169" />
      <path d="M0,0 L60,30 M60,0 L0,30" stroke="#FFFFFF" strokeWidth="6" />
      <path d="M0,0 L60,30 M60,0 L0,30" clipPath="url(#uk-clip)" stroke="#C8102E" strokeWidth="4" />
      <path d="M30,0 v30 M0,15 h60" stroke="#FFFFFF" strokeWidth="10" />
      <path d="M30,0 v30 M0,15 h60" stroke="#C8102E" strokeWidth="6" />
    </svg>
  );
}

const OPTIONS: { value: Region; flag: ReactNode; short: string; long: string }[] = [
  { value: 'PK', flag: <PakistanFlag />, short: 'PKR', long: 'Pakistan (PKR)' },
  { value: 'UK', flag: <UkFlag />, short: 'GBP', long: 'United Kingdom (GBP)' },
];

export default function RegionSelect() {
  const [region, setRegion] = useRegion();
  const { rate, loading } = useGbpRate();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const current = OPTIONS.find((o) => o.value === region) ?? OPTIONS[0];
  const noRate = region === 'UK' && !loading && !rate;

  // Close the list when the customer clicks anywhere else
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  return (
    <div ref={box} className="relative">
      <button type="button" onClick={() => setOpen(!open)} aria-haspopup="listbox" aria-expanded={open}
        title={noRate ? 'No up-to-date exchange rate: prices are shown in PKR' : 'Choose your country and currency'}
        className="flex items-center gap-1.5 rounded-full px-2.5 py-1 text-sm text-stone-700 ring-1 ring-stone-300 transition hover:ring-stone-900">
        {current.flag}
        <span>{current.short}</span>
        <svg viewBox="0 0 20 20" className={`h-3 w-3 transition ${open ? 'rotate-180' : ''}`} fill="currentColor" aria-hidden="true">
          <path d="M5 7l5 6 5-6z" />
        </svg>
      </button>
      {noRate && <span className="absolute left-0 top-full mt-0.5 whitespace-nowrap text-[10px] text-amber-700">Rate unavailable: PKR</span>}

      {open && (
        <ul role="listbox" className="absolute right-0 top-full z-40 mt-2 w-52 overflow-hidden rounded-xl bg-white py-1 shadow-lg ring-1 ring-stone-200">
          {OPTIONS.map((o) => (
            <li key={o.value}>
              <button type="button" role="option" aria-selected={o.value === region}
                onClick={() => { setRegion(o.value); setOpen(false); }}
                className={`flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm transition hover:bg-stone-50 ${o.value === region ? 'font-semibold text-stone-900' : 'text-stone-700'}`}>
                {o.flag}
                <span className="flex-1">{o.long}</span>
                {o.value === region && <span aria-hidden="true">✓</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
