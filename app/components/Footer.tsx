// Site footer: shown at the bottom of every page.
// Summarises the main Annexe A customer rules (delivery, returns, payment).
import Link from 'next/link';

const SHOP_LINKS = [
  { label: 'All products', href: '/#shop' },
  { label: 'Shoes', href: '/category/shoes' },
  { label: 'Handbags', href: '/category/handbags' },
  { label: 'Accessories', href: '/category/accessories' },
];

const ACCOUNT_LINKS = [
  { label: 'My account', href: '/account' },
  { label: 'My orders', href: '/account' },
  { label: 'Cart', href: '/cart' },
  { label: 'Log in', href: '/login' },
  { label: 'Register', href: '/register' },
];

const HELP = [
  { title: 'Delivery', text: 'Free in Pakistan on orders over Rs 10,000 and in the UK over £100.' },
  { title: 'Returns', text: 'Return unworn items in original packaging within 14 days of delivery.' },
  { title: 'Order tracking', text: 'Follow every stage of your order from My account.' },
];

const PAYMENTS = ['Card', 'Cash on delivery', 'Bank transfer'];

export default function Footer() {
  const heading = 'text-xs font-semibold uppercase tracking-[0.2em] text-white';
  const link = 'text-sm text-stone-400 transition hover:text-white';

  return (
    <footer className="mt-16 bg-stone-900 text-stone-300">
      <div className="mx-auto grid max-w-6xl gap-10 px-6 py-14 sm:grid-cols-2 lg:grid-cols-4">
        {/* Brand */}
        <div>
          <Link href="/" className="font-serif text-xl tracking-[0.25em] text-white">METRO SHOES</Link>
          <p className="mt-4 text-sm leading-relaxed text-stone-400">
            Footwear, handbags and accessories for every occasion, delivered across Pakistan and the United Kingdom.
          </p>
          <p className="mt-4 text-xs text-stone-500">Prices shown in PKR or GBP and include tax.</p>
        </div>

        {/* Shop */}
        <div>
          <p className={heading}>Shop</p>
          <ul className="mt-4 space-y-2.5">
            {SHOP_LINKS.map((l) => (
              <li key={l.label}><Link href={l.href} className={link}>{l.label}</Link></li>
            ))}
          </ul>
        </div>

        {/* Account */}
        <div>
          <p className={heading}>Your account</p>
          <ul className="mt-4 space-y-2.5">
            {ACCOUNT_LINKS.map((l) => (
              <li key={l.label}><Link href={l.href} className={link}>{l.label}</Link></li>
            ))}
          </ul>
        </div>

        {/* Customer care */}
        <div>
          <p className={heading}>Customer care</p>
          <ul className="mt-4 space-y-3">
            {HELP.map((h) => (
              <li key={h.title}>
                <p className="text-sm font-medium text-stone-200">{h.title}</p>
                <p className="text-xs leading-relaxed text-stone-400">{h.text}</p>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Bottom bar */}
      <div className="border-t border-stone-800">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-6 py-6 sm:flex-row">
          <p className="text-xs text-stone-500">© 2026 Metro Shoes. Built by Radissons Technologies.</p>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-stone-500">We accept</span>
            {PAYMENTS.map((p) => (
              <span key={p} className="rounded-full border border-stone-700 px-3 py-1 text-[11px] text-stone-300">{p}</span>
            ))}
          </div>
        </div>
      </div>
    </footer>
  );
}
